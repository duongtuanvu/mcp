import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,generateKeyPairSync,createHash,sign} from 'node:crypto';
import worker from '../src/worker.mjs';
import {activityMessage} from '../src/activity-protocol.mjs';
import {createActivityReporter,normalizeToolName} from '../client/activity-reporter.mjs';

const origin='https://monitor.linhsumi.io.vn';
const sha=s=>createHash('sha256').update(s).digest('hex');
class Db {
  constructor(){
    this.sqlite=new DatabaseSync(':memory:');
    for(const name of ['schema.sql','migration-device-ownership.sql','migration-device-proof.sql','migration-activity-events.sql','migration-activity-live.sql','migration-oneclick.sql','migration-ai-jobs.sql','migration-ai-model-management.sql'])
      this.sqlite.exec(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'));
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY,public_key TEXT,key_hash TEXT,phase TEXT)');
  }
  prepare(query){const st=this.sqlite.prepare(query);return {bind:(...args)=>({
    first:async()=>st.get(...args)||null,
    all:async()=>({results:st.all(...args)}),
    run:async()=>({meta:{changes:Number(st.run(...args).changes)}})
  })};}
}
function makeEnv(){
  const DB=new Db();return {DB,PROVISION_DB:DB};
}
function seedUser(env,name){
  const id=randomUUID(),token=randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','');
  const t=Math.floor(Date.now()/1000);
  env.DB.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
    .run(id,name,'b'.repeat(32),'c'.repeat(64),210000,t,t);
  env.DB.sqlite.prepare('INSERT INTO sessions(id_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)')
    .run(sha(token),id,t,t+3600);
  return {id,cookie:'ls_monitor='+token};
}
function seedDevice(env,user){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const identity={deviceId:randomUUID(),publicKey:pair.publicKey.export({format:'jwk'}),
    privateKeyPem:pair.privateKey.export({format:'pem',type:'pkcs8'}).toString()};
  const id=randomUUID(),t=Math.floor(Date.now()/1000);
  const k=identity.publicKey,fp=sha(k.x+'.'+k.y);
  env.DB.sqlite.prepare(
    'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)'
  ).run(id,user.id,'Test PC',identity.deviceId,JSON.stringify(k),fp,t,t);
  env.DB.sqlite.prepare("INSERT INTO device_registrations VALUES(?,?,?,'ready')")
    .run(identity.deviceId,JSON.stringify(k),sha(JSON.stringify([k.x,k.y])));
  return {...identity,logicalDeviceId:id};
}
async function req(env,route,options={}){
  return worker.fetch(new Request(origin+route,{
    method:options.method||'GET',
    headers:{...(options.cookie?{cookie:options.cookie}:{}),
      ...(options.body?{'content-type':'application/json',origin}:{}),
      ...(options.headers||{})},
    body:options.body?JSON.stringify(options.body):undefined
  }),env);
}
async function signed(env,identity,overrides={},signingKey=identity.privateKeyPem){
  const b={provisionDeviceId:identity.deviceId,eventId:randomUUID(),
    eventTime:Math.floor(Date.now()/1000),toolName:'desktop__click',outcome:'ok',
    durationMs:123,...overrides};
  const signature=sign('sha256',Buffer.from(activityMessage(b)),{key:signingKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return {body:{...b,signature},response:await req(env,'/api/activity/events',{method:'POST',body:{...b,signature}})};
}
test('signed metadata-only reporter and cross-account read isolation',async()=>{
  const env=makeEnv(),alice=seedUser(env,'alice1'),bob=seedUser(env,'bobby1');
  const pc=seedDevice(env,alice);
  let captured;
  const reporter=createActivityReporter({
    enabled:true,monitorUrl:'http://127.0.0.1:18789',identity:pc,
    fetchFn:async(url,init)=>{
      captured=JSON.parse(init.body);
      return worker.fetch(new Request(url,init),env);
    }
  });
  assert.equal(await reporter.emit({toolName:'Desktop__Click',ok:true,durationMs:42,
    input:'secret prompt should not be sent',result:'secret output'}),true);
  assert.deepEqual(Object.keys(captured).sort(),[
    'durationMs','eventId','eventTime','outcome','provisionDeviceId','signature','toolName'
  ]);
  assert.equal(captured.toolName,'desktop__click');
  assert.equal((await req(env,'/api/activity/events')).status,401);
  assert.equal((await req(env,'/api/activity/events',{cookie:'ls_monitor=bad'})).status,401);
  let response=await req(env,'/api/activity/events',{cookie:bob.cookie});
  assert.equal(response.status,200);
  assert.equal((await response.json()).events.length,0);
  response=await req(env,'/api/activity/events?limit=10',{cookie:alice.cookie});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].tool_name,'desktop__click');
  assert.equal(result.events[0].duration_ms,42);
  assert.equal(result.events[0].device_id,pc.logicalDeviceId);
  assert.ok(!JSON.stringify(result).includes('secret'));
  response=await req(env,'/api/activity/events?deviceId='+pc.logicalDeviceId,{cookie:bob.cookie});
  assert.deepEqual((await response.json()).events,[]);
  assert.equal(normalizeToolName('desktop__Click'),'desktop__click');
  assert.equal(await reporter.emit({toolName:'file: C:\\sensitive',ok:true,durationMs:1}),false);
  assert.throws(()=>createActivityReporter({enabled:true,monitorUrl:'http://example.com'}),/HTTPS/);
  env.DB.sqlite.close();
});
test('replay, spoofed signature, altered fields, stale timestamp and old key rejected',async()=>{
  const env=makeEnv(),alice=seedUser(env,'alice2'),pc=seedDevice(env,alice);
  const one=await signed(env,pc);assert.equal(one.response.status,201);
  assert.equal((await req(env,'/api/activity/events',{method:'POST',body:one.body})).status,409);
  const forged=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  assert.equal((await signed(env,pc,{},forged)).response.status,403);
  assert.equal((await signed(env,pc,{eventTime:Math.floor(Date.now()/1000)-700})).response.status,400);
  assert.equal((await signed(env,pc,{toolName:'foo/bar'})).response.status,400);
  assert.equal((await signed(env,pc,{prompt:'do not store'})).response.status,400);
  const oldId=pc.deviceId;
  env.DB.sqlite.prepare('UPDATE monitor_devices SET provision_device_id=?,credential_generation=2 WHERE id=?')
    .run(randomUUID(),pc.logicalDeviceId);
  assert.equal((await signed(env,{...pc,deviceId:oldId})).response.status,403);
  const listing=await (await req(env,'/api/activity/events',{cookie:alice.cookie})).json();
  assert.equal(listing.events.length,1,'logical event history retained after reinstall');
  env.DB.sqlite.close();
});
test('retention, per-device rate limit and scheduled pruning',async()=>{
  const env=makeEnv(),alice=seedUser(env,'alice3'),pc=seedDevice(env,alice);
  const t=Math.floor(Date.now()/1000);
  const insert=env.DB.sqlite.prepare(
    'INSERT INTO device_activity_events(device_id,event_id,owner_user_id,event_time,received_at,tool_name,outcome,duration_ms) VALUES(?,?,?,?,?,?,?,?)'
  );
  insert.run(pc.logicalDeviceId,randomUUID(),alice.id,t-9*86400,t-9*86400,'terminal_execute','ok',50);
  const initial=await req(env,'/api/activity/events',{cookie:alice.cookie});
  assert.equal((await initial.json()).events.length,0,'7-day read retention');
  await worker.scheduled({},env);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) n FROM device_activity_events').get().n,0);
  for(let i=0;i<120;i++)insert.run(pc.logicalDeviceId,randomUUID(),alice.id,t,t,'desktop__click','ok',1);
  assert.equal((await signed(env,pc)).response.status,429);
  assert.equal((await req(env,'/api/activity/events?limit=999',{cookie:alice.cookie})).status,200);
  const rows=await (await req(env,'/api/activity/events?limit=999',{cookie:alice.cookie})).json();
  assert.equal(rows.events.length,50,'read page bounded to 50');
  env.DB.sqlite.close();
});

test('parallel signed events never exceed the per-device 120/minute quota',async()=>{
  const env=makeEnv(),owner=seedUser(env,'alice4'),pc=seedDevice(env,owner);
  try {
    const results=await Promise.all(Array.from({length:160},()=>signed(env,pc)));
    const counts=results.reduce((acc,x)=>{
      const status=x.response.status;
      acc[status]=(acc[status]||0)+1;
      return acc;
    },{});
    const saved=env.DB.sqlite.prepare(
      'SELECT COUNT(*) AS n FROM device_activity_events WHERE device_id=?'
    ).get(pc.logicalDeviceId).n;
    assert.equal(counts[201],120,'exactly 120 events accepted');
    assert.equal(counts[429],40,'remaining events explicitly rate-limited');
    assert.equal(saved,120,'concurrent requests cannot bypass quota');
  } finally {
    env.DB.sqlite.close();
  }
});
