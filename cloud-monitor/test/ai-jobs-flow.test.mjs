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
    for (const f of ['schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql', 'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql', 'migration-oneclick.sql', 'migration-ai-jobs.sql','migration-ai-model-management.sql', 'migration-ai-model-pricing.sql', 'migration-ai-runtime.sql', 'migration-ai-credits.sql', 'migration-ai-byok.sql', 'migration-workflows.sql', 'migration-chat-history.sql']) {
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

async function setupUser(env, username) {
  const boot = await req(env, 'POST', '/api/bootstrap', { username, password: pass }, null, { 'x-monitor-bootstrap-key': devKey });
  assert.ok(boot.status === 201 || boot.status === 409, `bootstrap ${boot.status}`);
  const login = await req(env, 'POST', '/api/login', { username, password: pass });
  assert.equal(login.status, 200, `login ${username}`);
  const raw = login.headers.get('set-cookie');
  assert.ok(raw, 'missing session cookie');
  const initialCookie=raw.split(';')[0];
  const nextPassword='Changed-strong-password-2026!';
  const changed=await req(env,'POST','/api/password',
    {oldPassword:pass,newPassword:nextPassword},initialCookie);
  assert.equal(changed.status,200,'mandatory first-login password change');
  const relogin=await req(env,'POST','/api/login',{username,password:nextPassword});
  assert.equal(relogin.status,200,'relogin after password change');
  return relogin.headers.get('set-cookie').split(';')[0];
}

function signAgent(privateKey, operation, provisionDeviceId, jobId = '') {
  const requestId = randomUUID();
  const eventTime = Math.floor(Date.now() / 1000);
  const message = agentProofMessage(operation, provisionDeviceId, requestId, eventTime, jobId);
  const signature = sign('sha256', Buffer.from(message), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { provisionDeviceId, requestId, eventTime, signature, jobId: jobId || undefined };
}

test('AI jobs: create, claim, events, cross-user deny', async () => {
  const DB = new LocalD1();
  const env = { DB, PROVISION_DB: DB, LINSUMI_TEST_LEGACY_DELIVERY: '1', MONITOR_BOOTSTRAP_KEY: devKey };
  const cookie = await setupUser(env, 'aiuser01');
  const provisionDeviceId = randomUUID();
  const kp = keypair();
  const regHash = await sha(JSON.stringify([kp.publicKey.x, kp.publicKey.y]));
  const fp = await sha(kp.publicKey.x + '.' + kp.publicKey.y);
  env.PROVISION_DB.sqlite.prepare("INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,'ready')")
    .run(provisionDeviceId, JSON.stringify(kp.publicKey), regHash);
  const deviceId = randomUUID();
  const t = Math.floor(Date.now() / 1000);
  await DB.prepare(
    'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ).bind(deviceId, (await DB.prepare("SELECT id FROM users WHERE username='aiuser01'").bind().first()).id, 'Test PC', provisionDeviceId, JSON.stringify(kp.publicKey), fp, t, t).run();

  const offline=await req(env,'POST','/api/ai/jobs',{deviceId,prompt:'offline must fail'},cookie);
  assert.equal(offline.status,409,'cannot queue when Agent is offline: '+JSON.stringify(await offline.clone().json()));
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM ai_jobs').get().n,0);
  const sessionBody = signAgent(kp.privateKey, 'session', provisionDeviceId);
  const session = await req(env, 'POST', '/api/ai/agent/session', sessionBody);
  assert.equal(session.status, 201);
  const { sessionToken } = await session.json();

  const created = await req(env, 'POST', '/api/ai/jobs', { deviceId, prompt: 'List files', desktopBrowserEnabled:true, idempotencyKey: 'k1' }, cookie);
  assert.equal(created.status, 201);
  const {jobId,conversationId}=await created.json();
  assert.ok(conversationId);
  assert.equal(DB.sqlite.prepare('SELECT tool_profile FROM ai_jobs WHERE id=?').get(jobId).tool_profile,
    'remote_enabled_v1','PC ON must persist as remote enabled');
  const history=await req(env,'GET','/api/ai/conversations',null,cookie);
  assert.equal(history.status,200);
  assert.equal((await history.json()).conversations.length,1);

  const claimBody = { ...signAgent(kp.privateKey, 'claim', provisionDeviceId), sessionToken, modelPolicyV1:true, remoteToolsPolicyV1:true };
  const claim = await req(env, 'POST', '/api/ai/agent/claim', claimBody);
  assert.equal(claim.status, 200);
  const claimed = await claim.json();
  assert.equal(claimed.job.jobId, jobId);
  assert.equal(claimed.job.remoteToolsEnabled,true,'signed PC Agent claim receives ON');

  const evBody = {
    ...signAgent(kp.privateKey, 'events', provisionDeviceId, jobId),
    sessionToken,
    leaseGeneration: claimed.job.leaseGeneration,
    events: [{ seq: 1, type: 'tool.completed', payload: { tool: 'folder_list' } }],
    status: 'running',
  };
  const ev = await req(env, 'POST', `/api/ai/agent/jobs/${jobId}/events`, evBody);
  assert.equal(ev.status, 200);

  const cancel=await req(env,'POST',`/api/ai/jobs/${jobId}/cancel`,{},cookie);
  assert.equal(cancel.status,200);
  assert.equal((await cancel.json()).cancelRequested,true);
  assert.equal(DB.sqlite.prepare('SELECT status FROM ai_jobs WHERE id=?').get(jobId).status,'running',
    'must not claim cancelled before the PC confirms its abort');
  const pendingTurn=await req(env,'POST','/api/ai/jobs',
    {deviceId,conversationId,prompt:'before cancel acknowledgment',idempotencyKey:randomUUID()},cookie);
  assert.equal(pendingTurn.status,409,'active job remains blocked while cancelling');
  assert.equal((await pendingTurn.json()).error,'conversation_busy_or_needs_review');
  const heartbeat=await req(env,'POST',`/api/ai/agent/jobs/${jobId}/heartbeat`,{
    ...signAgent(kp.privateKey,'heartbeat',provisionDeviceId,jobId),sessionToken,
    leaseGeneration:claimed.job.leaseGeneration,
  });
  assert.equal((await heartbeat.json()).cancelRequested,true);
  const failed=await req(env,'POST',`/api/ai/agent/jobs/${jobId}/fail`,{
    ...signAgent(kp.privateKey,'fail',provisionDeviceId,jobId),sessionToken,
    leaseGeneration:claimed.job.leaseGeneration,errorCode:'cancelled',
  });
  assert.equal((await failed.json()).status,'cancelled');
  const retry=await req(env,'POST',`/api/ai/jobs/${jobId}/cancel`,{},cookie);
  assert.equal((await retry.json()).status,'cancelled');
  const afterCancel=await req(env,'POST','/api/ai/jobs',
    {deviceId,conversationId,prompt:'next turn',idempotencyKey:randomUUID()},cookie);
  assert.equal(afterCancel.status,201,'cancelled conversation can accept another turn');
  const nextTurn=await afterCancel.json();
  assert.equal(nextTurn.conversationId,conversationId);
  assert.equal(DB.sqlite.prepare('SELECT continuation_thread_id FROM ai_conversation_jobs WHERE job_id=?').get(nextTurn.jobId).continuation_thread_id,null);
  const closeNextTurn=await req(env,'POST',`/api/ai/jobs/${nextTurn.jobId}/cancel`,{},cookie);
  assert.equal((await closeNextTurn.json()).status,'cancelled','fixture cleanup must not affect subsequent claims');

  const invalidPolicy=await req(env,'POST','/api/ai/jobs',
    {deviceId,prompt:'Invalid flag',desktopBrowserEnabled:'true',idempotencyKey:'invalid-policy'},cookie);
  assert.equal(invalidPolicy.status,400,'string flags must not enable remote tools');
  const off=await req(env,'POST','/api/ai/jobs',
    {deviceId,prompt:'No desktop access',desktopBrowserEnabled:false,idempotencyKey:'policy-off'},cookie);
  assert.equal(off.status,201);
  const offId=(await off.json()).jobId;
  assert.equal(DB.sqlite.prepare('SELECT tool_profile FROM ai_jobs WHERE id=?').get(offId).tool_profile,
    'remote_disabled_v1','PC OFF must persist as remote disabled');
  const offClaim=await req(env,'POST','/api/ai/agent/claim',
    {...signAgent(kp.privateKey,'claim',provisionDeviceId),sessionToken,modelPolicyV1:true,remoteToolsPolicyV1:true});
  assert.equal(offClaim.status,200);
  const offJob=(await offClaim.json()).job;
  assert.equal(offJob.jobId,offId,'claims the queued PC OFF job');
  assert.equal(offJob.remoteToolsEnabled,false,'signed PC Agent claim receives OFF');
  // A lost cancellation ACK cannot leave an expired running Cloud job forever.
  DB.sqlite.prepare("UPDATE ai_jobs SET status='running',cancel_requested_at=?,lease_expires_at=? WHERE id=?")
    .run(t,t-1,offId);
  const expiredCancel=await req(env,'GET',`/api/ai/jobs/${offId}`,null,cookie);
  assert.equal(expiredCancel.status,200);
  assert.equal((await expiredCancel.json()).job.status,'cancelled');
  assert.equal(DB.sqlite.prepare('SELECT status FROM ai_jobs WHERE id=?').get(offId).status,'cancelled');

  const missingPolicy=await req(env,'POST','/api/ai/jobs',
    {deviceId,prompt:'Missing flag must be OFF',idempotencyKey:'missing-policy'},cookie);
  assert.equal(missingPolicy.status,201);
  const missingId=(await missingPolicy.json()).jobId;
  assert.equal(DB.sqlite.prepare('SELECT tool_profile FROM ai_jobs WHERE id=?').get(missingId).tool_profile,
    'remote_disabled_v1','a missing switch must fail closed');

  const other = await setupUser(env, 'aiuser02');
  const deny = await req(env, 'GET', `/api/ai/jobs/${jobId}`, null, other);
  assert.equal(deny.status, 404);
});
