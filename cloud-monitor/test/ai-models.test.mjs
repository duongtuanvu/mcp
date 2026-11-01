import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {makeEnv,seedUser,req} from './live-fixture.mjs';
import {resolveJobModel,codexCompatibleModel} from '../src/ai-models-api.mjs';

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
 assert.equal((await resolveJobModel(env,member.id)).error,'provider_runtime_unavailable');
 assert.equal((await update(admin.cookie,'/api/admin/ai/models/sync',{provider:'anthropic'})).status,502);
});
