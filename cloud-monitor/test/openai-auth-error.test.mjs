import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import worker from '../src/worker.mjs';
import { agentProofMessage } from '../src/ai-agent-protocol.mjs';
import { sha } from '../src/monitor-security.mjs';
import { adminJobStatus, jobFailureText } from '../public/job-errors.mjs';

const origin = 'https://monitor.linhsumi.io.vn';
const devKey = 'a-local-dev-secret-of-more-than-thirty-two-characters';
const pass = 'Initial-password-strong-2026!';
const SECRET = 'sk-test-mock-credential-not-a-real-openai-key';

class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const file of ['schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql', 'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql', 'migration-oneclick.sql', 'migration-ai-jobs.sql', 'migration-ai-model-management.sql', 'migration-ai-model-pricing.sql', 'migration-ai-runtime.sql', 'migration-ai-credits.sql', 'migration-ai-byok.sql', 'migration-workflows.sql', 'migration-chat-history.sql']) {
      this.sqlite.exec(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
    }
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
    this.sqlite.exec("INSERT OR IGNORE INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES('openai','gpt-5.6-terra',2,10,0.2,'test-fixture',unixepoch())");
  }
  prepare(query) {
    const statement = this.sqlite.prepare(query);
    return {
      bind: (...args) => ({
        first: async () => statement.get(...args) ?? null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } }),
      }),
    };
  }
  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      this.sqlite.exec('COMMIT');
      return out;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }
}

function request(env, method, url, data, cookie, extra = {}) {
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

async function setup(username) {
  const DB = new LocalD1();
  const env = { DB, PROVISION_DB: DB, LINSUMI_TEST_LEGACY_DELIVERY: '1', MONITOR_BOOTSTRAP_KEY: devKey };
  const boot = await request(env, 'POST', '/api/bootstrap', { username, password: pass }, null, { 'x-monitor-bootstrap-key': devKey });
  assert.ok(boot.status === 201 || boot.status === 409, `bootstrap ${boot.status}`);
  const login = await request(env, 'POST', '/api/login', { username, password: pass });
  assert.equal(login.status, 200);
  const initialCookie = login.headers.get('set-cookie').split(';')[0];
  const newPassword = 'Changed-strong-password-2026!';
  const updated = await request(env, 'POST', '/api/password', { oldPassword:pass, newPassword }, initialCookie);
  assert.equal(updated.status, 200, 'first-login password rotation');
  const reLogin = await request(env, 'POST', '/api/login', { username, password:newPassword });
  assert.equal(reLogin.status, 200, 'relogin after password rotation');
  const cookie = reLogin.headers.get('set-cookie').split(';')[0];
  const provisionDeviceId = randomUUID();
  const kp = keypair();
  const regHash = await sha(JSON.stringify([kp.publicKey.x, kp.publicKey.y]));
  const fingerprint = await sha(kp.publicKey.x + '.' + kp.publicKey.y);
  env.PROVISION_DB.sqlite.prepare("INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,'ready')")
    .run(provisionDeviceId, JSON.stringify(kp.publicKey), regHash);
  const owner = await DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
  const deviceId = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await DB.prepare(
    'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
  ).bind(deviceId, owner.id, 'PC', provisionDeviceId, JSON.stringify(kp.publicKey), fingerprint, now, now).run();
  const session = await request(env, 'POST', '/api/ai/agent/session', signAgent(kp.privateKey, 'session', provisionDeviceId));
  assert.equal(session.status, 201);
  const { sessionToken } = await session.json();
  return { env, cookie, deviceId, provisionDeviceId, privateKey: kp.privateKey, sessionToken };
}

async function failJob(ctx, errorCode, extra = {}) {
  const created = await request(ctx.env, 'POST', '/api/ai/jobs', { deviceId: ctx.deviceId, prompt: 'Hnay là thứ mấy' }, ctx.cookie);
  assert.equal(created.status, 201);
  const { jobId } = await created.json();
  const claim = await request(ctx.env, 'POST', '/api/ai/agent/claim', { ...signAgent(ctx.privateKey, 'claim', ctx.provisionDeviceId), sessionToken: ctx.sessionToken, modelPolicyV1:true, remoteToolsPolicyV1:true });
  assert.equal(claim.status, 200);
  const claimed = await claim.json();
  const fail = await request(ctx.env, 'POST', `/api/ai/agent/jobs/${jobId}/fail`, {
    ...signAgent(ctx.privateKey, 'fail', ctx.provisionDeviceId, jobId),
    sessionToken: ctx.sessionToken,
    leaseGeneration: claimed.job.leaseGeneration,
    errorCode,
    ...extra,
  });
  assert.equal(fail.status, 200);
  return jobId;
}

test('dashboard receives the OpenAI auth code, stage, and usage without raw secrets', async () => {
  const ctx = await setup('auth-user');
  const jobId = await failJob(ctx, 'OPENAI_AUTH_FAILED', {
    errorStage: 'codex_responses_websocket',
    httpStatus: 401,
    relatedCode: 'MCP_SESSION_EXPIRED',
    usage: { input_tokens: 7, output_tokens: 2 },
    stderr: SECRET,
    errorDetail: SECRET,
  });
  const row = ctx.env.DB.sqlite.prepare('SELECT status,error_code,usage_json,finished_at FROM ai_jobs WHERE id=?').get(jobId);
  assert.equal(row.status, 'failed');
  assert.equal(row.error_code, 'OPENAI_AUTH_FAILED');
  assert.deepEqual(JSON.parse(row.usage_json), { input_tokens: 7, output_tokens: 2 });
  assert.equal(String(row.usage_json).includes(SECRET), false);
  const event = ctx.env.DB.sqlite.prepare("SELECT payload_json,created_at FROM ai_job_events WHERE job_id=? AND event_type='job.failed'").get(jobId);
  const payload = JSON.parse(event.payload_json);
  assert.equal(payload.errorCode, 'OPENAI_AUTH_FAILED');
  assert.equal(payload.stage, 'codex_responses_websocket');
  assert.equal(payload.httpStatus, 401);
  assert.equal(payload.relatedCode, 'MCP_SESSION_EXPIRED');
  assert.equal(event.payload_json.includes(SECRET), false);
  const view = await request(ctx.env, 'GET', `/api/ai/jobs/${jobId}`, null, ctx.cookie);
  assert.equal(view.status, 200);
  const body = await view.json();
  assert.equal(body.job.error_code, 'OPENAI_AUTH_FAILED');
  assert.equal(body.job.error_stage, 'codex_responses_websocket');
  assert.equal(body.job.error_http_status, 401);
  assert.equal(body.job.related_code, 'MCP_SESSION_EXPIRED');
  assert.equal(JSON.stringify(body).includes(SECRET), false);
  assert.equal(jobFailureText(body.job.error_code, body.job.error_http_status), 'Không thể xác thực OpenAI API key (401). Vui lòng kiểm tra cấu hình API key trên PC.');
  assert.match(adminJobStatus({
    status: body.job.status,
    errorCode: body.job.error_code,
    stage: body.job.error_stage,
    finishedAt: body.job.finished_at,
    jobId: body.job.id,
    httpStatus: body.job.error_http_status,
    relatedCode: body.job.related_code,
  }), new RegExp(`${jobId}`));
  assert.match(adminJobStatus({
    status: body.job.status,
    errorCode: body.job.error_code,
    stage: body.job.error_stage,
    jobId: body.job.id,
  }), /OPENAI_AUTH_FAILED/);
});

test('a raw secret is not accepted as an error code and MCP 404 is not stored as OpenAI 401', async () => {
  const ctx = await setup('auth-user-2');
  const rejected = await failJob(ctx, SECRET, { stderr: 'HTTP error: 401 Unauthorized' });
  const rejectedRow = ctx.env.DB.sqlite.prepare('SELECT error_code FROM ai_jobs WHERE id=?').get(rejected);
  assert.equal(rejectedRow.error_code, 'agent_failed');
  const stored = ctx.env.DB.sqlite.prepare('SELECT payload_json FROM ai_job_events WHERE job_id=?').all(rejected);
  assert.equal(JSON.stringify(stored).includes(SECRET), false);
  const mcp = await failJob(ctx, 'MCP_SESSION_EXPIRED', { errorStage: 'mcp_http', httpStatus: 404, relatedCode: 'OPENAI_AUTH_FAILED' });
  const mcpRow = ctx.env.DB.sqlite.prepare('SELECT status,error_code FROM ai_jobs WHERE id=?').get(mcp);
  assert.equal(mcpRow.status, 'failed');
  assert.equal(mcpRow.error_code, 'MCP_SESSION_EXPIRED');
  const mcpEvent = JSON.parse(ctx.env.DB.sqlite.prepare("SELECT payload_json FROM ai_job_events WHERE job_id=? AND event_type='job.failed'").get(mcp).payload_json);
  assert.equal(mcpEvent.httpStatus, null);
  assert.equal(mcpEvent.relatedCode, null);
  assert.notEqual(mcpRow.error_code, 'OPENAI_AUTH_FAILED');
});
