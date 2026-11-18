import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {randomUUID,generateKeyPairSync,createHash} from 'node:crypto';
import {routeArtifacts,pruneArtifacts,ARTIFACT_TTL_SECONDS,validateArtifactBytes} from '../src/ai-artifacts-api.mjs';
import {signAgentRequest} from '../../extensions/ai-runner-v4/client/agent-sign.mjs';
import {CloudJobTransport} from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import {routeChatHistoryRequest} from '../src/chat-history-api.mjs';
import {sha} from '../src/monitor-security.mjs';

async function setup(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('CREATE TABLE users(id TEXT PRIMARY KEY);'+
 'CREATE TABLE monitor_devices(id TEXT PRIMARY KEY,owner_user_id TEXT,provision_device_id TEXT,public_key_jwk TEXT,key_fingerprint TEXT,disabled_at INTEGER);'+
 'CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY,public_key TEXT,key_hash TEXT,phase TEXT);'+
 'CREATE TABLE device_request_nonces(provision_device_id TEXT,request_id TEXT PRIMARY KEY,expires_at INTEGER);'+
 'CREATE TABLE ai_agent_sessions(id TEXT PRIMARY KEY,device_id TEXT,provision_device_id TEXT,owner_user_id TEXT,token_hash TEXT,expires_at INTEGER);'+
 'CREATE TABLE ai_jobs(id TEXT PRIMARY KEY,owner_user_id TEXT,device_id TEXT,provision_device_id TEXT,status TEXT,ai_runtime TEXT,error_code TEXT,lease_generation INTEGER,cancel_requested_at INTEGER,finished_at INTEGER);'+
 'CREATE TABLE ai_job_events(job_id TEXT,seq INTEGER,event_type TEXT,payload_json TEXT);');
 sqlite.exec(await readFile(new URL('../migration-ai-artifacts.sql',import.meta.url),'utf8'));
 const DB={sqlite,prepare(sql){
  const st=sqlite.prepare(sql);
  return {bind:(...a)=>({
   first:async()=>st.get(...a)??null,
   all:async()=>({results:st.all(...a)}),
   run:async()=>({meta:{changes:Number(st.run(...a).changes)}})
  })};
 }};
 const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const jwk=publicKey.export({format:'jwk'});
 const userId=randomUUID(),otherId=randomUUID(),deviceId=randomUUID(),provisionId=randomUUID(),jobId=randomUUID();
 const token='f'.repeat(64),time=Math.floor(Date.now()/1000);
 sqlite.prepare('INSERT INTO users(id) VALUES(?)').run(userId);
 sqlite.prepare('INSERT INTO users(id) VALUES(?)').run(otherId);
 sqlite.prepare('INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,?)')
  .run(provisionId,JSON.stringify(jwk),await sha(JSON.stringify([jwk.x,jwk.y])),'ready');
 sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,provision_device_id,public_key_jwk,key_fingerprint) VALUES(?,?,?,?,?)')
  .run(deviceId,userId,provisionId,JSON.stringify(jwk),await sha(jwk.x+'.'+jwk.y));
 sqlite.prepare('INSERT INTO ai_agent_sessions(id,device_id,provision_device_id,owner_user_id,token_hash,expires_at) VALUES(?,?,?,?,?,?)')
  .run(randomUUID(),deviceId,provisionId,userId,await sha(token),time+1000000);
 sqlite.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,lease_generation,finished_at) VALUES(?,?,?,?,?,?,?)')
  .run(jobId,userId,deviceId,provisionId,'completed',1,time);
 const saved=new Map();
 const env={DB,PROVISION_DB:DB,AI_UPLOADS:{
  async put(key,bytes){saved.set(key,Buffer.from(bytes))},
  async get(key){return saved.has(key)?{body:saved.get(key)}:null},
  async delete(key){saved.delete(key)}
 }};
 const key=privateKey.export({format:'pem',type:'pkcs8'});
 let clock=time;
 const call=async(path,{method='GET',body=null,headers={},user=userId}={})=>{
  const req=new Request('https://monitor.example'+path,{method,headers,body});
  return routeArtifacts({request:req,env,path,getSession:async()=>user?{id:user}:null,now:()=>clock});
 };
 const upload=async({name='report.csv',bytes=Buffer.from('a,b\n1,2\n'),digest=null,leaseGeneration=1,provisional=false}={})=>{
  const sha256=digest||createHash('sha256').update(bytes).digest('hex');
  const meta={name,size:bytes.length,sha256,leaseGeneration,...(provisional?{provisional:true}:{})};
  const signed=signAgentRequest(key,'upload-artifact',provisionId,jobId,meta);
  return call('/api/ai/agent/jobs/'+jobId+'/artifacts',{method:'POST',user:null,body:bytes,
   headers:{'x-linsumi-artifact':encodeURIComponent(JSON.stringify({...signed,sessionToken:token,meta}))}});
 };
 return {sqlite,env,userId,otherId,deviceId,jobId,provisionId,key,token,saved,time,call,upload,setClock:t=>{clock=t},close:()=>sqlite.close()};
}

test('signed PC uploads outputs and only owner can download',async()=>{
 const f=await setup();
 try{
  const res=await f.upload();
  assert.equal(res.status,201,await res.clone().text());
  const {artifact}=await res.json();
  assert.equal(artifact.expiresAt-f.time,ARTIFACT_TTL_SECONDS);
  assert.equal(f.saved.size,1);
  const duplicate=await f.upload();
  assert.equal(duplicate.status,200);
  assert.equal((await duplicate.json()).artifact.id,artifact.id);
  assert.equal(f.saved.size,1);
  const listing=await f.call('/api/ai/jobs/'+f.jobId+'/artifacts');
  assert.equal(listing.status,200);
  assert.deepEqual((await listing.json()).artifacts.map(a=>a.id),[artifact.id]);
  assert.equal((await f.call('/api/ai/jobs/'+f.jobId+'/artifacts',{user:f.otherId})).status,404);
  const target='/api/ai/artifacts/'+artifact.id+'/download';
  assert.equal((await f.call(target,{user:null})).status,401);
  assert.equal((await f.call(target,{user:f.otherId})).status,404);
  const download=await f.call(target);
  assert.equal(download.status,200);
  assert.match(download.headers.get('content-disposition'),/attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),Buffer.from('a,b\n1,2\n'));
  const nineMeg=Buffer.from('X'.repeat(9*1024*1024));
  assert.equal(validateArtifactBytes(nineMeg,'.txt'),true);
 }finally{f.close()}
});

test('expired files disappear at 72 hours and R2 cleanup removes bytes',async()=>{
 const f=await setup();
 try{
  const r=await f.upload();assert.equal(r.status,201);
  const id=(await r.json()).artifact.id;
  // Device signatures include a ±120s wall-clock freshness check. Exercise
  // the expired-record idempotence branch while the signed proof is fresh.
  f.sqlite.prepare('UPDATE ai_job_artifacts SET expires_at=? WHERE id=?').run(f.time-1,id);
  assert.equal((await f.upload()).status,410,'retry must not extend TTL');
  f.setClock(f.time+ARTIFACT_TTL_SECONDS);
  assert.equal((await f.call('/api/ai/artifacts/'+id+'/download')).status,404);
  assert.deepEqual((await (await f.call('/api/ai/jobs/'+f.jobId+'/artifacts')).json()).artifacts,[]);
  await pruneArtifacts(f.env,f.time+ARTIFACT_TTL_SECONDS);
  assert.equal(f.saved.size,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM ai_job_artifacts').get().n,0);
 }finally{f.close()}
});

test('rejects tampering, traversal, executable types and invalid Job state',async()=>{
 const f=await setup();
 try{
  assert.equal((await f.upload({name:'../secret.csv'})).status,400);
  assert.equal((await f.upload({name:'danger.exe'})).status,400);
  assert.equal((await f.upload({digest:'0'.repeat(64)})).status,415);
  f.sqlite.prepare("UPDATE ai_jobs SET status='running' WHERE id=?").run(f.jobId);
  assert.equal((await f.upload()).status,409);
  assert.equal(f.saved.size,0);
 }finally{f.close()}
});

test('provisional Pi Excel files require signed review status without becoming completed',async()=>{
  const f=await setup();
  try{
    // Route checks XLSX magic. Full structural checking is enforced by PC Agent.
    const bytes=Buffer.from([0x50,0x4b,0x03,0x04,1,2,3]);
    f.sqlite.prepare("UPDATE ai_jobs SET status='needs_review', ai_runtime='pi', error_code='EXCEL_VERIFY_UNKNOWN' WHERE id=?").run(f.jobId);
    assert.equal((await f.upload({name:'review.xlsx',bytes})).status,409,'unsigned provisional status forbidden');
    const allowed=await f.upload({name:'review.xlsx',bytes,provisional:true});
    assert.equal(allowed.status,201,await allowed.clone().text());
    assert.equal(f.sqlite.prepare('SELECT status FROM ai_jobs WHERE id=?').get(f.jobId).status,'needs_review');
    assert.equal((await f.call('/api/ai/jobs/'+f.jobId+'/artifacts')).status,200);
    f.sqlite.prepare("UPDATE ai_jobs SET error_code='EXCEL_VERIFY_FAILED' WHERE id=?").run(f.jobId);
    assert.equal((await f.upload({name:'another.xlsx',bytes,provisional:true})).status,409);
    f.sqlite.prepare("UPDATE ai_jobs SET status='failed', error_code='EXCEL_VERIFY_UNKNOWN' WHERE id=?").run(f.jobId);
    assert.equal((await f.upload({name:'another.xlsx',bytes,provisional:true})).status,409);
    f.sqlite.prepare("UPDATE ai_jobs SET status='needs_review', ai_runtime='codex' WHERE id=?").run(f.jobId);
    assert.equal((await f.upload({name:'another.xlsx',bytes,provisional:true})).status,409);
    f.sqlite.prepare("UPDATE ai_jobs SET status='completed', ai_runtime='pi' WHERE id=?").run(f.jobId);
    assert.equal((await f.upload({name:'another.xlsx',bytes,provisional:true})).status,409,'completed jobs must use normal signing');
  }finally{f.close()}
});

test('actual CloudJobTransport signs bytes for the private Worker route',async()=>{
 const f=await setup();
 try{
  const transport=new CloudJobTransport({
   monitorBaseUrl:'https://monitor.example',
   identity:{deviceId:f.provisionId,privateKeyPem:f.key},
   fetchFn:(url,options)=>routeArtifacts({
    request:new Request(url,options),env:f.env,path:new URL(url).pathname,
    getSession:async()=>null,now:()=>f.time
   })
  });
  transport.sessionToken=f.token;
  transport.expiresAt=Date.now()+3600000;
  const bytes=Buffer.from('created by agent\n'),sha256=createHash('sha256').update(bytes).digest('hex');
  const first=await transport.uploadArtifact(f.jobId,{name:'result.txt',size:bytes.length,sha256,bytes},1);
  assert.equal(first.artifact.name,'result.txt');
  const again=await transport.uploadArtifact(f.jobId,{name:'result.txt',size:bytes.length,sha256,bytes},1);
  assert.equal(again.idempotent,true);
  assert.equal(f.saved.size,1);
 }finally{f.close()}
});

test('Chat history includes only owned unexpired output file cards',async()=>{
 const f=await setup();
 try{
  const created=await f.upload();
  assert.equal(created.status,201);
  const artifact=(await created.json()).artifact;
  const conversationId=randomUUID();
  f.sqlite.exec('CREATE TABLE ai_conversations(id TEXT PRIMARY KEY,owner_user_id TEXT,device_id TEXT,title TEXT,thread_id TEXT,created_at INTEGER,updated_at INTEGER,deleted_at INTEGER);'+
   'CREATE TABLE ai_conversation_jobs(conversation_id TEXT,job_id TEXT,created_at INTEGER);'+
   'CREATE TABLE ai_chat_results(job_id TEXT,result_text TEXT);');
  f.sqlite.exec('ALTER TABLE ai_jobs ADD COLUMN prompt TEXT; ALTER TABLE ai_jobs ADD COLUMN created_at INTEGER;'+
   'ALTER TABLE ai_jobs ADD COLUMN result_preview TEXT;');
  f.sqlite.prepare('UPDATE ai_jobs SET prompt=?,created_at=?,result_preview=? WHERE id=?')
   .run('Make a report',f.time,'Report ready',f.jobId);
  f.sqlite.prepare('INSERT INTO ai_conversations(id,owner_user_id,device_id,title,created_at,updated_at) VALUES(?,?,?,?,?,?)')
   .run(conversationId,f.userId,f.deviceId,'Report',f.time,f.time);
  f.sqlite.prepare('INSERT INTO ai_conversation_jobs(conversation_id,job_id,created_at) VALUES(?,?,?)')
   .run(conversationId,f.jobId,f.time);
  const read=async(user,clock)=>routeChatHistoryRequest({
   request:new Request('https://monitor.example/api/ai/conversations/'+conversationId),
   env:f.env,path:'/api/ai/conversations/'+conversationId,getSession:async()=>user?{id:user}:null,
   readBody:async()=>({}),now:()=>clock,
   json:(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json'}})
  });
  // A finished AI job may still owe two output files. The completion metadata
  // is durable even if the PC loses its upload ACK or its network connection.
  f.sqlite.prepare('INSERT INTO ai_job_events(job_id,seq,event_type,payload_json) VALUES(?,?,?,?)')
   .run(f.jobId,1,'job.completed',JSON.stringify({artifactsExpected:2}));
  const owner=await read(f.userId,f.time);
  assert.equal(owner.status,200);
  const pending=(await owner.json()).turns[0];
  assert.deepEqual(pending.artifacts.map(a=>a.id),[artifact.id]);
  assert.deepEqual(pending.delivery,{expected:2,received:1,status:'pending'});
  assert.equal((await read(f.otherId,f.time)).status,404);
  const second=await f.upload({name:'second.csv'});
  assert.equal(second.status,201,'second output is stored without a new AI run');
  const delivered=(await (await read(f.userId,f.time)).json()).turns[0];
  assert.deepEqual(delivered.delivery,{expected:2,received:2,status:'delivered'});
  const after=await read(f.userId,f.time+ARTIFACT_TTL_SECONDS);
  const expired=(await after.json()).turns[0];
  assert.deepEqual(expired.artifacts,[]);
  assert.deepEqual(expired.delivery,{expected:2,received:0,status:'expired'});
 }finally{f.close()}
});
