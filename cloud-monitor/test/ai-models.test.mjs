import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {makeEnv,seedUser,req} from './live-fixture.mjs';
import {resolveJobModel,codexCompatibleModel} from '../src/ai-models-api.mjs';
import {priceForModel,MODEL_PRICE_MAP_URL} from '../src/ai-model-pricing.mjs';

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
 assert.deepEqual(result,{aiProvider:'openai',model:'gpt-5.6-terra'});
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
 assert.deepEqual(await resolveJobModel(env,member.id),{aiProvider:'anthropic',model:'claude-test'});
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
