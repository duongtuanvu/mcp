import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,sign} from 'node:crypto';
import {makeEnv,seedUser,seedDevice,deviceIdentity,req,liveBody,postLive} from './live-fixture.mjs';
import {claimProofMessage} from '../src/claim-protocol.mjs';
import {createActivityReporter} from '../client/activity-reporter.mjs';
import {passwordHash} from '../src/worker.mjs';

test('signed start/completion, out-of-order delivery, legacy history and owner/client filters',async()=>{
 const env=makeEnv();try{
  const owner=seedUser(env,'liveowner'),other=seedUser(env,'otherowner'),pc=seedDevice(env,owner),start=liveBody(pc);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body:start})).status,201);
  let live=await (await req(env,'/api/activity/live',{cookie:owner.cookie})).json();
  assert.equal(live.calls.length,1);assert.equal(live.calls[0].client_kind,'codex');assert.equal(live.devices[0].online,true);
  assert.equal((await req(env,'/api/activity/live')).status,401);
  assert.deepEqual((await (await req(env,'/api/activity/live',{cookie:other.cookie})).json()).calls,[]);
  assert.deepEqual((await (await req(env,'/api/activity/live',{cookie:other.cookie})).json()).devices,[]);
  assert.equal((await postLive(env,pc,{callId:start.callId,eventType:'completed',outcome:'ok',durationMs:25})).status,201);
  assert.equal((await postLive(env,pc,{callId:start.callId})).status,201);
  live=await (await req(env,'/api/activity/live',{cookie:owner.cookie})).json();assert.equal(live.calls.length,0,'late start cannot resurrect completion');
  const firstComplete=randomUUID();assert.equal((await postLive(env,pc,{callId:firstComplete,eventType:'completed',outcome:'error',durationMs:55})).status,201);
  await postLive(env,pc,{callId:firstComplete});
  assert.equal(env.DB.sqlite.prepare('SELECT outcome FROM device_activity_calls WHERE call_id=?').get(firstComplete).outcome,'error');
  const reporter=createActivityReporter({enabled:true,monitorUrl:'http://127.0.0.1',identity:pc,fetchFn:(url,init)=>req(env,'/api/activity/events',{method:'POST',body:JSON.parse(init.body)})});
  assert.equal(await reporter.emit({toolName:'git_status',ok:true,durationMs:7}),true);
  const filtered=await (await req(env,'/api/activity/events?clientKind=codex&deviceId='+pc.logicalDeviceId,{cookie:owner.cookie})).json();
  assert.ok(filtered.events.length>0);assert.ok(filtered.events.every(e=>e.client_kind==='codex'));
  const all=await (await req(env,'/api/activity/events',{cookie:owner.cookie})).json();assert.ok(all.events.some(e=>e.client_kind===null));
  assert.equal((await req(env,'/api/activity/events?clientKind=secret-text',{cookie:owner.cookie})).status,400);
 }finally{env.DB.sqlite.close()}
});
test('heartbeats refresh active calls; stale signals and recovered identities are not reported as live',async()=>{
 const env=makeEnv();try{
  const owner=seedUser(env,'heartbeat'),pc=seedDevice(env,owner),callId=randomUUID(),now=Math.floor(Date.now()/1000);
  await postLive(env,pc,{callId});
  env.DB.sqlite.prepare('UPDATE device_activity_calls SET last_seen_at=?').run(now-100);
  env.DB.sqlite.prepare('UPDATE device_monitor_presence SET received_at=?').run(now-100);
  let live=await (await req(env,'/api/activity/live',{cookie:owner.cookie})).json();assert.equal(live.devices[0].online,false);assert.equal(live.calls[0].state,'stale');
  assert.equal((await postLive(env,pc,{eventType:'heartbeat',activeCallIds:[callId]})).status,201);
  live=await (await req(env,'/api/activity/live',{cookie:owner.cookie})).json();assert.equal(live.devices[0].online,true);assert.equal(live.calls[0].state,'running');
  const history=await (await req(env,'/api/activity/events',{cookie:owner.cookie})).json();assert.equal(history.events.length,1,'heartbeat is not timeline noise');
  env.DB.sqlite.prepare('UPDATE monitor_devices SET provision_device_id=?').run(randomUUID());
  live=await (await req(env,'/api/activity/live',{cookie:owner.cookie})).json();assert.equal(live.devices[0].online,false);assert.equal(live.calls.length,0);
  assert.equal((await postLive(env,pc,{eventType:'heartbeat',activeCallIds:[]})).status,403);
 }finally{env.DB.sqlite.close()}
});
test('live metadata signature, replay and strict privacy allowlist',async()=>{
 const env=makeEnv();try{
  const pc=seedDevice(env,seedUser(env,'liveprivacy')),body=liveBody(pc);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body:{...body,clientKind:'claude'}})).status,403);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body:{...body,prompt:'private'}})).status,400);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body:{...body,sessionTag:'raw-session-token'}})).status,400);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body})).status,201);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body})).status,409);
  assert.equal((await postLive(env,pc,{eventType:'heartbeat',activeCallIds:Array.from({length:65},()=>randomUUID())})).status,400);
  const id=randomUUID();assert.equal((await postLive(env,pc,{eventType:'heartbeat',activeCallIds:[id,id]})).status,400);
 }finally{env.DB.sqlite.close()}
});
test('account signup/login/password/recovery run under the actual Workers PBKDF2 ceiling',async t=>{
 const env=makeEnv(),derive=crypto.subtle.deriveBits.bind(crypto.subtle);
 t.mock.method(crypto.subtle,'deriveBits',(algorithm,...args)=>{if(algorithm.name==='PBKDF2'&&algorithm.iterations>100000)throw new DOMException('Workers PBKDF2 ceiling','NotSupportedError');return derive(algorithm,...args)});
 try{
  const pc=deviceIdentity(env),challenge=await (await req(env,'/api/device-challenges',{method:'POST',body:{provisionDeviceId:pc.deviceId,publicKey:pc.publicKey}})).json();
  const signature=sign('sha256',Buffer.from(claimProofMessage(pc.deviceId,challenge.challengeId,challenge.nonce)),{key:pc.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const claim=await (await req(env,'/api/device-claims',{method:'POST',body:{provisionDeviceId:pc.deviceId,publicKey:pc.publicKey,challengeId:challenge.challengeId,nonce:challenge.nonce,signature}})).json();
  const created=await req(env,'/api/accounts/from-device',{method:'POST',body:{code:claim.claimCode,displayName:'Cap test'}});assert.equal(created.status,201);
  const account=await created.json(),pass='New-password-for-workers-test-2026!';
  const login=await req(env,'/api/login',{method:'POST',body:{username:account.username,password:account.temporaryPassword}});assert.equal(login.status,200);
  assert.equal((await req(env,'/api/password',{method:'POST',cookie:login.headers.get('set-cookie').split(';')[0],body:{oldPassword:account.temporaryPassword,newPassword:pass}})).status,200);
  env.DB.sqlite.prepare('UPDATE users SET password_iterations=210000 WHERE username=?').run(account.username);
  const legacyLogin=await req(env,'/api/login',{method:'POST',body:{username:account.username,password:pass}});assert.equal(legacyLogin.status,401);assert.equal((await legacyLogin.json()).error,'password_recovery_required');
  assert.equal((await req(env,'/api/recovery/reset',{method:'POST',body:{username:account.username,recoveryCode:account.recoveryCode,newPassword:'Reset-password-for-workers-test-2026!'}})).status,200);
  assert.equal((await req(env,'/api/login',{method:'POST',body:{username:account.username,password:'Reset-password-for-workers-test-2026!'}})).status,200);
  assert.equal(env.DB.sqlite.prepare('SELECT password_iterations FROM users WHERE username=?').get(account.username).password_iterations,100000);
  assert.equal((await passwordHash('password','f'.repeat(32))).length,64);
 }finally{env.DB.sqlite.close()}
});
