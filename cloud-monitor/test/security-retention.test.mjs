import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {makeEnv,seedUser,seedDevice} from './live-fixture.mjs';
import {JOB_CONTENT_TTL_SECONDS,EXPIRED_JOB_CONTENT,EXPIRED_CONVERSATION_TITLE,pruneExpiredAiJobContent,pruneExpiredAiJobBacklog} from '../src/ai-job-retention.mjs';

const time = Math.floor(Date.now()/1000);
function setup(){
 const env=makeEnv(), db=env.DB.sqlite;
 db.exec(fs.readFileSync(new URL('../migration-chat-history.sql',import.meta.url),'utf8'));
 const user=seedUser(env,'retentiontest'),pc=seedDevice(env,user);
 const id=randomUUID(),old=time-JOB_CONTENT_TTL_SECONDS-50,recent=time-50;
 db.prepare('INSERT INTO ai_conversations(id,owner_user_id,device_id,title,thread_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
   .run(id,user.id,pc.logicalDeviceId,'custom-title','conversation-thread',old,old);
 const add=(status,finishedAt,prompt)=>{
  const jobId=randomUUID();
  db.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,thread_id,result_preview,usage_json,workflow_snapshot,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(jobId,user.id,pc.logicalDeviceId,pc.deviceId,status,prompt,'sdk-thread','SENSITIVE RESULT','{"inputTokens":100}', '{"instructions":"SECRET WORKFLOW"}',old,finishedAt);
  db.prepare('INSERT INTO ai_conversation_jobs(job_id,conversation_id,continuation_thread_id,created_at) VALUES(?,?,?,?)')
    .run(jobId,id,'sdk-thread',old);
  db.prepare('INSERT INTO ai_chat_results(job_id,result_text) VALUES(?,?)').run(jobId,'FULL SENSITIVE RESULT');
  db.prepare('INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at) VALUES(?,?,?,?,?)')
    .run(jobId,1,'sdk.prompt.part','{"text":"PRIVATE SDK PROMPT"}',old);
  return jobId;
 };
 return {env,db,user,id,old,recent,add};
}
test('30 day job content TTL scrubs only terminal jobs, and retains billing/usage/ownership',async()=>{
 const {env,db,old,recent,add}=setup();
 const expired=add('completed',old,'PRIVATE PROMPT');
 const fresh=add('completed',recent,'RECENT PROMPT');
 const active=add('running',old,'ACTIVE PROMPT');
 db.prepare("INSERT INTO ai_job_credit_rates(job_id,owner_user_id,rate,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,created_at) VALUES(?,?,?,?,?,?,?)")
   .run(expired,db.prepare('SELECT owner_user_id FROM ai_jobs WHERE id=?').get(expired).owner_user_id,1,2,3,1,old);
 db.prepare("INSERT INTO ai_job_credit_charges(job_id,owner_user_id,input_tokens,output_tokens,cache_tokens,cost_usd,credits_charged,updated_at) VALUES(?,?,?,?,?,?,?,?)")
   .run(expired,db.prepare('SELECT owner_user_id FROM ai_jobs WHERE id=?').get(expired).owner_user_id,100,20,10,0.001,1,old);
 assert.equal(await pruneExpiredAiJobContent(env,time),1);
 const job=db.prepare('SELECT * FROM ai_jobs WHERE id=?').get(expired);
 assert.equal(job.prompt,EXPIRED_JOB_CONTENT);
 assert.equal(job.result_preview,null);
 assert.equal(job.thread_id,null);
 assert.equal(job.workflow_snapshot,null);
 assert.equal(job.status,'completed');
 assert.equal(job.usage_json,'{"inputTokens":100}');
 assert.equal(db.prepare('SELECT COUNT(*) c FROM ai_chat_results WHERE job_id=?').get(expired).c,0);
 assert.equal(db.prepare('SELECT COUNT(*) c FROM ai_job_events WHERE job_id=?').get(expired).c,0);
 assert.equal(db.prepare('SELECT continuation_thread_id FROM ai_conversation_jobs WHERE job_id=?').get(expired).continuation_thread_id,null);
 assert.equal(db.prepare('SELECT credits_charged FROM ai_job_credit_charges WHERE job_id=?').get(expired).credits_charged,1);
 assert.equal(db.prepare('SELECT rate FROM ai_job_credit_rates WHERE job_id=?').get(expired).rate,1);
 for(const id of [fresh,active]){
  assert.ok(db.prepare('SELECT prompt FROM ai_jobs WHERE id=?').get(id).prompt.endsWith('PROMPT'));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM ai_job_events WHERE job_id=?').get(id).c,1);
 }
 assert.equal(await pruneExpiredAiJobContent(env,time),0,'second run is idempotent');
});
test('cleans generated conversation titles and thread ids when all linked jobs expire',async()=>{
 const {env,db,old,add}=setup();
 const expired=add('failed',old,'SENSITIVE ORIGINAL TITLE');
 const conversationId=db.prepare('SELECT conversation_id FROM ai_conversation_jobs WHERE job_id=?').get(expired).conversation_id;
 db.prepare('UPDATE ai_conversations SET title=? WHERE id=?').run('SENSITIVE ORIGINAL TITLE',conversationId);
 assert.equal(await pruneExpiredAiJobContent(env,time),1);
 const row=db.prepare('SELECT title,thread_id FROM ai_conversations WHERE id=?').get(conversationId);
 assert.equal(row.title,EXPIRED_CONVERSATION_TITLE);
 assert.equal(row.thread_id,null);
});
test('bounded batch cleans old terminal jobs without touching active jobs',async()=>{
 const {env,db,old,add}=setup();
 for(let i=0;i<3;i++)add(i===0?'needs_review':'cancelled',old,'SENSITIVE '+i);
 const active=add('claimed',old,'CLAIMED SENSITIVE');
 assert.equal(await pruneExpiredAiJobContent(env,time,2),2);
 assert.equal(await pruneExpiredAiJobContent(env,time,2),1);
 assert.equal(await pruneExpiredAiJobContent(env,time,2),0);
 assert.equal(db.prepare('SELECT COUNT(*) c FROM ai_jobs WHERE prompt=?').get(EXPIRED_JOB_CONTENT).c,3);
 assert.equal(db.prepare('SELECT prompt FROM ai_jobs WHERE id=?').get(active).prompt,'CLAIMED SENSITIVE');
});

test('hourly retention handles bounded 5x100 backlog while preserving active jobs',async()=>{
 const {env,db,old,add}=setup();
 for(let i=0;i<215;i++)add(i%2===0?'completed':'failed',old,'SECRET-'+i);
 const active=add('running',old,'ACTIVE-DO-NOT-SCRUB');
 assert.equal(await pruneExpiredAiJobBacklog(env,time,{batchSize:100,maxBatches:5}),215);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_jobs WHERE prompt=?').get(EXPIRED_JOB_CONTENT).n,215);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_chat_results').get().n,1);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_job_events').get().n,1);
 assert.equal(db.prepare('SELECT prompt FROM ai_jobs WHERE id=?').get(active).prompt,'ACTIVE-DO-NOT-SCRUB');
 assert.equal(await pruneExpiredAiJobBacklog(env,time),0);
});
