import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPersonalCdpReady} from '../cdp-consent-flow.mjs';

function deferred(){
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}

test('pending personal CDP returns actionable status without waiting for attach timeout',async()=>{
  const attach=deferred();
  let attempts=0;
  const browser={
    mode:'personal',channel:'chrome',personalProfile:'Default',
    ensureContext(){attempts++;return attach.promise;}
  };
  const result=await checkPersonalCdpReady(browser,5);
  assert.equal(result.status,'CDP_ATTACH_PENDING');
  assert.equal(result.code,'CDP_CONSENT_CHECK_REQUIRED');
  assert.equal(result.consentConfirmed,false);
  assert.equal(attempts,1);
  assert.match(result.nextAction,/desktop__Observe/);
  assert.match(result.nextAction,/desktop__Act/);
  attach.resolve({});
  assert.equal(await checkPersonalCdpReady(browser,5),null);
});

test('CDP connection errors are returned as errors, never misclassified as a consent prompt',async()=>{
  const browser={mode:'personal',ensureContext:async()=>{throw new Error('CDP refused');}};
  await assert.rejects(checkPersonalCdpReady(browser,5),/CDP refused/);
});

test('isolated mode never starts a personal CDP attachment',async()=>{
  const browser={mode:'isolated',ensureContext(){throw new Error('not allowed');}};
  assert.equal(await checkPersonalCdpReady(browser,5),null);
});

test('pending CDP attach can finish while caller is performing desktop consent',async()=>{
  const attach=deferred();
  let connections=0;
  let cached;
  const browser={
    mode:'personal',channel:'chrome',personalProfile:'Default',
    ensureContext(){
      if(!cached){connections++;cached=attach.promise;}
      return cached;
    }
  };
  const pending=await checkPersonalCdpReady(browser,5);
  assert.equal(pending.status,'CDP_ATTACH_PENDING');
  const second=checkPersonalCdpReady(browser,100);
  attach.resolve({connected:true});
  assert.equal(await second,null);
  assert.equal(connections,1);
});
