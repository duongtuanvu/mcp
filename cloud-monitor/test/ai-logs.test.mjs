import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import worker from '../src/worker.mjs';
import { agentProofMessage } from '../src/ai-agent-protocol.mjs';
import { sha } from '../src/monitor-security.mjs';

const origin = 'https://monitor.linhsumi.io.vn';
const devKey = 'a-local-dev-secret-of-more-than-thirty-two-characters';
const pass = 'Initial-password-strong-2026!';

class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const f of ['schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql', 'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql', 'migration-oneclick.sql', 'migration-ai-jobs.sql', 'migration-ai-model-management.sql', 'migration-ai-model-pricing.sql', 'migration-ai-runtime.sql', 'migration-ai-credits.sql', 'migration-ai-byok.sql', 'migration-workflows.sql', 'migration-chat-history.sql']) {
      this.sqlite.exec(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
    }
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
    this.sqlite.exec("INSERT OR IGNORE INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES('openai','gpt-5.6-terra',2,10,0.2,'test-fixture',unixepoch())");
  }
  prepare(query) {
    const st = this.sqlite.prepare(query);
    return {
      bind: (...args) => ({
        first: async () => st.get(...args) ?? null,
        all: async () => ({ results: st.all(...args) }),
        run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
      }),
    };
  }
  async batch(stmts) {
    this.sqlite.exec('BEGIN');
    try {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      this.sqlite.exec('COMMIT');
      return out;
    } catch (e) {
      this.sqlite.exec('ROLLBACK');
      throw e;
    }
  }
}

function req(env, method, url, data, cookie, extra = {}) {
  return worker.fetch(new Request(origin + url, {
    method,
    headers: {
      ...(method === 'POST' ? { origin, 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...extra,
    },
    body: data ? JSON.stringify(data) : undefined,
  }), env);
}

function keypair() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { privateKey, publicKey: publicKey.export({ format: 'jwk' }) };
}

function signAgent(privateKey, operation, provisionDeviceId, jobId = '') {
  const requestId = randomUUID();
  const eventTime = Math.floor(Date.now() / 1000);
  const message = agentProofMessage(operation, provisionDeviceId, requestId, eventTime, jobId);
  const signature = sign('sha256', Buffer.from(message), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { provisionDeviceId, requestId, eventTime, signature, jobId: jobId || undefined };
}

async function setupUser(env, username) {
  const boot = await req(env, 'POST', '/api/bootstrap', { username, password: pass }, null, { 'x-monitor-bootstrap-key': devKey });
  assert.ok(boot.status === 201 || boot.status === 409, `bootstrap ${boot.status}`);
  const login = await req(env, 'POST', '/api/login', { username, password: pass });
  assert.equal(login.status, 200);
  const initialCookie=login.headers.get('set-cookie').split(';')[0];
  const nextPassword='Changed-strong-password-2026!';
  const changed=await req(env,'POST','/api/password',{oldPassword:pass,newPassword:nextPassword},initialCookie);
  assert.equal(changed.status,200,'mandatory first-login password change');
  const relogin=await req(env,'POST','/api/login',{username,password:nextPassword});
  assert.equal(relogin.status,200);
  return relogin.headers.get('set-cookie').split(';')[0];
}

test('AI logs are owner-scoped, paginated, and keep usage after failure', async () => {
  const DB = new LocalD1();
  const env = { DB, PROVISION_DB: DB, LINSUMI_TEST_LEGACY_DELIVERY: '1', MONITOR_BOOTSTRAP_KEY: devKey };
  const cookie = await setupUser(env, 'loguser1');
  const other = await setupUser(env, 'loguser2');
  const provisionDeviceId = randomUUID();
  const kp = keypair();
  const regHash = await sha(JSON.stringify([kp.publicKey.x, kp.publicKey.y]));
  const fp = await sha(kp.publicKey.x + '.' + kp.publicKey.y);
  env.PROVISION_DB.sqlite.prepare("INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,'ready')")
    .run(provisionDeviceId, JSON.stringify(kp.publicKey), regHash);
  const owner = await DB.prepare('SELECT id FROM users WHERE username=?').bind('loguser1').first();
  const deviceId = randomUUID();
  const t = Math.floor(Date.now() / 1000);
  await DB.prepare(
    'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ).bind(deviceId, owner.id, 'PC Nhật ký', provisionDeviceId, JSON.stringify(kp.publicKey), fp, t, t).run();

  assert.equal((await req(env, 'GET', '/api/ai/logs')).status, 401);
  assert.equal((await req(env, 'GET', '/api/ai/logs?limit=0', null, cookie)).status, 400);
  assert.equal((await req(env, 'GET', '/api/ai/logs?cursor=not-a-cursor', null, cookie)).status, 400);

  const session = await req(env, 'POST', '/api/ai/agent/session', signAgent(kp.privateKey, 'session', provisionDeviceId));
  assert.equal(session.status, 201);
  const { sessionToken } = await session.json();

  const failed = await req(env, 'POST', '/api/ai/jobs', { deviceId, prompt: 'Prompt lỗi sau usage' }, cookie);
  assert.equal(failed.status, 201);
  const failedId = (await failed.json()).jobId;
  const claim = await req(env, 'POST', '/api/ai/agent/claim', { ...signAgent(kp.privateKey, 'claim', provisionDeviceId), sessionToken, modelPolicyV1:true, remoteToolsPolicyV1:true });
  assert.equal(claim.status, 200);
  const claimed = await claim.json();
  const fail = await req(env, 'POST', `/api/ai/agent/jobs/${failedId}/fail`, {
    ...signAgent(kp.privateKey, 'fail', provisionDeviceId, failedId),
    sessionToken,
    leaseGeneration: claimed.job.leaseGeneration,
    errorCode: 'runner_failed',
    usage: { input_tokens: 11, output_tokens: 4, ignored: 99 },
  });
  assert.equal(fail.status, 200);
  assert.equal(
    DB.sqlite.prepare('SELECT usage_json FROM ai_jobs WHERE id=?').get(failedId).usage_json,
    JSON.stringify({ input_tokens: 11, output_tokens: 4 }),
  );

  const done = await req(env, 'POST', '/api/ai/jobs', { deviceId, prompt: 'Prompt hoàn thành' }, cookie);
  assert.equal(done.status, 201);
  const doneId = (await done.json()).jobId;
  const claimDone = await req(env, 'POST', '/api/ai/agent/claim', { ...signAgent(kp.privateKey, 'claim', provisionDeviceId), sessionToken, modelPolicyV1:true, remoteToolsPolicyV1:true });
  const doneLease = (await claimDone.json()).job.leaseGeneration;
  const complete = await req(env, 'POST', `/api/ai/agent/jobs/${doneId}/complete`, {
    ...signAgent(kp.privateKey, 'complete', provisionDeviceId, doneId),
    sessionToken,
    leaseGeneration: doneLease,
    resultPreview: 'xong',
    resultText: 'xong',
    usage: { input_tokens: 2, output_tokens: 1, cached_input_tokens: 0 },
  });
  assert.equal(complete.status, 200);

  const quietId = randomUUID();
  DB.sqlite.prepare(
    'INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,created_at) VALUES(?,?,?,?,?,?,?)',
  ).run(quietId, owner.id, deviceId, provisionDeviceId, 'failed', 'Prompt không có usage', 10);

  // Jobs can be created in the same second. Ordering is by timestamp AND
  // UUID, so make the newest job unambiguous rather than relying on UUID order.
  const newest = DB.sqlite.prepare('SELECT MAX(created_at) AS value FROM ai_jobs').get().value;
  DB.sqlite.prepare('UPDATE ai_jobs SET created_at=? WHERE id=?').run(newest + 1, doneId);

  const page = await req(env, 'GET', '/api/ai/logs?limit=2', null, cookie);
  assert.equal(page.status, 200);
  const first = await page.json();
  assert.equal(first.logs.length, 2);
  assert.equal(first.logs[0].prompt, 'Prompt hoàn thành');
  assert.equal(first.logs[0].deviceName, 'PC Nhật ký');
  assert.deepEqual(first.logs[0].usage, { input_tokens: 2, output_tokens: 1, cached_input_tokens: 0 });
  const settledDone = DB.sqlite.prepare('SELECT credits_charged FROM ai_job_credit_charges WHERE job_id=?').get(doneId);
  assert.ok(settledDone, 'completed job should have an actual charge');
  assert.equal(first.logs[0].creditsCharged, settledDone.credits_charged);
  assert.equal(first.logs[1].prompt, 'Prompt lỗi sau usage');
  assert.deepEqual(first.logs[1].usage, { input_tokens: 11, output_tokens: 4 });
  const settledFail = DB.sqlite.prepare('SELECT credits_charged FROM ai_job_credit_charges WHERE job_id=?').get(failedId);
  assert.ok(settledFail, 'failed job with reported usage should have a charge');
  assert.equal(first.logs[1].creditsCharged, settledFail.credits_charged);
  assert.equal(Object.hasOwn(first.logs[1].usage, 'cached_input_tokens'), false);
  assert.ok(first.nextCursor);

  const rest = await req(env, 'GET', '/api/ai/logs?limit=2&cursor=' + encodeURIComponent(first.nextCursor), null, cookie);
  const second = await rest.json();
  assert.deepEqual(second.logs.map((row) => row.id), [quietId]);
  assert.equal(second.logs[0].usage, null);
  assert.equal(second.logs[0].creditsCharged, null, 'no charge row must be blank, not zero');
  assert.equal(second.nextCursor, null);

  const hidden = await req(env, 'GET', '/api/ai/logs', null, other);
  assert.deepEqual((await hidden.json()).logs, []);
});

test('Member sees only own prompt; admin audits all chat results and SDK settings',async()=>{
 const DB=new LocalD1(),env={DB,PROVISION_DB:DB,MONITOR_BOOTSTRAP_KEY:devKey};
 const member=await setupUser(env,'memberlog'),admin=await setupUser(env,'adminlogs');
 DB.sqlite.prepare("UPDATE users SET role='admin' WHERE username='adminlogs'").run();
 const m=DB.sqlite.prepare("SELECT id FROM users WHERE username='memberlog'").get().id;
 const a=DB.sqlite.prepare("SELECT id FROM users WHERE username='adminlogs'").get().id;
 const jobId=randomUUID(),adminJob=randomUUID(),t=Math.floor(Date.now()/1000);
 const device1=randomUUID(),device2=randomUUID(),provision1=randomUUID(),provision2=randomUUID();
 const addDevice=DB.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,created_at,updated_at) VALUES(?,?,?,?,?,?)');
 addDevice.run(device1,m,'Member PC',provision1,t,t);
 addDevice.run(device2,a,'Admin PC',provision2,t,t);
 const insert=DB.sqlite.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,created_at,ai_provider,ai_model) VALUES(?,?,?,?,?,?,?,?,?)');
 insert.run(jobId,m,device1,provision1,'completed','Read private file',t,'openai','gpt-5.6-terra');
 insert.run(adminJob,a,device2,provision2,'failed','Separate admin task',t-1,'openai','gpt-5.6-terra');
 DB.sqlite.prepare('INSERT INTO ai_chat_results(job_id,result_text) VALUES(?,?)').run(jobId,'Full AI response');
 DB.sqlite.prepare("INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at) VALUES(?,1,'sdk.input',?,?)")
  .run(jobId,JSON.stringify({model:'gpt-5.6-terra',threadOptions:{sandboxMode:'read-only'}}),t);
 const pieces=['Safety instruction\\n','User task: Read private file'];
 for(let i=0;i<pieces.length;i++)DB.sqlite.prepare("INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at) VALUES(?,?,'sdk.prompt.part',?,?)")
  .run(jobId,i+2,JSON.stringify({index:i,total:pieces.length,text:pieces[i]}),t);
 const own=await(await req(env,'GET','/api/ai/logs?page=1&limit=10',null,member)).json();
 DB.sqlite.prepare('INSERT INTO ai_job_credit_charges(job_id,owner_user_id,input_tokens,output_tokens,cache_tokens,cost_usd,credits_charged,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(jobId,m,0,0,0,0,0,t);
 const withZero=await(await req(env,'GET','/api/ai/logs?page=1&limit=10',null,member)).json();
 assert.equal(withZero.logs[0].creditsCharged,0,'actual zero-credit charge is preserved');
 assert.equal(own.total,1);assert.equal(own.logs[0].id,jobId);assert.equal(own.logs[0].username,undefined);
 const d=await(await req(env,'GET','/api/ai/logs/'+jobId,null,member)).json();
 assert.deepEqual(d,{jobId,prompt:'Read private file'});
 assert.equal((await req(env,'GET','/api/ai/logs/'+adminJob,null,member)).status,404);
 const all=await(await req(env,'GET','/api/ai/logs?page=1&limit=10',null,admin)).json();
 assert.equal(all.total,2);assert.equal(all.isAdmin,true);
 assert.ok(all.logs.some(x=>x.username==='memberlog'));
 const filtered=await(await req(env,'GET','/api/ai/logs?page=1&limit=10&search='+encodeURIComponent('Full AI response'),null,admin)).json();
 assert.equal(filtered.total,1);assert.equal(filtered.logs[0].id,jobId);
 const hidden=await(await req(env,'GET','/api/ai/logs?page=1&limit=10&search='+encodeURIComponent('Full AI response'),null,member)).json();
 assert.equal(hidden.total,0);
 const detail=await(await req(env,'GET','/api/ai/logs/'+jobId,null,admin)).json();
 assert.equal(detail.username,'memberlog');assert.equal(detail.response,'Full AI response');
 assert.equal(detail.executionPrompt,pieces.join(''));assert.equal(detail.sdkInput.threadOptions.sandboxMode,'read-only');
 assert.equal((await req(env,'GET','/api/ai/logs?page=1&search='+('x'.repeat(121)),null,admin)).status,400);
 const evt=await(await req(env,'GET','/api/ai/jobs/'+jobId+'/events',null,member)).json();
 assert.equal(evt.events.filter(e=>['sdk.prompt.part','sdk.input'].includes(e.type)).length,0);
 DB.sqlite.prepare("INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at) VALUES(?,4,'sdk.input',?,?)")
  .run(jobId,JSON.stringify({model:'gpt-5.6-terra',threadOptions:{sandboxMode:'workspace-write'}}),t);
 DB.sqlite.prepare("INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at) VALUES(?,5,'sdk.prompt.part',?,?)")
  .run(jobId,JSON.stringify({index:0,total:1,text:'Latest resumed execution prompt'}),t);
 const resumed=await(await req(env,'GET','/api/ai/logs/'+jobId,null,admin)).json();
 assert.equal(resumed.executionPrompt,'Latest resumed execution prompt');
 assert.equal(resumed.sdkInput.threadOptions.sandboxMode,'workspace-write');
});
