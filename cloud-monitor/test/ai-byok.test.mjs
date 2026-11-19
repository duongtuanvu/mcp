import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptByokKey,decryptByokKey} from '../src/ai-byok-crypto.mjs';
import {topTenByokModels,byokCompatible,loadByokModels} from '../src/ai-byok-models.mjs';
import {byokCredentialForJob} from '../src/ai-byok-api.mjs';
import {settleJobCredits} from '../src/ai-credits.mjs';
import {makeEnv,seedUser,seedDevice,req} from './live-fixture.mjs';
import {signAgentRequest} from '../../extensions/ai-runner-v4/client/agent-sign.mjs';

const master='a3'.repeat(32);
test('BYOK AES-256-GCM protects key per owner, provider and version',async()=>{
 const env={LINSUMI_BYOK_MASTER_KEY:master},key='sk-fixture-not-a-real-secret';
 const record=await encryptByokKey(env,'u1','openai',key);
 assert.equal(await decryptByokKey(env,'u1','openai',{
  key_version:record.keyVersion,iv_hex:record.ivHex,cipher_hex:record.cipherHex
 }),key);
 assert.ok(!record.cipherHex.includes(key));
 await assert.rejects(decryptByokKey(env,'u2','openai',{
  key_version:record.keyVersion,iv_hex:record.ivHex,cipher_hex:record.cipherHex
 }),/byok_key_unavailable/);
 await assert.rejects(decryptByokKey(env,'u1','anthropic',{
  key_version:record.keyVersion,iv_hex:record.ivHex,cipher_hex:record.cipherHex
 }),/byok_key_unavailable/);
 assert.notEqual((await encryptByokKey(env,'u1','openai',key)).cipherHex,record.cipherHex);
});

test('BYOK model catalog excludes incompatible models and returns ten latest',()=>{
 const sample=Array.from({length:18},(_,i)=>({id:'gpt-6.'+i,created:100+i}));
 sample.push({id:'text-embedding-3-large',created:999});
 sample.push({id:'gpt-6.99-realtime',created:999});
 const results=topTenByokModels('openai',sample);
 assert.equal(results.length,10);
 assert.equal(results[0].model,'gpt-6.17');
 assert.equal(results.at(-1).model,'gpt-6.8');
 assert.equal(byokCompatible('anthropic','claude-sonnet-4-5'),true);
 assert.equal(byokCompatible('google','gemini-2.5-pro'),true);
 assert.equal(byokCompatible('google','imagen-4.0'),false);
 assert.deepEqual(topTenByokModels('google',[
  {name:'models/gemini-2.5-pro',supportedGenerationMethods:['generateContent']},
  {name:'models/gemini-2.5-flash',supportedGenerationMethods:['countTokens']}
 ]).map(x=>x.model),['gemini-2.5-pro']);
});

test('BYOK official model discovery rejects unauthorized keys without returning secrets',async()=>{
 await assert.rejects(loadByokModels('openai','sk-secret',{
  fetchFn:async()=>new Response('{}',{status:401})
 }),/byok_invalid_api_key/);
});

test('BYOK member isolation, zero-credit job and immutable key version',async()=>{
 const env=makeEnv();
 env.LINSUMI_BYOK_MASTER_KEY=master;
 env.LINSUMI_TEST_LEGACY_DELIVERY='1';
 const user=seedUser(env,'byokuser01'),other=seedUser(env,'byokuser02');
 const pc=seedDevice(env,user);
 env.DB.sqlite.prepare('UPDATE ai_credit_wallets SET balance_credits=0 WHERE user_id=?').run(user.id);
 env.DB.sqlite.prepare('INSERT INTO ai_agent_presence(device_id,last_seen_at) VALUES(?,?)')
  .run(pc.logicalDeviceId,Math.floor(Date.now()/1000));
 const previous=globalThis.fetch;
 globalThis.fetch=async url=>{
  if(String(url).includes('/v1/models'))
   return new Response(JSON.stringify({data:[{id:'gpt-6.1',created:200},{id:'gpt-6.0',created:100}]}),
    {status:200,headers:{'content-type':'application/json'}});
  throw Error('unexpected request');
 };
 try {
  const saved=await req(env,'/api/ai/byok/key',{
   method:'PUT',cookie:user.cookie,body:{provider:'openai',apiKey:'sk-test-byok-secret'}
  });
  assert.equal(saved.status,200);
  assert.equal((await saved.json()).providers.find(p=>p.id==='openai').configured,true);
  const stored=env.DB.sqlite.prepare('SELECT * FROM ai_user_api_keys WHERE user_id=? AND provider=?')
   .get(user.id,'openai');
  assert.ok(stored.cipher_hex);
  assert.ok(!JSON.stringify(stored).includes('sk-test-byok-secret'));
  const otherView=await req(env,'/api/ai/byok',{cookie:other.cookie});
  assert.equal((await otherView.json()).providers.find(p=>p.id==='openai').configured,false);
  const active=await req(env,'/api/ai/byok/settings',{method:'PUT',cookie:user.cookie,
   body:{useMyApiKey:true,provider:'openai',model:'gpt-6.1'}});
  assert.equal(active.status,200);
  assert.equal((await active.json()).useMyApiKey,true);
  const runtime=env.DB.sqlite.prepare('SELECT pi_enabled FROM ai_runtime_settings WHERE singleton=1').get();
  assert.equal(runtime.pi_enabled,0,'fixture default remains Codex/Claude');
  const catalog=await req(env,'/api/ai/models',{cookie:user.cookie});
  assert.deepEqual((await catalog.json()).models.map(m=>m.model),['gpt-6.1','gpt-6.0']);
  const create=await req(env,'/api/ai/jobs',{method:'POST',cookie:user.cookie,
   body:{deviceId:pc.logicalDeviceId,prompt:'Hello BYOK'}});
  assert.ok(create.status>=200&&create.status<300,'job created without app credit');
  const created=await create.json();
  const job=env.DB.sqlite.prepare('SELECT * FROM ai_jobs WHERE id=?').get(created.jobId);
  assert.equal(job.api_source,'byok');
  assert.equal(job.byok_key_version,stored.key_version);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM ai_job_credit_rates WHERE job_id=?')
   .get(job.id).total,0);
  assert.equal(await byokCredentialForJob(env,job),'sk-test-byok-secret');
  const signed=(operation,device=pc,jobId='')=>
   signAgentRequest(device.privateKeyPem,operation,device.deviceId,jobId);
  const session=await req(env,'/api/ai/agent/session',{method:'POST',
   body:signed('session')});
  assert.equal(session.status,201);
  const sessionToken=(await session.json()).sessionToken;
  const claim=await req(env,'/api/ai/agent/claim',{method:'POST',
   body:{...signed('claim'),sessionToken,modelPolicyV1:true,
    byokCredentialV1:true,remoteToolsPolicyV1:true,attachmentsV1:true}});
  assert.equal(claim.status,200);
  const claimed=(await claim.json()).job;
  assert.equal(claimed.apiSource,'byok');
  assert.equal(claimed.byokKeyVersion,stored.key_version);
  const credentialRoute='/api/ai/agent/jobs/'+job.id+'/byok-key';
  const wrongLease=await req(env,credentialRoute,{method:'POST',
   body:{...signed('byok-key',pc,job.id),sessionToken,leaseGeneration:claimed.leaseGeneration+1}});
  assert.equal(wrongLease.status,409);
  const strangerPc=seedDevice(env,other);
  const strangerSession=await req(env,'/api/ai/agent/session',{method:'POST',
   body:signed('session',strangerPc)});
  assert.equal(strangerSession.status,201);
  const strangerToken=(await strangerSession.json()).sessionToken;
  const wrongOwner=await req(env,credentialRoute,{method:'POST',
   body:{...signed('byok-key',strangerPc,job.id),sessionToken:strangerToken,
    leaseGeneration:claimed.leaseGeneration}});
  assert.equal(wrongOwner.status,409);
  const credential=await req(env,credentialRoute,{method:'POST',
   body:{...signed('byok-key',pc,job.id),sessionToken,
    leaseGeneration:claimed.leaseGeneration}});
  assert.equal(credential.status,200);
  assert.equal((await credential.json()).apiKey,'sk-test-byok-secret');
  assert.equal(credential.headers.get('cache-control'),'no-store');

  env.DB.sqlite.prepare("UPDATE ai_jobs SET status='completed',usage_json=? WHERE id=?")
   .run(JSON.stringify({input_tokens:1000,output_tokens:1000}),job.id);
  assert.equal(await settleJobCredits(env,job.id),null);
  assert.equal(env.DB.sqlite.prepare('SELECT balance_credits FROM ai_credit_wallets WHERE user_id=?')
   .get(user.id).balance_credits,0);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM ai_job_credit_charges WHERE job_id=?')
   .get(job.id).total,0);

  const second=await req(env,'/api/ai/jobs',{method:'POST',cookie:user.cookie,
   body:{deviceId:pc.logicalDeviceId,prompt:'old-agent capability check'}});
  assert.equal(second.status,201);
  const secondId=(await second.json()).jobId;
  const oldAgent=await req(env,'/api/ai/agent/claim',{method:'POST',
   body:{...signed('claim'),sessionToken,modelPolicyV1:true,
    remoteToolsPolicyV1:true,attachmentsV1:true}});
  assert.equal(oldAgent.status,409,'old Agent never receives BYOK work');
  assert.equal(env.DB.sqlite.prepare('SELECT status FROM ai_jobs WHERE id=?')
   .get(secondId).status,'failed');
  await req(env,'/api/ai/byok/key',{method:'DELETE',cookie:user.cookie,body:{provider:'openai'}});
  await assert.rejects(byokCredentialForJob(env,job),/byok_credential_changed/);
 }finally{globalThis.fetch=previous;}
});
