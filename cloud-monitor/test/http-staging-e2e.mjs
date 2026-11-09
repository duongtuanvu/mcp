#!/usr/bin/env node
// Remote Cloudflare staging E2E only. Ephemeral signing keys stay in memory.
// Never point this script at production, R3, or the provisioning D1.
import { readFile, mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { randomUUID, generateKeyPairSync, randomBytes, createHash, sign } from 'node:crypto';
import assert from 'node:assert/strict';
import { claimProofMessage } from '../src/claim-protocol.mjs';
import { activityMessage,activityLiveMessage } from '../src/activity-protocol.mjs';

const BASE = 'https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev';
const MONITOR_DB = 'linsumi-monitor-staging-db';
const REGISTRY_DB = 'linsumi-monitor-staging-device-registry';
const CONFIG = 'wrangler.staging.toml';
const uuidRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const quoteSQL = s => "'" + String(s).replaceAll("'", "''") + "'";
const sha256 = s => createHash('sha256').update(s).digest('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tempRoot = resolve('.dev-d1-test');
const fixtures = Array.from({length:2}, () => {
  const keys = generateKeyPairSync('ec', {namedCurve:'prime256v1'});
  return {id:randomUUID(), publicKey:keys.publicKey.export({format:'jwk'}), privateKey:keys.privateKey};
});
let tempDir = null;
let seeded = false;
let failed = false;

function wrangler(command) {
  const shell = process.env.ComSpec || 'cmd.exe';
  const execution = spawnSync(shell, ['/d','/s','/c',command], {
    cwd:resolve('.'), encoding:'utf8', timeout:120000,
    maxBuffer:4*1024*1024, windowsHide:true
  });
  if(execution.error || execution.status!==0) {
    throw new Error('Wrangler failed: ' + String(execution.error?.message || execution.stderr || execution.stdout).slice(-1200));
  }
  return execution.stdout;
}
async function executeSQL(db,sql,tag) {
  const file=join(tempDir,tag+'.sql');
  await writeFile(file,sql,{mode:0o600,flag:'wx'});
  const cmd='npx --yes wrangler@4.152.0 d1 execute '+db+
    ' --remote --config '+CONFIG+' --file '+file+' --yes';
  wrangler(cmd);
}
async function http(path,method='GET',body,cookie) {
  const result=await fetch(BASE+path,{
    method,headers:{origin:BASE,...(body?{'content-type':'application/json'}:{}),
      ...(cookie?{cookie}:{})},
    body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(20000)
  });
  const text=await result.text();
  let json=null;try{json=JSON.parse(text)}catch{}
  return {status:result.status,body:json,text,headers:result.headers};
}
const signMessage=(privateKey,message)=>sign('sha256',Buffer.from(message),{
  key:privateKey,dsaEncoding:'ieee-p1363'
}).toString('base64url');
async function setupAccount(f,{race}) {
  const c=await http('/api/device-challenges','POST',{
    provisionDeviceId:f.id,publicKey:f.publicKey
  });
  assert.equal(c.status,201,'device challenge status='+c.status);
  const challengeBody={provisionDeviceId:f.id,publicKey:f.publicKey,
    challengeId:c.body.challengeId,nonce:c.body.nonce,
    signature:signMessage(f.privateKey,claimProofMessage(f.id,c.body.challengeId,c.body.nonce))};
  const claim=await http('/api/device-claims','POST',challengeBody);
  assert.equal(claim.status,201,'signed claim status='+claim.status);
  const replay=await http('/api/device-claims','POST',challengeBody);
  assert.ok([403,409].includes(replay.status),'replayed device challenge status='+replay.status);
  const signupBody={code:claim.body.claimCode,displayName:'Staging disposable device'};
  const signups=await Promise.all(Array.from({length:race?4:1},()=>
    http('/api/accounts/from-device','POST',signupBody)));
  assert.equal(signups.filter(x=>x.status===201).length,1,
    'claim race statuses='+signups.map(x=>x.status));
  if(race) assert.equal(signups.filter(x=>x.status===409).length,3,
    'claim replay statuses='+signups.map(x=>x.status));
  const created=signups.find(x=>x.status===201).body;
  f.username=created.username;
  assert.ok(uuidRE.test(created.deviceId));
  const firstLogin=await http('/api/login','POST',{
    username:f.username,password:created.temporaryPassword
  });
  assert.equal(firstLogin.status,200,'first login status='+firstLogin.status);
  const firstCookie=firstLogin.headers.get('set-cookie')?.split(';')[0];
  assert.ok(firstCookie?.startsWith('ls_monitor='));
  const gated=await http('/api/devices','GET',undefined,firstCookie);
  assert.equal(gated.status,403,'password change gate');
  const nextPassword='Aa1@'+randomBytes(32).toString('hex');
  const rotation=await http('/api/password','POST',{
    oldPassword:created.temporaryPassword,newPassword:nextPassword
  },firstCookie);
  assert.equal(rotation.status,200,'password rotation');
  assert.equal((await http('/api/me','GET',undefined,firstCookie)).status,401,'old cookie revoked');
  const secondLogin=await http('/api/login','POST',{
    username:f.username,password:nextPassword
  });
  assert.equal(secondLogin.status,200,'second login');
  f.cookie=secondLogin.headers.get('set-cookie')?.split(';')[0];
  assert.ok(f.cookie?.startsWith('ls_monitor='));
  const list=await http('/api/devices','GET',undefined,f.cookie);
  assert.equal(list.status,200,'own devices');
  assert.equal(list.body?.devices?.length,1,'exactly one linked device');
  f.deviceId=created.deviceId;
  f.recoveryCode=created.recoveryCode;
  console.log('PASS: '+(race?'4x concurrent signed device claim':'second account')+', ownership, password and session');
}
async function sendEvent(f,event,privateKey=f.privateKey) {
  return http('/api/activity/events','POST',{
    ...event,signature:signMessage(privateKey,activityMessage(event))
  });
}
async function verifyActivity() {
  const f=fixtures[0],other=fixtures[1];
  const e={provisionDeviceId:f.id,eventId:randomUUID(),
    eventTime:Math.floor(Date.now()/1000),toolName:'desktop__click',
    outcome:'ok',durationMs:23};
  assert.equal((await sendEvent(f,e)).status,201,'signed event accepted');
  assert.equal((await sendEvent(f,e)).status,409,'replay rejected');
  const rogue=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  assert.equal((await sendEvent(f,{...e,eventId:randomUUID()},rogue)).status,403,'spoofed signer rejected');
  const own=await http('/api/activity/events?limit=10','GET',undefined,f.cookie);
  assert.equal(own.status,200);
  assert.equal(own.body?.events?.length,1);
  const cross=await http('/api/activity/events?limit=50','GET',undefined,other.cookie);
  assert.equal(cross.status,200);
  assert.equal(cross.body?.events?.length,0,'cross-account activity must be hidden');
  const cors=await fetch(BASE+'/api/device-challenges',{
    method:'POST',headers:{origin:'https://attacker.invalid','content-type':'application/json'},
    body:JSON.stringify({provisionDeviceId:f.id,publicKey:f.publicKey}),
    signal:AbortSignal.timeout(20000)
  });
  assert.equal(cors.status,403,'foreign origin write blocked');
  console.log('PASS: signed event, replay/spoof/foreign-origin denied, cross-owner timeline empty');

  // Bounded real D1 concurrency check: first accepted event plus 130 requests inside 60 seconds.
  const statuses=new Array(130);
  let cursor=0;
  const started=Date.now();
  await Promise.all(Array.from({length:12},async()=>{
    while(true) {
      const i=cursor++;
      if(i>=statuses.length)return;
      const event={...e,eventId:randomUUID(),eventTime:Math.floor(Date.now()/1000),durationMs:12};
      statuses[i]=(await sendEvent(f,event)).status;
    }
  }));
  const elapsed=Date.now()-started;
  const counts=Object.fromEntries([...new Set(statuses)].map(x=>[x,statuses.filter(y=>y===x).length]));
  console.log('Staging D1 activity burst: '+JSON.stringify(counts)+' elapsedMs='+elapsed);
  assert.ok(elapsed<60000,'burst exceeds sliding 60s window; results inconclusive');
  assert.equal(statuses.filter(x=>x===201).length,119,'120 events/min quota reached');
  assert.equal(statuses.filter(x=>x===429).length,11,'excess denied with 429');
  console.log('PASS: 120/minute atomic quota on REAL Cloudflare staging D1');
}
async function verifyLive(){
  const f=fixtures[1],other=fixtures[0],callId=randomUUID();
  async function send(fields){const b={protocolVersion:2,provisionDeviceId:f.id,eventId:randomUUID(),eventTime:Math.floor(Date.now()/1000),...fields};return http('/api/activity/events','POST',{...b,signature:signMessage(f.privateKey,activityLiveMessage(b))})}
  const call={callId,clientKind:'codex',sessionTag:'b'.repeat(16),toolName:'git_status',durationMs:0,outcome:'running'};
  assert.equal((await send({eventType:'started',...call})).status,201,'live start');
  let live=await http('/api/activity/live','GET',undefined,f.cookie);assert.equal(live.status,200);assert.equal(live.body.calls.length,1);assert.equal(live.body.devices[0].online,true);
  const cross=await http('/api/activity/live','GET',undefined,other.cookie);assert.equal(cross.body.calls.length,0,'live cross-owner isolation');
  assert.equal((await send({eventType:'heartbeat',activeCallIds:[callId]})).status,201,'signed heartbeat');
  assert.equal((await send({eventType:'completed',...call,outcome:'ok',durationMs:42})).status,201,'live complete');
  assert.equal((await send({eventType:'started',...call})).status,201,'late start accepted into audit');
  live=await http('/api/activity/live','GET',undefined,f.cookie);assert.equal(live.body.calls.length,0,'late start does not resurrect completed call');
  console.log('PASS: REAL staging live lifecycle, heartbeat, owner isolation and out-of-order completion');
}
async function verifyRecovery() {
  const f=fixtures[0];
  const attempts=Array.from({length:4},()=>({
    username:f.username,recoveryCode:f.recoveryCode,
    newPassword:'Aa1@'+randomBytes(32).toString('hex')
  }));
  const responses=await Promise.all(attempts.map(b=>
    http('/api/recovery/reset','POST',b)));
  const winners=responses.map((r,i)=>r.status===200?i:-1).filter(i=>i>=0);
  console.log('Staging D1 recovery burst statuses: '+responses.map(r=>r.status).join(','));
  assert.equal(winners.length,1,'one use of Recovery Code');
  assert.equal(responses.filter(r=>r.status===401).length,3,
    'other recovery attempts must fail without 500');
  assert.equal((await http('/api/me','GET',undefined,f.cookie)).status,401,'recovery invalidates session');
  const login=await http('/api/login','POST',{
    username:f.username,password:attempts[winners[0]].newPassword
  });
  assert.equal(login.status,200,'recovery winner password valid');
  console.log('PASS: 4x concurrent recovery + session revocation');
}
async function cleanup() {
  if(!tempDir)return;
  if(seeded) {
    const ids=fixtures.map(f=>quoteSQL(f.id)).join(',');
    const where='provision_device_id IN ('+ids+')';
    const owners='SELECT owner_user_id FROM monitor_devices WHERE '+where;
    const devs='SELECT id FROM monitor_devices WHERE '+where;
    const sql=[
      'DELETE FROM device_activity_calls WHERE device_id IN ('+devs+');',
      'DELETE FROM device_monitor_presence WHERE device_id IN ('+devs+');',
      'DELETE FROM device_activity_events WHERE device_id IN ('+devs+');',
      'DELETE FROM device_recovery_audit WHERE device_id IN ('+devs+');',
      'DELETE FROM device_claims WHERE '+where+';',
      'DELETE FROM device_proof_challenges WHERE '+where+';',
      'DELETE FROM account_recovery WHERE user_id IN ('+owners+');',
      'DELETE FROM sessions WHERE user_id IN ('+owners+');',
      'DELETE FROM users WHERE id IN ('+owners+');'
    ].join('\n');
    try {await executeSQL(MONITOR_DB,sql,'monitor-cleanup');console.log('CLEANUP: staging Monitor test users/devices/events deleted')} catch(e) {failed=true;console.error('CLEANUP MONITOR FAILED: '+e.message)}
    try {await executeSQL(REGISTRY_DB,'DELETE FROM device_registrations WHERE device_id IN ('+ids+');','registry-cleanup');console.log('CLEANUP: staging Registry fixture records deleted')} catch(e){failed=true;console.error('CLEANUP REGISTRY FAILED: '+e.message)}
    // Rate-limit hashed buckets expire logically but remain as metadata in login_attempts until DB pruning.
  }
  assert.ok(resolve(tempDir).startsWith(tempRoot+'\\'),'cleanup must stay in the staging test directory');
  await rm(tempDir,{recursive:true,force:true,maxRetries:6,retryDelay:500}).catch(e=>{
    failed=true;console.error('Local temp cleanup failed: '+e.message);
  });
}
try {
  assert.equal(process.argv[2],'--run-staging-only');
  assert.equal(process.platform,'win32','this test uses the Windows npx CLI');
  const config=await readFile(CONFIG,'utf8');
  assert.match(config,/name = "linsumi-cloud-monitor-staging"/);
  assert.match(config,/04a35c15-4d76-4f1b-bf21-152a57b8dd2a/);
  assert.match(config,/10e55a47-2709-402a-b301-2a4792adefe6/);
  assert.ok(!config.includes('f1b25b19-68cc-4bcc-92dd-e3ed9338c928'),
    'production D1 forbidden');
  const health=await http('/api/health');
  assert.equal(health.status,200);
  assert.equal(health.body?.ready,true);
  const noBootstrap=await http('/api/bootstrap','POST',{
    username:'nobody',password:'invalid'
  });
  assert.equal(noBootstrap.status,401,'production-style bootstrap must be disabled');
  await mkdir(tempRoot,{recursive:true});
  tempDir=await mkdtemp(join(tempRoot,'remote-staging-'));
  const registrySql=fixtures.map(f=>{
    const keyHash=sha256(JSON.stringify([f.publicKey.x,f.publicKey.y]));
    return 'INSERT INTO device_registrations (device_id,public_key,key_hash,ip_bucket,registered_day,gateway_port,phase,lease_until,created_at) VALUES ('+
      [quoteSQL(f.id),quoteSQL(JSON.stringify(f.publicKey)),quoteSQL(keyHash),
        "'staging-e2e'",quoteSQL(new Date().toISOString().slice(0,10)),
        '8386',"'ready'",'0','CURRENT_TIMESTAMP'].join(',')+');';
  }).join('\n');
  // Mark before seeding: if Wrangler writes but returns an error, still attempt cleanup.
  seeded=true;
  await executeSQL(REGISTRY_DB,registrySql,'registry-seed');
  console.log('PASS: staging registry seeded with two throwaway PUBLIC device identities');
  // Isolate a basic signup failure from a cross-request D1 race.
  await setupAccount(fixtures[0],{race:false});
  await setupAccount(fixtures[1],{race:true});
  await verifyActivity();
  await verifyLive();
  await verifyRecovery();
  console.log('PASS: LIVE Cloudflare staging D1 security/concurrency E2E');
} catch(e) {
  failed=true;
  console.error('STAGING E2E FAILED: '+String(e.message).slice(0,1800));
} finally {
  await cleanup();
  if(failed)process.exitCode=1;
}
