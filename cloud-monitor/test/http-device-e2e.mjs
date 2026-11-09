#!/usr/bin/env node
// Bounded, disposable local two-D1 HTTP E2E. No background processes or remote API calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync,randomUUID,createHash,sign} from 'node:crypto';
import {claimProofMessage} from '../src/device-api.mjs';
import {activityMessage} from '../src/activity-protocol.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=process.env.MONITOR_HTTP_FIXTURE_DIR?path.resolve(process.env.MONITOR_HTTP_FIXTURE_DIR):path.resolve(here,'../.dev-d1-test');
const fixturePath=path.join(out,'http-device-fixture.json');
const sqlPath=path.join(out,'http-device-seed.sql');
const mode=process.argv[2];
const sqlString=s=>"'"+String(s).replaceAll("'","''")+"'";
if(mode==='seed'){
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const deviceId=randomUUID();
  const jwk=publicKey.export({format:'jwk'});
  const fingerprint=createHash('sha256').update(JSON.stringify([jwk.x,jwk.y])).digest('hex');
  await fs.mkdir(out,{recursive:true});
  const fixture={deviceId,publicKey:jwk,privateKeyPem:privateKey.export({format:'pem',type:'pkcs8'}).toString()};
  await fs.writeFile(fixturePath,JSON.stringify(fixture),{mode:0o600});
  const sql='INSERT INTO device_registrations (device_id,public_key,key_hash,ip_bucket,registered_day,gateway_port,phase,lease_until,created_at) VALUES ('+
    [sqlString(deviceId),sqlString(JSON.stringify(jwk)),sqlString(fingerprint),"'local-e2e'","'2026-10-26'","8386","'ready'","0","CURRENT_TIMESTAMP"].join(',')+');\n';
  await fs.writeFile(sqlPath,sql,{mode:0o600});
  console.log('SEED PREPARED: ephemeral device identity and local D1 SQL');
  process.exit(0);
}
if(mode!=='run')throw Error('Usage: node test/http-device-e2e.mjs seed|run [http://127.0.0.1:18766]');
const base=process.argv[3]||'http://127.0.0.1:18766';
const baseURL=new URL(base);
if(baseURL.protocol!=='http:'||!['127.0.0.1','localhost'].includes(baseURL.hostname))throw Error('loopback only');
const fixture=JSON.parse(await fs.readFile(fixturePath,'utf8'));
async function api(route,method='GET',data,cookie){
  const response=await fetch(new URL(route,baseURL),{
    method,headers:{origin:baseURL.origin,...(data?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(5000)
  });
  const text=await response.text();
  let json;try{json=JSON.parse(text)}catch{json=null}
  return {status:response.status,body:json,headers:response.headers,text};
}
try{
  const challenge=await api('/api/device-challenges','POST',{
    provisionDeviceId:fixture.deviceId,publicKey:fixture.publicKey
  });
  assert.equal(challenge.status,201,'device challenge: '+challenge.text);
  const {challengeId,nonce}=challenge.body;
  const signature=sign('sha256',Buffer.from(claimProofMessage(fixture.deviceId,challengeId,nonce)),{
    key:fixture.privateKeyPem,dsaEncoding:'ieee-p1363'
  }).toString('base64url');
  const body={provisionDeviceId:fixture.deviceId,publicKey:fixture.publicKey,challengeId,nonce,signature};
  const claim=await api('/api/device-claims','POST',body);
  assert.equal(claim.status,201,'claim (pinned key attestation): '+claim.text);
  assert.equal((await api('/api/device-claims','POST',body)).status,403,'no challenge replay');
  // Race: a one-time claim must never create multiple accounts.
  const signupRace=await Promise.all(Array.from({length:4},()=>
    api('/api/accounts/from-device','POST',{
      code:claim.body.claimCode,displayName:'Isolated PC1'
    })));
  const signups=signupRace.filter(r=>r.status===201);
  assert.equal(signups.length,1,'one winner from four concurrent signup requests');
  assert.equal(signupRace.filter(r=>r.status===409).length,3,
    'no signup 500 or duplicate account: '+signupRace.map(r=>r.status));
  const registration=signups[0];
  assert.equal((await api('/api/accounts/from-device','POST',{
    code:claim.body.claimCode,displayName:'Replay'
  })).status,409,'no claim replay');
  const {username,temporaryPassword,deviceId,recoveryCode}=registration.body;
  assert.match(recoveryCode,/^[a-f0-9]{48}$/);
  assert.ok(username&&temporaryPassword&&deviceId);
  const login=await api('/api/login','POST',{username,password:temporaryPassword});
  assert.equal(login.status,200,'first login');
  const cookie=login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie?.startsWith('ls_monitor='),'session cookie');
  assert.equal((await api('/api/devices','GET',null,cookie)).status,403,'password reset gate');
  const newPassword='Local-e2e-new-password-long-enough1!';
  const reset=await api('/api/password','POST',{oldPassword:temporaryPassword,newPassword},cookie);
  assert.equal(reset.status,200,'rotate initial password');
  assert.equal((await api('/api/me','GET',null,cookie)).status,401,'old session revoked');
  const second=await api('/api/login','POST',{username,password:newPassword});
  assert.equal(second.status,200,'new login');
  const validCookie=second.headers.get('set-cookie')?.split(';')[0];
  const list=await api('/api/devices','GET',null,validCookie);
  assert.equal(list.status,200,'device list: '+list.text);
  assert.equal(list.body.devices.length,1);
  assert.equal(list.body.devices[0].id,deviceId);
  assert.equal(list.body.devices[0].provision_device_id,fixture.deviceId);
  const homepage=await api('/');
  assert.equal(homepage.status,200,'static UI homepage');
  assert.ok(homepage.text.includes('LinSuMi'),'HTML loaded');

  const event={provisionDeviceId:fixture.deviceId,eventId:randomUUID(),
    eventTime:Math.floor(Date.now()/1000),toolName:'desktop__click',outcome:'ok',durationMs:88};
  const signEvent=key=>sign('sha256',Buffer.from(activityMessage(event)),
    {key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const signedEvent={...event,signature:signEvent(fixture.privateKeyPem)};
  assert.equal((await api('/api/activity/events','GET')).status,401,'anonymous timeline forbidden');
  let eventPost=await api('/api/activity/events','POST',signedEvent);
  assert.equal(eventPost.status,201,'signed activity ingest: '+eventPost.text);
  assert.equal((await api('/api/activity/events','POST',signedEvent)).status,409,'replayed activity rejected');
  const forgedKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  const fake={...signedEvent,eventId:randomUUID(),signature:signEvent(forgedKey)};
  assert.equal((await api('/api/activity/events','POST',fake)).status,403,'forged event rejected');
  const eventList=await api('/api/activity/events?limit=10','GET',null,validCookie);
  assert.equal(eventList.status,200,'owned timeline: '+eventList.text);
  assert.equal(eventList.body.events.length,1);
  assert.equal(eventList.body.events[0].tool_name,'desktop__click');
  assert.equal(eventList.body.events[0].duration_ms,88);
  assert.equal(eventList.body.events[0].device_id,deviceId);
  // Cross-account read access must not reveal PC1 events.
  const bootstrapKey=process.env.MONITOR_TEST_BOOTSTRAP_KEY;
  if(bootstrapKey?.length>=32){
    const other='test'+randomUUID().replaceAll('-','').slice(0,10);
    const otherPassword='Local-another-account-initial-pass1!';
    const makeOther=await fetch(new URL('/api/bootstrap',baseURL),{
      method:'POST',headers:{origin:baseURL.origin,'content-type':'application/json',
        'x-monitor-bootstrap-key':bootstrapKey},
      body:JSON.stringify({username:other,password:otherPassword}),
      signal:AbortSignal.timeout(5000)
    });
    assert.equal(makeOther.status,201,'make other test user');
    const otherLogin=await api('/api/login','POST',{username:other,password:otherPassword});
    assert.equal(otherLogin.status,200);
    const otherCookie=otherLogin.headers.get('set-cookie')?.split(';')[0];
    assert.equal((await api('/api/password','POST',{
      oldPassword:otherPassword,newPassword:'Local-other-account-new-password1!'
    },otherCookie)).status,200);
    const otherSession=await api('/api/login','POST',{
      username:other,password:'Local-other-account-new-password1!'
    });
    const isolated=await api('/api/activity/events?limit=50','GET',null,
      otherSession.headers.get('set-cookie')?.split(';')[0]);
    assert.equal(isolated.status,200);
    assert.equal(isolated.body.events.length,0,'cross-account timeline is empty');
  }
  // Stress signed Activity through real HTTP D1: first event was already accepted.
  // A bounded pool avoids overwhelming the local test machine.
  const burstStatuses=new Array(130);
  let cursor=0;
  await Promise.all(Array.from({length:8},async()=>{
    for (;;) {
      const index=cursor++;
      if(index>=burstStatuses.length)return;
      const e={provisionDeviceId:fixture.deviceId,eventId:randomUUID(),
        eventTime:Math.floor(Date.now()/1000),toolName:'desktop__click',
        outcome:'ok',durationMs:15};
      const signature=sign('sha256',Buffer.from(activityMessage(e)),{
        key:fixture.privateKeyPem,dsaEncoding:'ieee-p1363'
      }).toString('base64url');
      burstStatuses[index]=(await api('/api/activity/events','POST',{...e,signature})).status;
    }
  }));
  assert.equal(burstStatuses.filter(status=>status===201).length,119,
    '119 additional events fill the 120/min quota');
  assert.equal(burstStatuses.filter(status=>status===429).length,11,
    '11 over-quota events rejected: '+burstStatuses);
  // Race: same old recovery code, distinct new passwords, only one result may win.
  const resetPayloads=Array.from({length:4},(_,i)=>({
    username,recoveryCode,newPassword:'Http-e2e-recovered-password-'+i+'-12345678!'
  }));
  const resetRace=await Promise.all(resetPayloads.map(b=>api('/api/recovery/reset','POST',b)));
  const winners=resetRace.map((r,i)=>r.status===200?i:-1).filter(i=>i>=0);
  assert.equal(winners.length,1,'one winner from four simultaneous recovery resets');
  assert.equal(resetRace.filter(r=>r.status===401).length,3,
    'stale recovery codes return 401, not 500: '+resetRace.map(r=>r.status));
  const recovery=resetRace[winners[0]];
  const recoveredPassword=resetPayloads[winners[0]].newPassword;
  assert.match(recovery.body.recoveryCode,/^[a-f0-9]{48}$/);
  assert.equal((await api('/api/me','GET',null,validCookie)).status,401,'recovery revokes old session');
  assert.equal((await api('/api/recovery/reset','POST',{
    username,recoveryCode,newPassword:'Http-e2e-replay-password-12345678!'
  })).status,401,'recovery replay is rejected');
  const recoveredLogin=await api('/api/login','POST',{
    username,password:recoveredPassword
  });
  assert.equal(recoveredLogin.status,200,'new recovered password valid');
  console.log('PASS: PC1 pairing/signup + signed Activity and account recovery over HTTP; replay, forged signature, cross-account and stale session blocked');
}catch(e){console.error('E2E DEVICE FAIL:',e.message);process.exitCode=1}
