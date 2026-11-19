import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,generateKeyPairSync,createHash,sign} from 'node:crypto';
import worker from '../src/worker.mjs';
import {activityLiveMessage} from '../src/activity-protocol.mjs';
export const origin='https://monitor.test';
const sha=s=>createHash('sha256').update(s).digest('hex');
export function makeEnv(){
  const sqlite=new DatabaseSync(':memory:');
  for(const file of ['schema.sql','migration-device-ownership.sql','migration-device-proof.sql','migration-activity-events.sql','migration-account-recovery.sql', 'migration-authenticator-2fa.sql','migration-activity-live.sql','migration-oneclick.sql','migration-ai-jobs.sql','migration-ai-model-management.sql','migration-ai-model-pricing.sql','migration-ai-runtime.sql','migration-workflows.sql','migration-ai-credits.sql', 'migration-ai-byok.sql','migration-chat-history.sql','migration-release-health.sql'])sqlite.exec(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
  sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY,public_key TEXT,key_hash TEXT,phase TEXT)');
  sqlite.exec("INSERT OR IGNORE INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES('openai','gpt-5.6-terra',2,10,0.2,'test-fixture',unixepoch())");
  const DB={sqlite,prepare(sql){const st=sqlite.prepare(sql);return {bind:(...args)=>({first:async()=>st.get(...args)||null,all:async()=>({results:st.all(...args)}),run:async()=>({meta:{changes:Number(st.run(...args).changes)}})})}},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
  return {DB,PROVISION_DB:DB,LINSUMI_ENABLE_SCREEN_LIVE:'1'}; // Existing screen tests explicitly enable Live.
}
export function seedUser(env,name){
  const id=randomUUID(),token=randomUUID().replaceAll('-','')+randomUUID().replaceAll('-',''),t=Math.floor(Date.now()/1000);
  env.DB.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)').run(id,name,'a'.repeat(32),'b'.repeat(64),100000,t,t);
  env.DB.sqlite.prepare('INSERT INTO sessions(id_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(sha(token),id,t,t+3600);
  return {id,cookie:'ls_monitor='+token};
}
export function deviceIdentity(env){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=pair.publicKey.export({format:'jwk'}),deviceId=randomUUID();
  env.DB.sqlite.prepare("INSERT INTO device_registrations VALUES(?,?,?,'ready')").run(deviceId,JSON.stringify(publicKey),sha(JSON.stringify([publicKey.x,publicKey.y])));
  return {deviceId,publicKey,privateKey:pair.privateKey,privateKeyPem:pair.privateKey.export({format:'pem',type:'pkcs8'}).toString()};
}
export function seedDevice(env,user){
  const pc=deviceIdentity(env),id=randomUUID(),t=Math.floor(Date.now()/1000);
  env.DB.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(id,user.id,'Disposable PC',pc.deviceId,JSON.stringify(pc.publicKey),sha(pc.publicKey.x+'.'+pc.publicKey.y),t,t);
  return {...pc,logicalDeviceId:id};
}
export async function req(env,route,{method='GET',body,cookie,headers={}}={}){
  return worker.fetch(new Request(origin+route,{method,headers:{...(body?{'content-type':'application/json',origin}:{}),...(cookie?{cookie}:{}),...headers},body:body?JSON.stringify(body):undefined}),env);
}
export function liveBody(pc,overrides={}){
  const b={protocolVersion:2,provisionDeviceId:pc.deviceId,eventId:randomUUID(),eventTime:Math.floor(Date.now()/1000),eventType:'started',callId:randomUUID(),clientKind:'codex',sessionTag:'a'.repeat(16),toolName:'git_status',outcome:'running',durationMs:0,...overrides};
  if(b.eventType==='heartbeat')for(const k of ['callId','clientKind','sessionTag','toolName','outcome','durationMs'])delete b[k];
  return {...b,signature:sign('sha256',Buffer.from(activityLiveMessage(b)),{key:pc.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};
}
export const postLive=(env,pc,overrides)=>req(env,'/api/activity/events',{method:'POST',body:liveBody(pc,overrides)});
