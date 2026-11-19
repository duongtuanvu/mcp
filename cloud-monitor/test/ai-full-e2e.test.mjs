import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import worker from '../src/worker.mjs';
import { sha } from '../src/monitor-security.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { signAgentRequest } from '../../extensions/ai-runner-v4/client/agent-sign.mjs';
import { PcAgent } from '../../extensions/ai-runner-v4/client/pc-agent-core.mjs';
import { LocalJobRunner } from '../../extensions/ai-runner-v4/lib/job-runner.mjs';
import { MockCodexProvider } from '../../extensions/ai-runner-v4/lib/mock-codex-provider.mjs';

const origin = 'https://monitor.linhsumi.io.vn';
const bootKey = 'a-local-dev-secret-of-more-than-thirty-two-characters';
const pass = 'Initial-password-strong-2026!';

class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const f of ['schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql', 'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql', 'migration-oneclick.sql', 'migration-ai-jobs.sql', 'migration-ai-model-management.sql', 'migration-ai-model-pricing.sql', 'migration-ai-runtime.sql', 'migration-ai-credits.sql', 'migration-ai-byok.sql', 'migration-workflows.sql', 'migration-chat-history.sql', 'migration-release-health.sql']) {
      this.sqlite.exec(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
    }
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
    this.sqlite.exec("INSERT OR IGNORE INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES('openai','gpt-5.6-terra',2,10,0.2,'test-fixture',unixepoch())");
  }
  prepare(query) {
    const st = this.sqlite.prepare(query);
    return { bind: (...args) => ({
      first: async () => st.get(...args) ?? null,
      all: async () => ({ results: st.all(...args) }),
      run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
    }) };
  }
  async batch(stmts) {
    this.sqlite.exec('BEGIN');
    try { const out = []; for (const s of stmts) out.push(await s.run()); this.sqlite.exec('COMMIT'); return out; }
    catch (e) { this.sqlite.exec('ROLLBACK'); throw e; }
  }
}

function request(env, method, url, data, cookie) {
  return worker.fetch(new Request(origin + url, {
    method,
    headers: { ...(method === 'POST' ? { origin, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  }), env);
}

async function setupUser(env, username) {
  const boot = await worker.fetch(new Request(origin + '/api/bootstrap', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-monitor-bootstrap-key': bootKey }, body: JSON.stringify({ username, password: pass }) }), env);
  assert.ok([201, 409].includes(boot.status));
  const login = await request(env, 'POST', '/api/login', { username, password: pass });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  // The existing mandatory first-login password policy restricts all job APIs
  // until the password is changed; this integration fixture must complete it.
  const changedPassword='Changed-strong-password-2026!';
  const changed=await request(env,'POST','/api/password',
    {oldPassword:pass,newPassword:changedPassword},cookie);
  assert.equal(changed.status,200,'first-login password change');
  const relogin=await request(env,'POST','/api/login',{username,password:changedPassword});
  assert.equal(relogin.status,200);
  return relogin.headers.get('set-cookie')?.split(';')[0];
}

async function setupDevice(env, username, name) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  const provisionDeviceId = randomUUID();
  const ownerId = env.DB.sqlite.prepare('SELECT id FROM users WHERE username=?').get(username)?.id;
  assert.ok(ownerId);
  env.DB.sqlite.prepare("INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,'ready')")
    .run(provisionDeviceId, JSON.stringify(pub), await sha(JSON.stringify([pub.x, pub.y])));
  const deviceId = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  env.DB.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(deviceId, ownerId, name, provisionDeviceId, JSON.stringify(pub), await sha(pub.x + '.' + pub.y), now, now);
  return { deviceId, identity: { deviceId: provisionDeviceId, privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }) } };
}

async function createJob(env, cookie, deviceId, prompt) {
  const response = await request(env, 'POST', '/api/ai/jobs', { deviceId, prompt, idempotencyKey: randomUUID() }, cookie);
  assert.equal(response.status, 201);
  return (await response.json()).jobId;
}

test('full free Worker/D1 → signed PC Agent → Local Runner → MockCodex → Dashboard API', async () => {
  const DB = new LocalD1();
  const env = { DB, PROVISION_DB: DB, LINSUMI_TEST_LEGACY_DELIVERY: '1', MONITOR_BOOTSTRAP_KEY: bootKey };
  const cookie = await setupUser(env, 'e2euser01');
  const otherCookie = await setupUser(env, 'e2euser02');
  const pc = await setupDevice(env, 'e2euser01', 'PC 1');
  const otherPc = await setupDevice(env, 'e2euser02', 'PC 2');
  const fetchFn = (url, options) => worker.fetch(new Request(url, { ...options, headers: { ...options.headers, origin } }), env);
  const transport = new CloudJobTransport({ monitorBaseUrl: origin, identity: pc.identity, fetchFn });
  const otherTransport = new CloudJobTransport({ monitorBaseUrl: origin, identity: otherPc.identity, fetchFn });
  await transport.ensureSession(); // Signed Agent proves it is online before any user prompt.
  const offlineRejected=await request(env,'POST','/api/ai/jobs',{deviceId:otherPc.deviceId,prompt:'offline'},otherCookie);
  assert.equal(offlineRejected.status,409);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-full-e2e-'));
  try {
    const runner = new LocalJobRunner({ dataDir, useMock: true });
    await runner.init();
    const agent = new PcAgent({ runner, transport, heartbeatMs: 10, dataDir });
    const jobId = await createJob(env, cookie, pc.deviceId, 'E2E_MARKER');
    assert.equal((await otherTransport.claimJob()).job, null, 'wrong PC must not claim');
    assert.equal(await agent.pollOnce(), true);
    const jobResponse = await request(env, 'GET', `/api/ai/jobs/${jobId}`, null, cookie);
    assert.equal(jobResponse.status, 200);
    const { job } = await jobResponse.json();
    assert.equal(job.status, 'completed');
    assert.match(job.result_preview, /E2E_MARKER/);
    assert.equal(job.thread_id, runner.getJob(jobId).threadId);
    const conversationId=job.conversation_id;
    assert.ok(conversationId);
    const chats=await request(env,'GET','/api/ai/conversations',null,cookie);
    assert.equal(chats.status,200);
    assert.ok((await chats.json()).conversations.some(c=>c.id===conversationId));
    const before=await request(env,'GET','/api/ai/conversations/'+conversationId,null,cookie);
    assert.equal(before.status,200);
    assert.deepEqual((await before.json()).turns.map(t=>t.prompt),['E2E_MARKER']);
    assert.equal((await request(env,'GET','/api/ai/conversations/'+conversationId,null,otherCookie)).status,404);

    const followup=await request(env,'POST','/api/ai/jobs',{
      deviceId:pc.deviceId,prompt:'FOLLOWUP_MARKER',conversationId,idempotencyKey:randomUUID()
    },cookie);
    assert.equal(followup.status,201);
    const secondId=(await followup.json()).jobId;
    const oldStartThread=runner.mockProvider.startThread;
    runner.mockProvider.startThread=()=>{throw Error('CONTINUATION_MUST_RESUME_CODEX_THREAD');};
    await agent.pollOnce();
    runner.mockProvider.startThread=oldStartThread;
    const after=(await (await request(env,'GET','/api/ai/conversations/'+conversationId,null,cookie)).json()).turns;
    assert.deepEqual(after.map(t=>t.prompt),['E2E_MARKER','FOLLOWUP_MARKER']);
    assert.ok(after.every(t=>t.status==='completed'&&t.response.includes('MOCK:')));
    assert.equal((await (await request(env,'GET','/api/ai/jobs/'+secondId,null,cookie)).json()).job.thread_id,job.thread_id);
    assert.equal(runner.getJob(jobId).workspace,runner.getJob(secondId).workspace,'conversation uses one persistent workspace');

    const renamed=await request(env,'POST','/api/ai/conversations/'+conversationId+'/rename',{title:'My saved chat'},cookie);
    assert.equal(renamed.status,200);
    assert.equal((await (await request(env,'GET','/api/ai/conversations/'+conversationId,null,cookie)).json()).conversation.title,'My saved chat');
    DB.sqlite.prepare('UPDATE ai_agent_presence SET last_seen_at=0 WHERE device_id=?').run(pc.deviceId);
    assert.equal((await request(env,'POST','/api/ai/jobs',{deviceId:pc.deviceId,prompt:'NEVER_QUEUE_OFFLINE'},cookie)).status,409);
    assert.equal((await request(env,'GET','/api/ai/conversations/'+conversationId,null,cookie)).status,200,'chat remains readable when PC offline');
    await transport.claimJob(); // Signed Agent reconnects and restores freshness.
    const eventsResponse = await request(env, 'GET', `/api/ai/jobs/${jobId}/events?after=0`, null, cookie);
    const { events } = await eventsResponse.json();
    assert.ok(events.some(e => e.type === 'tool.completed'));
    assert.ok(events.some(e => e.type === 'job.completed'));
    assert.equal(new Set(events.map(e => e.seq)).size, events.length);
    const refresh = await request(env, 'GET', `/api/ai/jobs/${jobId}/events?after=0`, null, cookie);
    assert.deepEqual((await refresh.json()).events, events, 'refresh restores full ordered timeline');
    assert.equal((await request(env, 'GET', `/api/ai/jobs/${jobId}`, null, otherCookie)).status, 404);
    assert.equal((await request(env, 'POST', '/api/ai/jobs', { deviceId: pc.deviceId, prompt: 'deny' }, otherCookie)).status, 403);
    assert.equal((await transport.claimJob()).job, null, 'completed job cannot be claimed twice');
    const firstToken = transport.sessionToken;
    DB.sqlite.prepare('UPDATE ai_agent_sessions SET expires_at=0 WHERE token_hash=?').run(await sha(firstToken));
    assert.equal((await transport.claimJob()).job, null, 'expired session reconnects');
    assert.notEqual(transport.sessionToken, firstToken);
    const replayBody = { ...signAgentRequest(pc.identity.privateKeyPem, 'claim', pc.identity.deviceId), sessionToken: transport.sessionToken };
    assert.equal((await fetchFn(origin + '/api/ai/agent/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(replayBody) })).status, 200);
    assert.equal((await fetchFn(origin + '/api/ai/agent/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(replayBody) })).status, 403, 'request nonce cannot replay');
    const delivery = await agent.delivery(jobId);
    const beforeDuplicate = (await (await request(env, 'GET', `/api/ai/jobs/${jobId}/events?after=0`, null, cookie)).json()).events.length;
    const duplicate = await transport.agentPost(jobId, 'events', { leaseGeneration: delivery.leaseGeneration, events: [{ seq: 1, type: 'job.created', payload: {} }] });
    assert.equal(duplicate.acknowledgedSourceSeq, 1);
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${jobId}/events?after=0`, null, cookie)).json()).events.length, beforeDuplicate);

    const cancelRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: new MockCodexProvider({ delayMs: 1600 }) });
    await cancelRunner.init();
    const cancelAgent = new PcAgent({ runner: cancelRunner, transport, heartbeatMs: 10, dataDir });
    const cancelId = await createJob(env, cookie, pc.deviceId, 'CANCEL_MARKER');
    const running = cancelAgent.pollOnce();
    await new Promise(resolve => setTimeout(resolve, 30));
    const cancel = await request(env, 'POST', `/api/ai/jobs/${cancelId}/cancel`, {}, cookie);
    assert.equal(cancel.status, 200);
    await running;
    const cancelled = (await (await request(env, 'GET', `/api/ai/jobs/${cancelId}`, null, cookie)).json()).job;
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelRunner.getJob(cancelId).state, 'cancelled');
    assert.equal((await otherTransport.claimJob()).job, null);

    let heartbeatOffline = false;
    const cancelFlakyFetch = (url, options) => {
      if (heartbeatOffline && url.endsWith('/heartbeat')) throw new Error('OFFLINE');
      return fetchFn(url, options);
    };
    const cancelFlakyTransport = new CloudJobTransport({ monitorBaseUrl: origin, identity: pc.identity, fetchFn: cancelFlakyFetch });
    const offlineCancelRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: new MockCodexProvider({ delayMs: 2800 }) });
    await offlineCancelRunner.init();
    const offlineCancelAgent = new PcAgent({ runner: offlineCancelRunner, transport: cancelFlakyTransport, heartbeatMs: 10, dataDir });
    const offlineCancelId = await createJob(env, cookie, pc.deviceId, 'OFFLINE_CANCEL_MARKER');
    const offlineRunning = offlineCancelAgent.pollOnce();
    await new Promise(resolve => setTimeout(resolve, 25));
    heartbeatOffline = true;
    assert.equal((await request(env, 'POST', `/api/ai/jobs/${offlineCancelId}/cancel`, {}, cookie)).status, 200);
    await new Promise(resolve => setTimeout(resolve, 1100)); // Allow one 1s heartbeat to fail while offline.
    heartbeatOffline = false;
    await offlineRunning;
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${offlineCancelId}`, null, cookie)).json()).job.status, 'cancelled');
    assert.equal(offlineCancelRunner.getJob(offlineCancelId).state, 'cancelled');

    const failProvider = new MockCodexProvider({ failTurn: true });
    const resumeRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: failProvider });
    await resumeRunner.init();
    const resumeAgent = new PcAgent({ runner: resumeRunner, transport, heartbeatMs: 10, dataDir });
    const resumeId = await createJob(env, cookie, pc.deviceId, 'RESUME_MARKER');
    await resumeAgent.pollOnce();
    const failed = (await (await request(env, 'GET', `/api/ai/jobs/${resumeId}`, null, cookie)).json()).job;
    assert.equal(failed.status, 'failed');
    assert.ok(failed.thread_id);
    assert.equal((await request(env, 'POST', `/api/ai/jobs/${resumeId}/resume`, {}, cookie)).status, 409, 'approval is required');
    const approvalResponse = await request(env, 'POST', `/api/ai/jobs/${resumeId}/resume-request`, {}, cookie);
    assert.equal(approvalResponse.status, 201);
    const { approvalId } = await approvalResponse.json();
    assert.equal((await request(env, 'POST', `/api/ai/jobs/${resumeId}/approvals/${approvalId}`, { decision: 'approve' }, cookie)).status, 200);
    assert.equal((await request(env, 'POST', `/api/ai/jobs/${resumeId}/resume`, {}, cookie)).status, 200);
    failProvider.failTurn = false;
    failProvider.startThread = () => { throw new Error('RESUME_CREATED_NEW_THREAD'); };
    await resumeAgent.pollOnce();
    const resumed = (await (await request(env, 'GET', `/api/ai/jobs/${resumeId}`, null, cookie)).json()).job;
    assert.equal(resumed.status, 'completed');
    assert.equal(resumed.thread_id, failed.thread_id);
    assert.equal(resumeRunner.getJob(resumeId).threadId, failed.thread_id);

    const leaseId = await createJob(env, cookie, pc.deviceId, 'LEASE_MARKER');
    const { job: leased } = await transport.claimJob();
    assert.equal(leased.jobId, leaseId);
    assert.equal((await transport.claimJob()).job, null, 'duplicate claim denied');
    await assert.rejects(() => transport.agentPost(leaseId, 'events', { leaseGeneration: leased.leaseGeneration, events: [{ seq: 2, type: 'out.of.order' }] }), /event_sequence_gap/);
    assert.equal((await transport.agentPost(leaseId, 'events', { leaseGeneration: leased.leaseGeneration, events: [{ seq: 1, type: 'ordered.first' }, { seq: 2, type: 'ordered.second' }] })).acknowledgedSourceSeq, 2);
    DB.sqlite.prepare('UPDATE ai_jobs SET lease_expires_at=? WHERE id=?').run(Math.floor(Date.now()/1000)-200, leaseId);
    await assert.rejects(() => transport.agentPost(leaseId, 'complete', { leaseGeneration: leased.leaseGeneration, resultPreview: 'stale' }), /lease_mismatch/);
    assert.equal((await transport.claimJob()).job, null, 'expired execution not replayed');
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${leaseId}`, null, cookie)).json()).job.status, 'needs_review');

    const outageId = await createJob(env, cookie, pc.deviceId, 'OUTAGE_MARKER');
    const { job: outageClaim } = await transport.claimJob();
    await runner.createJob({ jobId: outageId, prompt: 'OUTAGE_MARKER', workspace: path.join(dataDir, 'workspaces', outageId) });
    assert.equal((await runner.runJob(outageId)).state, 'completed');
    await agent.saveDelivery(outageId, { ack: 0, leaseGeneration: outageClaim.leaseGeneration });
    DB.sqlite.prepare('UPDATE ai_jobs SET lease_expires_at=? WHERE id=?').run(Math.floor(Date.now()/1000)-200, outageId);
    assert.equal((await transport.claimJob()).job, null);
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${outageId}`, null, cookie)).json()).job.status, 'needs_review');
    await agent.recover();
    const outageEvents = (await (await request(env, 'GET', `/api/ai/jobs/${outageId}/events?after=0`, null, cookie)).json()).events;
    assert.ok(outageEvents.some(e => e.type === 'tool.completed'), 'events survive crash past execution lease');
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${outageId}`, null, cookie)).json()).job.status, 'completed', 'local result reconciles without repeating side effects');
    const reconciledHistory=(await (await request(env,'GET','/api/ai/conversations/'+(await (await request(env,'GET','/api/ai/jobs/'+outageId,null,cookie)).json()).job.conversation_id,null,cookie)).json()).turns;
    assert.match(reconciledHistory[0].response,/OUTAGE_MARKER/,'offline-completed message survives reconnect');
    assert.equal(runner.getJob(outageId).state,'completed');
    const replay=await transport.agentPost(outageId,'recover-complete',{leaseGeneration:outageClaim.leaseGeneration,resultText:'ignored'});
    assert.equal(replay.idempotent,true,'recovery ACK is idempotent');

    const crashId = await createJob(env, cookie, pc.deviceId, 'CRASH_MARKER');
    const { job: crashClaim } = await transport.claimJob();
    const crashLocal = await runner.createJob({ jobId: crashId, prompt: 'CRASH_MARKER', workspace: path.join(dataDir, 'workspaces', crashId) });
    assert.equal(crashLocal.jobId, crashId);
    assert.equal((await runner.runJob(crashId)).state, 'completed');
    await agent.saveDelivery(crashId, { ack: 0, leaseGeneration: crashClaim.leaseGeneration });
    await new PcAgent({ runner, transport, dataDir }).recover();
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${crashId}`, null, cookie)).json()).job.status, 'completed', 'restart sends durable result');

    let failOneEvent = true;
    const flakyFetch = (url, options) => {
      if (url.includes('/events') && failOneEvent) { failOneEvent = false; throw new Error('OFFLINE'); }
      return fetchFn(url, options);
    };
    const flakyTransport = new CloudJobTransport({ monitorBaseUrl: origin, identity: pc.identity, fetchFn: flakyFetch });
    const flakyAgent = new PcAgent({ runner, transport: flakyTransport, heartbeatMs: 10, dataDir });
    const offlineId = await createJob(env, cookie, pc.deviceId, 'OFFLINE_MARKER');
    await flakyAgent.pollOnce();
    const offlineJob = (await (await request(env, 'GET', `/api/ai/jobs/${offlineId}`, null, cookie)).json()).job;
    assert.equal(offlineJob.status, 'completed', 'event network error cannot lose result');
    assert.ok((await (await request(env, 'GET', `/api/ai/jobs/${offlineId}/events?after=0`, null, cookie)).json()).events.some(e => e.type === 'tool.completed'));

    const raceId = await createJob(env, cookie, pc.deviceId, 'CANCEL_AFTER_LOCAL_COMPLETE');
    const { job: raceClaim } = await transport.claimJob();
    await runner.createJob({ jobId: raceId, prompt: 'CANCEL_AFTER_LOCAL_COMPLETE', workspace: path.join(dataDir, 'workspaces', raceId) });
    assert.equal((await runner.runJob(raceId)).state, 'completed');
    assert.equal((await request(env, 'POST', `/api/ai/jobs/${raceId}/cancel`, {}, cookie)).status, 200);
    await agent.runCloudJob(raceClaim);
    assert.equal((await (await request(env, 'GET', `/api/ai/jobs/${raceId}`, null, cookie)).json()).job.status, 'cancelled', 'late completion cannot overwrite cancel');

    const longId=await createJob(env,cookie,pc.deviceId,'SAVE_FULL_RESPONSE');
    const {job:longClaim}=await transport.claimJob();
    assert.equal(longClaim.jobId,longId);
    const fullResponse='A'.repeat(5000);
    await transport.agentPost(longId,'complete',{
      leaseGeneration:longClaim.leaseGeneration,
      threadId:randomUUID(),
      resultPreview:fullResponse.slice(0,2000),
      resultText:fullResponse,
    });
    const longJob=(await (await request(env,'GET','/api/ai/jobs/'+longId,null,cookie)).json()).job;
    const longHistory=(await (await request(env,'GET','/api/ai/conversations/'+longJob.conversation_id,null,cookie)).json()).turns;
    assert.equal(longHistory[0].response,fullResponse,'D1 stores full response, not preview');

    const beforeMigration=(await (await request(env,'GET','/api/ai/conversations',null,cookie)).json()).conversations.length;
    DB.sqlite.exec(fs.readFileSync(new URL('../migration-chat-history.sql',import.meta.url),'utf8'));
    const afterMigration=(await (await request(env,'GET','/api/ai/conversations',null,cookie)).json()).conversations.length;
    assert.equal(afterMigration,beforeMigration,'migration reapply does not create ghost conversations');

    const forbiddenDelete=await request(env,'POST','/api/ai/conversations/'+conversationId+'/delete',{},otherCookie);
    assert.equal(forbiddenDelete.status,404);
    const deleted=await request(env,'POST','/api/ai/conversations/'+conversationId+'/delete',{},cookie);
    assert.equal(deleted.status,200);
    assert.equal((await request(env,'GET','/api/ai/conversations/'+conversationId,null,cookie)).status,404);
    assert.equal(runner.getJob(jobId).state,'completed','history delete does not touch PC runtime');
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});
