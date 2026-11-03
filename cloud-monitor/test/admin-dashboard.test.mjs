import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {makeEnv,seedUser,seedDevice,req} from './live-fixture.mjs';
import {dashboardWindow} from '../src/admin-dashboard-api.mjs';

const now=()=>Math.floor(Date.now()/1000);
function fixture(){
 const env=makeEnv(),db=env.DB.sqlite;
 db.exec(fs.readFileSync(new URL('../migration-chat-history.sql',import.meta.url),'utf8'));
 const admin=seedUser(env,'dashadmin');
 const member=seedUser(env,'dashmember');
 db.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.id);
 const pc=seedDevice(env,member),t=now();
 db.prepare('INSERT INTO ai_agent_presence(device_id,last_seen_at) VALUES(?,?)').run(pc.logicalDeviceId,t-5);
 db.prepare('UPDATE ai_credit_wallets SET balance_credits=9 WHERE user_id=?').run(member.id);
 const job=(status,created=t-60,model='gpt-5.6-terra')=>{
  const id=randomUUID();
  db.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,ai_provider,ai_model,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id,member.id,pc.logicalDeviceId,pc.deviceId,status,'HIGHLY PRIVATE PROMPT', 'openai',model,created,created+5);
  return id;
 };
 const completed=job('completed',t-120),failed=job('failed',t-90),old=job('completed',t-60*86400);
 const charge=(id,costUsd,credits)=>{
  db.prepare('INSERT INTO ai_job_credit_charges(job_id,owner_user_id,input_tokens,output_tokens,cache_tokens,cost_usd,credits_charged,updated_at) VALUES(?,?,?,?,?,?,?,?)')
   .run(id,member.id,250,20,80,costUsd,credits,t);
 };
 charge(completed,0.021,24);charge(failed,0.008,9);charge(old,0.5,560);
 return {env,db,admin,member,pc,completed,failed,old};
}

test('dashboard requires an authenticated D1 admin role and validates filters',async()=>{
 const {env,admin,member}=fixture();
 assert.equal((await req(env,'/api/admin/dashboard')).status,401);
 assert.equal((await req(env,'/api/admin/dashboard',{cookie:member.cookie})).status,403);
 assert.equal((await req(env,'/api/admin/dashboard?period=year',{cookie:admin.cookie})).status,400);
 assert.equal((await req(env,'/api/admin/dashboard',{cookie:admin.cookie,method:'POST',body:{}})).status,405);
 const response=await req(env,'/api/admin/dashboard?period=7d',{cookie:admin.cookie});
 assert.equal(response.status,200,await response.clone().text());
 const body=await response.json();
 assert.equal(body.period,'7d');
 assert.equal(body.users.total,2);
 assert.equal(body.users.active,1);
 assert.equal(body.pcs.total,1);
 assert.equal(body.pcs.online,1);
 assert.equal(body.jobs.total,2);
 assert.equal(body.jobs.completed,1);
 assert.equal(body.jobs.failed,1);
 assert.equal(body.jobs.successRate,50);
 assert.equal(body.cost.credits,33);
 assert.equal(body.cost.usd,0.029);
 assert.equal(body.cost.inputTokens,500);
 assert.equal(body.cost.cacheTokens,160);
 assert.equal(body.alerts.lowCreditUsers,1);
 assert.equal(body.alerts.failedJobs,1);
 assert.equal(body.recentJobs.length,2);
 assert.equal(body.models[0].model,'gpt-5.6-terra');
 assert.equal(body.timeline.length,7);
 assert.ok(body.timeline.some(x=>x.jobs===2));
 assert.ok(!JSON.stringify(body).includes('HIGHLY PRIVATE PROMPT'),
  'dashboard must not expose prompt or job payload content');
});

test('dashboard offline status uses signed Agent presence with stale cutoff',async()=>{
 const {env,db,admin,pc}=fixture();
 db.prepare('UPDATE ai_agent_presence SET last_seen_at=? WHERE device_id=?').run(now()-90,pc.logicalDeviceId);
 const response=await req(env,'/api/admin/dashboard?period=today',{cookie:admin.cookie});
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.pcs.online,0);
 assert.equal(data.alerts.offlinePcs,1);
 assert.equal(data.pcs.items[0].online,false);
 assert.ok(data.timeline.length>0&&data.timeline.length<=24);
});

test('dashboard clock windows use Vietnam timezone across midnight',()=>{
 const t=Math.floor(Date.parse('2026-11-03T00:15:00+07:00')/1000);
 const today=dashboardWindow('today',t),week=dashboardWindow('7d',t);
 assert.equal(new Date(today.start*1000).toISOString(),'2026-11-02T17:00:00.000Z');
 assert.equal(week.start,today.start-6*86400);
 assert.equal(dashboardWindow('bad',t),null);
});


test('dashboard uses authoritative Agent WebSocket status on small fleets',async()=>{
 const {env,db,admin,pc}=fixture();
 db.prepare('UPDATE ai_agent_presence SET last_seen_at=? WHERE device_id=?').run(now()-500,pc.logicalDeviceId);
 let online=true;
 env.AI_CONNECTION_HUB={
  idFromName:id=>id,
  get:()=>({fetch:async()=>new Response(JSON.stringify({online}),{status:200})})
 };
 const first=await req(env,'/api/admin/dashboard',{cookie:admin.cookie});
 assert.equal(first.status,200);
 let d=await first.json();
 assert.equal(d.pcs.statusSource,'websocket');
 assert.equal(d.pcs.online,1,'WS remains online even when D1 signed presence is stale');
 assert.equal(d.pcs.items[0].online,true);
 online=false;
 d=await (await req(env,'/api/admin/dashboard',{cookie:admin.cookie})).json();
 assert.equal(d.pcs.online,0,'an offline WS cannot be masked by earlier presence');
 assert.equal(d.alerts.offlinePcs,1);
});
