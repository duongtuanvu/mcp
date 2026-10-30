import test from 'node:test';
import assert from 'node:assert/strict';
import {checkNativeBrowserConsent} from '../cdp-ui-gate.mjs';

const browser={mode:'personal',channel:'chrome'};
const pending={status:'CDP_ATTACH_PENDING'};
const native={status:'verified',pid:12345,hwnd:67890,loc:[510,300]};

test('live personal CDP skips UIA without forcing desktop foreground',async()=>{
  let probed=0;
  const state=await checkNativeBrowserConsent({browser,
    connect:async()=>null,probe:async()=>{probed++;return native;}});
  assert.deepEqual(state,{kind:'ready'});
  assert.equal(probed,0);
});
test('pending CDP starts attach before probing and returns verified native Allow',async()=>{
  const calls=[];
  const state=await checkNativeBrowserConsent({browser,
    connect:async()=>{calls.push('attach');return pending;},
    probe:async()=>{calls.push('probe');return native;}});
  assert.equal(state.kind,'allow');
  assert.deepEqual(state.native,native);
  assert.deepEqual(calls,['attach','probe']);
});
test('no popup but CDP attaches during probe continues without Allow',async()=>{
  let attached=false;
  const state=await checkNativeBrowserConsent({browser,
    connect:async()=>attached?null:pending,
    probe:async()=>{attached=true;return {status:'no_unique_native_chrome_dialog'};}});
  assert.deepEqual(state,{kind:'ready'});
});
test('no popup and CDP still pending blocks without desktop retries',async()=>{
  let connectCalls=0;
  const state=await checkNativeBrowserConsent({browser,
    connect:async()=>{connectCalls++;return pending;},
    probe:async()=>({status:'no_unique_native_chrome_dialog'})});
  assert.equal(state.kind,'blocked');
  assert.equal(state.status,'CDP_ATTACH_BLOCKED');
  assert.equal(state.uiaStatus,'no_unique_native_chrome_dialog');
  assert.equal(connectCalls,2);
});
test('invalid, ambiguous or unverified UIA never authorizes Allow',async()=>{
  for(const found of [
    {status:'verified',pid:1,hwnd:0,loc:[1,2]},
    {status:'verified',pid:1,hwnd:2,loc:[1]},
    {status:'chrome_dialog_controls_not_verified'},
    {status:'native_helper_timeout'},
  ]){
    const state=await checkNativeBrowserConsent({browser,
      connect:async()=>pending,probe:async()=>found});
    assert.equal(state.kind,'blocked');
  }
});
test('CDP attachment failure can still surface an independently verified popup',async()=>{
  const state=await checkNativeBrowserConsent({browser,
    connect:async()=>{throw Error('CDP not yet attached');},
    probe:async()=>native});
  assert.equal(state.kind,'allow');
  assert.deepEqual(state.native,native);
});
