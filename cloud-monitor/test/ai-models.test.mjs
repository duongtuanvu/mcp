import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {makeEnv,seedUser,seedDevice,req} from './live-fixture.mjs';
import {resolveJobModel,codexCompatibleModel} from '../src/ai-models-api.mjs';
import {priceForModel,MODEL_PRICE_MAP_URL} from '../src/ai-model-pricing.mjs';
import {calculateCredits,settleJobCredits} from '../src/ai-credits.mjs';
import {randomUUID} from 'node:crypto';

test('AI model catalog: default/member/admin/user override/disabled/runtime',async()=>{
 assert.equal(codexCompatibleModel('gpt-6.1-sol'),true);
 assert.equal(codexCompatibleModel('gpt-image-2'),false);
 const env=makeEnv(),member=seedUser(env,'modelmember'),admin=seedUser(env,'modeladmin');
 env.LINSUMI_TEST_TRACE_ERROR='1';
 assert.equal(env.DB.sqlite.prepare('SELECT role FROM users WHERE id=?').get(member.id).role,'member');
 env.DB.sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.id);
 const publicView=await req(env,'/api/ai/models',{cookie:member.cookie});
 assert.equal(publicView.status,200);
 assert.equal((await publicView.json()).defaultModel.model,'gpt-5.6-terra');
 assert.equal((await req(env,'/api/admin/ai/models',{cookie:member.cookie})).status,403);
 assert.equal((await req(env,'/api/admin/ai/models',{cookie:admin.cookie})).status,200);
 env.MONITOR_ADMIN_USERNAMES='modelmember';
 assert.equal((await req(env,'/api/admin/ai/models',{cookie:member.cookie})).status,403,'legacy env username cannot grant AI admin role');
 let result=await resolveJobModel(env,member.id);
 assert.deepEqual(result,{aiProvider:'openai',model:'gpt-5.6-terra',aiRuntime:'codex'});
 env.DB.sqlite.prepare('INSERT INTO ai_models(provider,model,display_name,updated_at) VALUES(?,?,?,?)')
   .run('openai','gpt-6-codex','GPT-6 Codex',Date.now());
 const update=(cookie,path,data,method='POST')=>req(env,path,{method,body:data,cookie});
 assert.equal((await update(member.cookie,'/api/ai/models/selection',{provider:'openai',model:'gpt-6-codex'},'PUT')).status,200);
 result=await resolveJobModel(env,member.id);
 assert.equal(result.model,'gpt-6-codex');
 assert.equal((await update(admin.cookie,'/api/admin/ai/default',{provider:'openai',model:'gpt-6-codex'})).status,200);
 assert.equal((await resolveJobModel(env,admin.id)).model,'gpt-6-codex');
 assert.equal((await update(admin.cookie,'/api/admin/ai/models/toggle',{provider:'openai',model:'gpt-6-codex',enabled:false})).status,409);
 assert.equal((await update(admin.cookie,'/api/admin/ai/default',{provider:null,model:null})).status,200);
 assert.equal((await update(admin.cookie,'/api/admin/ai/models/toggle',{provider:'openai',model:'gpt-6-codex',enabled:false})).status,200);
 assert.equal((await resolveJobModel(env,member.id)).error,'selected_ai_model_disabled');
 assert.equal((await update(member.cookie,'/api/ai/models/selection',{provider:null,model:null},'PUT')).status,200);
 assert.equal((await resolveJobModel(env,member.id)).error,'ai_default_not_configured');
 assert.equal((await update(admin.cookie,'/api/admin/ai/default',{provider:'openai',model:'gpt-5.6-terra'})).status,200);
 assert.equal((await resolveJobModel(env,member.id)).model,'gpt-5.6-terra');
 assert.equal((await update(admin.cookie,'/api/admin/ai/users/role',{userId:member.id,role:'admin'})).status,200);
 assert.equal(env.DB.sqlite.prepare('SELECT role FROM users WHERE id=?').get(member.id).role,'admin');
 assert.equal((await update(admin.cookie,'/api/admin/ai/users/role',{userId:admin.id,role:'member'})).status,409);
 env.DB.sqlite.prepare('INSERT INTO ai_models(provider,model,display_name,updated_at) VALUES(?,?,?,?)')
   .run('anthropic','claude-test','Claude Test',Date.now());
 assert.equal((await update(member.cookie,'/api/ai/models/selection',{provider:'anthropic',model:'claude-test'},'PUT')).status,200);
 assert.deepEqual(await resolveJobModel(env,member.id),{aiProvider:'anthropic',model:'claude-test',aiRuntime:'claude'});
 const missingKey=await update(admin.cookie,'/api/admin/ai/models/sync',{provider:'anthropic'});
 assert.equal(missingKey.status,503);
 assert.deepEqual(await missingKey.json(),{error:'provider_api_key_missing',provider:'anthropic',secretName:'ANTHROPIC_MODELS_API_KEY'});
});

test('Only exact direct-provider model prices with all three rates are included',()=>{
 const map={
  'gpt-6-codex':{litellm_provider:'openai',mode:'chat',input_cost_per_token:0.000002,output_cost_per_token:0.00001,cache_read_input_token_cost:0.0000001},
  'openai/gpt-6-no-cache':{litellm_provider:'openai',mode:'chat',input_cost_per_token:0.000001,output_cost_per_token:0.000005},
  'gemini/gemini-2.5-flash':{litellm_provider:'gemini',mode:'chat',input_cost_per_token:0.0000003,output_cost_per_token:0.0000025,cache_read_input_token_cost:0.00000003},
  'claude-test':{litellm_provider:'anthropic',mode:'chat',input_cost_per_token:0.000002,output_cost_per_token:0.00001,cache_read_input_token_cost:0},
  'gpt-6-wrong-provider':{litellm_provider:'openrouter',mode:'chat',input_cost_per_token:0.000002,output_cost_per_token:0.00001,cache_read_input_token_cost:0.0000001}
 };
 assert.deepEqual(priceForModel('openai','gpt-6-codex',map),{inputUsdPerMillion:2,outputUsdPerMillion:10,cacheReadUsdPerMillion:0.1});
 assert.equal(priceForModel('openai','gpt-6-no-cache',map),null);
 assert.equal(priceForModel('openai','gpt-6-wrong-provider',map),null);
 assert.equal(priceForModel('google','gemini-2.5-flash',map).cacheReadUsdPerMillion,0.03);
 assert.equal(priceForModel('anthropic','claude-test',map).cacheReadUsdPerMillion,0);
});

test('Update Models stores only complete rates and leaves existing defaults untouched',async()=>{
 const env=makeEnv(),user=seedUser(env,'priceadmin');
 env.DB.sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(user.id);
 env.OPENAI_MODELS_API_KEY='mock-test-key';
 const originalFetch=globalThis.fetch;
 let priceRequests=0;
 const map={sample_spec:{},
  'gpt-6-codex':{litellm_provider:'openai',mode:'chat',input_cost_per_token:0.000002,output_cost_per_token:0.00001,cache_read_input_token_cost:0.0000001},
  'gpt-6-other':{litellm_provider:'openai',mode:'chat',input_cost_per_token:0.000002,output_cost_per_token:0.00001}};
 try{
  globalThis.fetch=async url=>{
   if(String(url)==='https://api.openai.com/v1/models')return Response.json({data:[{id:'gpt-6-codex'},{id:'gpt-6-other'}]});
   if(String(url)===MODEL_PRICE_MAP_URL){priceRequests++;return Response.json(map);}
   throw Error('Unexpected external request '+url);
  };
  let result=await req(env,'/api/admin/ai/models/sync',{method:'POST',cookie:user.cookie,body:{provider:'openai'}});
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{ok:true,count:1,skipped:1,total:2,pricingSource:'LiteLLM (community)'});
  assert.equal(priceRequests,1);
  const db=env.DB.sqlite;
  assert.equal(db.prepare("SELECT COUNT(*) c FROM ai_models WHERE model='gpt-6-other'").get().c,0);
  assert.equal(db.prepare("SELECT model FROM ai_global_default WHERE singleton=1").get().model,'gpt-5.6-terra');
  const catalog=await(await req(env,'/api/admin/ai/models',{cookie:user.cookie})).json();
  const model=catalog.models.find(x=>x.model==='gpt-6-codex');
  assert.equal(model.input_usd_per_million,2);
  assert.equal(model.output_usd_per_million,10);
  assert.equal(model.cache_read_usd_per_million,0.1);
  assert.equal(model.pricing_source,'LiteLLM (community)');
  assert.ok(model.pricing_updated_at>0);
  assert.ok(!JSON.stringify(catalog).includes('mock-test-key'));
  const before=db.prepare("SELECT last_sync_at FROM ai_providers WHERE id='openai'").get().last_sync_at;
  globalThis.fetch=async url=>String(url)===MODEL_PRICE_MAP_URL?new Response('Unavailable',{status:503}):Response.json({data:[{id:'gpt-6-codex'}]});
  result=await req(env,'/api/admin/ai/models/sync',{method:'POST',cookie:user.cookie,body:{provider:'openai'}});
  assert.equal(result.status,502);
  assert.equal((await result.json()).error,'model_pricing_unavailable');
  assert.equal(db.prepare("SELECT last_sync_at FROM ai_providers WHERE id='openai'").get().last_sync_at,before);
  globalThis.fetch=async url=>String(url)===MODEL_PRICE_MAP_URL?Response.json({sample_spec:{}}):Response.json({data:[{id:'gpt-6-other'}]});
  result=await req(env,'/api/admin/ai/models/sync',{method:'POST',cookie:user.cookie,body:{provider:'openai'}});
  assert.equal(result.status,409);
  assert.equal((await result.json()).error,'no_models_with_complete_pricing');
  assert.equal(db.prepare("SELECT last_sync_at FROM ai_providers WHERE id='openai'").get().last_sync_at,before);
 }finally{globalThis.fetch=originalFetch;}
});

test('Credit admin settings, new users and minimum 10 credit admission',async()=>{
 const env=makeEnv(),admin=seedUser(env,'creditadmin'),member=seedUser(env,'creditmember'),db=env.DB.sqlite;
 db.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.id);
 const original=await(await req(env,'/api/admin/ai/credits',{cookie:admin.cookie})).json();
 assert.deepEqual(original,{rate:1,defaultCredit:1000});
 assert.equal((await req(env,'/api/admin/ai/credits',{cookie:member.cookie})).status,403);
 assert.equal((await req(env,'/api/admin/ai/credits',{cookie:member.cookie,method:'PUT',body:{rate:5,defaultCredit:1}})).status,403);
 let res=await req(env,'/api/admin/ai/credits',{cookie:admin.cookie,method:'PUT',body:{rate:1.5,defaultCredit:500}});
 assert.equal(res.status,200);
 const newcomer=seedUser(env,'creditnew');
 assert.equal(db.prepare('SELECT balance_credits b FROM ai_credit_wallets WHERE user_id=?').get(newcomer.id).b,500);
 assert.equal(db.prepare('SELECT balance_credits b FROM ai_credit_wallets WHERE user_id=?').get(member.id).b,1000);
 assert.equal((await req(env,'/api/admin/ai/credits',{cookie:admin.cookie,method:'PUT',body:{rate:0,defaultCredit:200}})).status,400);
 assert.equal((await req(env,'/api/admin/ai/credits',{cookie:admin.cookie,method:'PUT',body:{rate:1,defaultCredit:2.5}})).status,400);
 const balance=await(await req(env,'/api/ai/credits',{cookie:newcomer.cookie})).json();
 assert.deepEqual(balance,{balanceCredits:500,minCreditsToSend:10});
 const pc=seedDevice(env,newcomer);
 db.prepare('UPDATE ai_credit_wallets SET balance_credits=9 WHERE user_id=?').run(newcomer.id);
 res=await req(env,'/api/ai/jobs',{method:'POST',cookie:newcomer.cookie,body:{deviceId:pc.logicalDeviceId,prompt:'Test minimum credit',idempotencyKey:randomUUID()}});
 assert.equal(res.status,409);
 assert.equal((await res.json()).error,'insufficient_credits');
 assert.equal(db.prepare('SELECT COUNT(*) c FROM ai_jobs WHERE owner_user_id=?').get(newcomer.id).c,0);
 db.prepare('UPDATE ai_credit_wallets SET balance_credits=10 WHERE user_id=?').run(newcomer.id);
 res=await req(env,'/api/ai/jobs',{method:'POST',cookie:newcomer.cookie,body:{deviceId:pc.logicalDeviceId,prompt:'Test eligible',idempotencyKey:randomUUID()}});
 assert.equal(res.status,409);
 assert.equal((await res.json()).error,'pc_offline');
});

test('Per-job Credit rounds UP, includes failed/cancelled usage and is idempotent',async()=>{
 const env=makeEnv(),user=seedUser(env,'chargeuser'),pc=seedDevice(env,user),db=env.DB.sqlite,t=Math.floor(Date.now()/1000);
 const create=(status,usage,rate=1.5)=>{
  const id=randomUUID();
  db.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,created_at,usage_json) VALUES(?,?,?,?,?,?,?,?)')
   .run(id,user.id,pc.logicalDeviceId,pc.deviceId,status,'mock',t,usage?JSON.stringify(usage):null);
  db.prepare('INSERT INTO ai_job_credit_rates(job_id,owner_user_id,rate,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,created_at) VALUES(?,?,?,?,?,?,?)')
   .run(id,user.id,rate,2,10,0.2,t);
  return id;
 };
 const balance=()=>db.prepare('SELECT balance_credits b FROM ai_credit_wallets WHERE user_id=?').get(user.id).b;
 const amount=id=>db.prepare('SELECT credits_charged c FROM ai_job_credit_charges WHERE job_id=?').get(id)?.c;
 const start=balance();
 const base={input_tokens:1000,output_tokens:100,cached_input_tokens:400};
 const complete=create('completed',base);
 const compute=(usage)=>calculateCredits(usage,{rate:1.5,input_usd_per_million:2,output_usd_per_million:10,cache_read_usd_per_million:0.2});
 assert.equal(compute(base).credits,4);
 await settleJobCredits(env,complete);await settleJobCredits(env,complete);
 assert.equal(amount(complete),4);
 assert.equal(balance(),start-4);
 const neverRan=create('failed',null);
 assert.equal(await settleJobCredits(env,neverRan),null);
 assert.equal(amount(neverRan),undefined);
 const cancelledBeforeRun=create('cancelled',null);
 assert.equal(await settleJobCredits(env,cancelledBeforeRun),null);
 const failed=create('failed',{input_tokens:2,output_tokens:0,cached_input_tokens:0});
 await settleJobCredits(env,failed);
 assert.equal(amount(failed),1);
 const cancelled=create('cancelled',{input_tokens:500,output_tokens:10,cached_input_tokens:100});
 await settleJobCredits(env,cancelled);
 const charged=()=>db.prepare('SELECT SUM(credits_charged) n FROM ai_job_credit_charges').get().n;
 const total=charged();
 assert.equal(balance(),start-total);
 const late={input_tokens:2000,output_tokens:500,cached_input_tokens:400};
 db.prepare('UPDATE ai_jobs SET usage_json=? WHERE id=?').run(JSON.stringify(late),complete);
 await settleJobCredits(env,complete);await settleJobCredits(env,complete);
 assert.equal(amount(complete),compute(late).credits);
 assert.equal(balance(),start-charged());
 const corrected={...late,cached_input_tokens:1900};
 db.prepare('UPDATE ai_jobs SET usage_json=? WHERE id=?').run(JSON.stringify(corrected),complete);
 await settleJobCredits(env,complete);
 assert.equal(amount(complete),compute(corrected).credits);
 assert.equal(balance(),start-charged());
});

test('Admin Pi runtime toggle is role protected and model-provider mapping remains unchanged',async()=>{
 const env=makeEnv(),member=seedUser(env,'pi-member'),admin=seedUser(env,'pi-admin');
 env.DB.sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.id);
 const get=(cookie)=>req(env,'/api/admin/ai/runtime',{cookie});
 const put=(cookie,piEnabled)=>req(env,'/api/admin/ai/runtime',{method:'PUT',cookie,body:{piEnabled}});
 assert.equal((await get(member.cookie)).status,403);
 assert.equal((await put(member.cookie,true)).status,403);
 const before=await(await get(admin.cookie)).json();
 assert.equal(before.piEnabled,false,'fresh installations default OFF');
 const enabled=await put(admin.cookie,true);
 assert.equal(enabled.status,200);
 assert.equal((await enabled.json()).piEnabled,true);
 assert.deepEqual(await resolveJobModel(env,member.id),{aiProvider:'openai',model:'gpt-5.6-terra',aiRuntime:'pi'});
 assert.equal((await put(admin.cookie,false)).status,200);
 assert.equal((await resolveJobModel(env,member.id)).aiRuntime,'codex');
 assert.equal((await req(env,'/api/admin/ai/runtime',{method:'PUT',cookie:admin.cookie,body:{piEnabled:'true'}})).status,400);
});
