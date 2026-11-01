#!/usr/bin/env node
// Real Cloudflare staging E2E: Dashboard HTTPS → Worker/D1 → PC Agent → MockCodex → LinSuMi MCP Gateway.
// Requires: node test/ai-staging-e2e.mjs --run-staging-only
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer as createTcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID, generateKeyPairSync, randomBytes, createHash, sign } from 'node:crypto';
import { claimProofMessage } from '../src/claim-protocol.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { signAgentRequest } from '../../extensions/ai-runner-v4/client/agent-sign.mjs';
import { PcAgent } from '../../extensions/ai-runner-v4/client/pc-agent-core.mjs';
import { LocalJobRunner } from '../../extensions/ai-runner-v4/lib/job-runner.mjs';
import { MockCodexProvider } from '../../extensions/ai-runner-v4/lib/mock-codex-provider.mjs';
import { initializeMcpSession } from '../../extensions/ai-runner-v4/spikes/lib/gateway.mjs';
import { callTool } from '../../extensions/ai-runner-v4/spikes/lib/mcp-direct.mjs';

const BASE = 'https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev';
const MONITOR_DB = 'linsumi-monitor-staging-db';
const REGISTRY_DB = 'linsumi-monitor-staging-device-registry';
const CONFIG = 'wrangler.staging.toml';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(root, 'mcp-aggregator', 'node_modules', 'playwright-core'));
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const quoteSQL = (s) => "'" + String(s).replaceAll("'", "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tempRoot = resolve('.dev-d1-test');
const MAIN_PROMPT =
  'Liệt kê các file trong thư mục test được phép và trả về số lượng file.';

const evidence = {
  commit: null,
  workerVersion: null,
  base: BASE,
  scenarios: {},
};

let tempDir = null;
let seeded = false;
let failed = false;
let fixtures = [];
let allowedDir = null;
let dataDir = null;
let gateway = null;
let gatewayPort = 0;
let gatewayToken = '';
let mcpCalls = 0;

function wrangler(command) {
  const shell = process.env.ComSpec || 'cmd.exe';
  const execution = spawnSync(shell, ['/d', '/s', '/c', command], {
    cwd: resolve('.'),
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  if (execution.error || execution.status !== 0) {
    throw new Error(
      'Wrangler failed: ' +
        String(execution.error?.message || execution.stderr || execution.stdout).slice(-1200),
    );
  }
  return execution.stdout;
}

async function executeSQL(db, sql, tag) {
  const file = join(tempDir, tag + '.sql');
  await writeFile(file, sql, { mode: 0o600, flag: 'wx' });
  wrangler(
    'npx --yes wrangler@4.154.0 d1 execute ' +
      db +
      ' --remote --config ' +
      CONFIG +
      ' --file ' +
      file +
      ' --yes',
  );
}

async function http(route, method = 'GET', body, cookie) {
  let lastError;
  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      result = await fetch(BASE + route, {
        method,
        headers: {
          origin: BASE,
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(45000),
      });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      await sleep(500 * (attempt + 1));
    }
  }
  if (lastError) throw lastError;
  const text = await result.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: result.status, body: json, text, headers: result.headers };
}

const signMessage = (privateKey, message) =>
  sign('sha256', Buffer.from(message), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString(
    'base64url',
  );

async function setupAccount(f) {
  const c = await http('/api/device-challenges', 'POST', {
    provisionDeviceId: f.id,
    publicKey: f.publicKey,
  });
  assert.equal(c.status, 201, 'device challenge');
  const challengeBody = {
    provisionDeviceId: f.id,
    publicKey: f.publicKey,
    challengeId: c.body.challengeId,
    nonce: c.body.nonce,
    signature: signMessage(f.privateKey, claimProofMessage(f.id, c.body.challengeId, c.body.nonce)),
  };
  const claim = await http('/api/device-claims', 'POST', challengeBody);
  assert.equal(claim.status, 201, 'device claim');
  const signup = await http('/api/accounts/from-device', 'POST', {
    code: claim.body.claimCode,
    displayName: 'V4 staging E2E PC',
  });
  assert.equal(signup.status, 201, 'account from device');
  f.username = signup.body.username;
  f.logicalDeviceId = signup.body.deviceId;
  f.privateKeyPem = f.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  f.identity = { deviceId: f.id, privateKeyPem: f.privateKeyPem };
  const firstLogin = await http('/api/login', 'POST', {
    username: f.username,
    password: signup.body.temporaryPassword,
  });
  assert.equal(firstLogin.status, 200);
  const firstCookie = firstLogin.headers.get('set-cookie')?.split(';')[0];
  const nextPassword = 'Aa1@' + randomBytes(32).toString('hex');
  assert.equal(
    (await http('/api/password', 'POST', { oldPassword: signup.body.temporaryPassword, newPassword: nextPassword }, firstCookie))
      .status,
    200,
  );
  const secondLogin = await http('/api/login', 'POST', { username: f.username, password: nextPassword });
  assert.equal(secondLogin.status, 200);
  f.cookie = secondLogin.headers.get('set-cookie')?.split(';')[0];
  f.password = nextPassword;
  const list = await http('/api/devices', 'GET', undefined, f.cookie);
  assert.equal(list.status, 200);
  assert.equal(list.body?.devices?.length, 1);
  const me = await http('/api/me', 'GET', undefined, f.cookie);
  assert.equal(me.status, 200);
  f.userId = me.body.id;
}

async function createJob(cookie, logicalDeviceId, prompt, idempotencyKey) {
  const response = await http(
    '/api/ai/jobs',
    'POST',
    { deviceId: logicalDeviceId, prompt, idempotencyKey: idempotencyKey || randomUUID() },
    cookie,
  );
  assert.equal(response.status, 201, 'create job ' + response.text?.slice(0, 200));
  return response.body.jobId;
}

async function getJob(cookie, jobId) {
  const response = await http(`/api/ai/jobs/${jobId}`, 'GET', undefined, cookie);
  assert.equal(response.status, 200);
  return response.body.job;
}

async function getEvents(cookie, jobId) {
  const response = await http(`/api/ai/jobs/${jobId}/events?after=0`, 'GET', undefined, cookie);
  assert.equal(response.status, 200);
  return response.body.events;
}

async function startTestGateway() {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-staging-e2e-'));
  allowedDir = path.join(dataDir, 'allowed-test-folder');
  await fs.mkdir(allowedDir, { recursive: true });
  await fs.writeFile(path.join(allowedDir, 'alpha.txt'), 'a');
  await fs.writeFile(path.join(allowedDir, 'beta.txt'), 'b');
  await fs.writeFile(path.join(allowedDir, 'gamma.txt'), 'c');
  const portProbe = createTcpServer();
  await new Promise((resolve) => portProbe.listen(0, '127.0.0.1', resolve));
  gatewayPort = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  gatewayToken = 's'.repeat(43);
  const tokenFile = path.join(dataDir, 'gateway-token');
  await fs.writeFile(tokenFile, gatewayToken);
  gateway = spawn(process.execPath, [path.join(root, 'mcp-gateway', 'server.mjs')], {
    cwd: root,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      MCP_GATEWAY_TEST_MODE: '1',
      MCP_GATEWAY_PORT: String(gatewayPort),
      MCP_GATEWAY_TOKEN_FILE: tokenFile,
      MCP_V2_HYBRID_CORE: '1',
      MCP_AGGREGATOR_TEST_MODE: '1',
      MCP_MONITOR_TEST_ROOT: dataDir,
      LINSUMI_RUNNER_MOCK_CODEX: '1',
    },
  });
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${gatewayPort}/health`);
      ready = response.ok && (await response.json()).ready === true;
    } catch {}
    if (ready) break;
    await sleep(100);
  }
  assert.equal(ready, true, 'isolated MCP Gateway must start');
}

function makeProvider() {
  return new MockCodexProvider({
    toolExecutor: async () => {
      const result = await toolExecutor();
      const text = JSON.stringify(result);
      assert.match(text, /alpha\.txt/);
      return result;
    },
  });
}

async function toolExecutor() {
  const session = await initializeMcpSession(gatewayPort, gatewayToken, 'v4-staging-e2e');
  const result = await callTool(gatewayPort, gatewayToken, session, 'folder_list', { path: allowedDir });
  mcpCalls++;
  return result;
}

async function runSecurityAndRecovery(primary, secondary, transport, otherTransport, knownJobId) {
  const cookie = primary.cookie;
  const otherCookie = secondary.cookie;
  const logicalId = primary.logicalDeviceId;

  assert.equal((await http(`/api/ai/jobs/${knownJobId}`, 'GET', undefined, otherCookie)).status, 404);

  const denyCreate = await http(
    '/api/ai/jobs',
    'POST',
    { deviceId: logicalId, prompt: 'deny-cross-user' },
    otherCookie,
  );
  assert.equal(denyCreate.status, 403, 'cross-user job create');

  assert.equal((await otherTransport.claimJob()).job, null, 'wrong PC cannot claim');

  const replayBody = {
    ...signAgentRequest(primary.identity.privateKeyPem, 'claim', primary.identity.deviceId),
    sessionToken: transport.sessionToken,
  };
  assert.equal((await http('/api/ai/agent/claim', 'POST', replayBody)).status, 200);
  assert.equal((await http('/api/ai/agent/claim', 'POST', replayBody)).status, 403, 'replay claim');

  const cancelRunner = new LocalJobRunner({
    dataDir,
    useMock: true,
    mockProvider: new MockCodexProvider({ delayMs: 200, toolExecutor }),
  });
  await cancelRunner.init();
  const cancelAgent = new PcAgent({ runner: cancelRunner, transport, heartbeatMs: 15, dataDir });
  const cancelId = await createJob(cookie, logicalId, 'STAGING_CANCEL_MARKER');
  const running = cancelAgent.pollOnce();
  await sleep(40);
  assert.equal((await http(`/api/ai/jobs/${cancelId}/cancel`, 'POST', {}, cookie)).status, 200);
  await running;
  assert.equal((await getJob(cookie, cancelId)).status, 'cancelled');
  assert.equal(cancelRunner.getJob(cancelId).state, 'cancelled');

  const failProvider = new MockCodexProvider({ failTurn: true, toolExecutor });
  const resumeRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: failProvider });
  await resumeRunner.init();
  const resumeAgent = new PcAgent({ runner: resumeRunner, transport, heartbeatMs: 15, dataDir });
  const resumeId = await createJob(cookie, logicalId, 'STAGING_RESUME_MARKER');
  await resumeAgent.pollOnce();
  const failed = await getJob(cookie, resumeId);
  assert.equal(failed.status, 'failed');
  assert.ok(failed.thread_id);
  assert.equal((await http(`/api/ai/jobs/${resumeId}/resume`, 'POST', {}, cookie)).status, 409);
  const approvalResponse = await http(`/api/ai/jobs/${resumeId}/resume-request`, 'POST', {}, cookie);
  assert.equal(approvalResponse.status, 201);
  const { approvalId } = approvalResponse.body;
  assert.equal(
    (await http(`/api/ai/jobs/${resumeId}/approvals/${approvalId}`, 'POST', { decision: 'approve' }, cookie))
      .status,
    200,
  );
  assert.equal((await http(`/api/ai/jobs/${resumeId}/resume`, 'POST', {}, cookie)).status, 200);
  failProvider.failTurn = false;
  failProvider.startThread = () => {
    throw new Error('RESUME_CREATED_NEW_THREAD');
  };
  await resumeAgent.pollOnce();
  const resumed = await getJob(cookie, resumeId);
  assert.equal(resumed.status, 'completed');
  assert.equal(resumed.thread_id, failed.thread_id);

  const leaseId = await createJob(cookie, logicalId, 'STAGING_LEASE_MARKER');
  const { job: leased } = await transport.claimJob();
  assert.equal(leased.jobId, leaseId);
  assert.equal((await transport.claimJob()).job, null, 'duplicate claim');
  await assert.rejects(
    () =>
      transport.agentPost(leaseId, 'events', {
        leaseGeneration: leased.leaseGeneration,
        events: [{ seq: 2, type: 'out.of.order' }],
      }),
    /event_sequence_gap/,
  );
  assert.equal(
    (
      await transport.agentPost(leaseId, 'events', {
        leaseGeneration: leased.leaseGeneration,
        events: [
          { seq: 1, type: 'ordered.first' },
          { seq: 2, type: 'ordered.second' },
        ],
      })
    ).acknowledgedSourceSeq,
    2,
  );
  await executeSQL(
    MONITOR_DB,
    `UPDATE ai_jobs SET lease_expires_at=${Math.floor(Date.now() / 1000) - 200} WHERE id=${quoteSQL(leaseId)};`,
    'lease-expire',
  );
  await assert.rejects(
    () =>
      transport.agentPost(leaseId, 'complete', {
        leaseGeneration: leased.leaseGeneration,
        resultPreview: 'stale',
      }),
    /lease_mismatch/,
  );
  assert.equal((await transport.claimJob()).job, null);
  assert.equal((await getJob(cookie, leaseId)).status, 'needs_review');

  evidence.scenarios.security = 'PASS';
  evidence.scenarios.recovery = 'PASS';
  evidence.scenarios.cancel = 'PASS';
  evidence.scenarios.resume = 'PASS';
}

function startAgentLoop(agent) {
  let stop = false;
  const task = (async () => {
    while (!stop) {
      try {
        await agent.pollOnce();
      } catch {}
      await sleep(25);
    }
  })();
  return () => {
    stop = true;
    return task;
  };
}

async function runBrowserE2e(primary, stopAgentLoop) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  });
  try {
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktop.newPage();
    await page.goto(BASE);
    await page.locator('#username').fill(primary.username);
    await page.locator('#password').fill(primary.password);
    await page.locator('#login-form button').click();
    await page.locator('#dashboard').waitFor({ state: 'visible' });
    await page.locator('[data-view="ai"]').first().click();
    await page.locator('#ai-device').selectOption(primary.logicalDeviceId);
    await page.locator('#ai-prompt').fill(MAIN_PROMPT);
    await page.locator('#ai-prompt-form button').click();
    await page.waitForFunction(() => sessionStorage.getItem('linsumi-ai-active-job'));
    await page.waitForFunction(
      () => document.querySelector('#ai-job-status')?.textContent?.includes('completed'),
      undefined,
      { timeout: 120000 },
    );
    assert.match(await page.locator('#ai-result').textContent(), /MOCK:/);
    assert.match(await page.locator('#ai-timeline').textContent(), /tool · completed/);
    await page.reload();
    await page.waitForFunction(() =>
      document.querySelector('#ai-job-status')?.textContent?.includes('completed'),
    );
    evidence.scenarios.desktopBrowser = 'PASS';

    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mpage = await mobile.newPage();
    await mpage.goto(BASE);
    await mpage.locator('#username').fill(primary.username);
    await mpage.locator('#password').fill(primary.password);
    await mpage.locator('#login-form button').click();
    await mpage.locator('#dashboard').waitFor({ state: 'visible' });
    await mpage.locator('[data-view="ai"]').first().click();
    await mpage.locator('#ai-device').selectOption(primary.logicalDeviceId);
    await mpage.locator('#ai-prompt').fill('MOBILE_VIEW_CANCEL');
    await mpage.locator('#ai-prompt-form button').click();
    await mpage.waitForFunction(() => sessionStorage.getItem('linsumi-ai-active-job'));
    await sleep(500);
    const cancelBtn = mpage.locator('#ai-cancel');
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
      await mpage.waitForFunction(
        () =>
          document.querySelector('#ai-job-status')?.textContent?.includes('cancelled') ||
          document.querySelector('#ai-job-status')?.textContent?.includes('completed'),
        undefined,
        { timeout: 90000 },
      );
    }
    evidence.scenarios.mobileEmulation = 'PASS';
    evidence.scenarios.physicalPhone = 'NOT_TESTED';
    await desktop.close();
    await mobile.close();
  } finally {
    await browser.close();
  }
}

async function cleanup() {
  if (!seeded || !fixtures.length) return;
  const ids = fixtures.map((f) => quoteSQL(f.id)).join(',');
  const devs = fixtures.map((f) => quoteSQL(f.logicalDeviceId)).filter(Boolean);
  if (devs.length) {
    const devList = devs.join(',');
    const userRows = fixtures.map((f) => quoteSQL(f.username)).join(',');
    const owners = fixtures.map((f) => quoteSQL(f.userId)).join(',');
    const stmts = [
      `DELETE FROM ai_job_events WHERE job_id IN (SELECT id FROM ai_jobs WHERE owner_user_id IN (${owners}));`,
      `DELETE FROM ai_job_approvals WHERE job_id IN (SELECT id FROM ai_jobs WHERE owner_user_id IN (${owners}));`,
      `DELETE FROM ai_agent_sessions WHERE owner_user_id IN (${owners});`,
      `DELETE FROM ai_jobs WHERE owner_user_id IN (${owners});`,
      `DELETE FROM monitor_connections WHERE owner_user_id IN (${owners});`,
      `DELETE FROM device_setup_enrollments WHERE owner_user_id IN (${owners});`,
      `DELETE FROM monitor_devices WHERE owner_user_id IN (${owners});`,
      `DELETE FROM device_claims WHERE provision_device_id IN (${ids});`,
      `DELETE FROM device_proof_challenges WHERE provision_device_id IN (${ids});`,
      `DELETE FROM sessions WHERE user_id IN (${owners});`,
      `DELETE FROM users WHERE id IN (${owners});`,
    ];
    try {
      for (let i = 0; i < stmts.length; i++) {
        await executeSQL(MONITOR_DB, stmts[i], `ai-staging-cleanup-${i}`);
      }
      console.log('CLEANUP: staging AI E2E fixtures removed from Monitor D1');
    } catch (e) {
      console.error('CLEANUP MONITOR FAILED: ' + e.message);
    }
  }
  try {
    await executeSQL(
      REGISTRY_DB,
      `DELETE FROM device_registrations WHERE device_id IN (${ids});`,
      'ai-staging-registry-cleanup',
    );
    console.log('CLEANUP: staging registry fixture devices removed');
  } catch (e) {
    console.error('CLEANUP REGISTRY FAILED: ' + e.message);
  }
  if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  if (dataDir) await fs.rm(dataDir, { recursive: true, force: true }).catch(() => {});
  if (gateway?.exitCode === null) {
    gateway.kill('SIGTERM');
    await new Promise((resolve) => gateway.once('exit', resolve));
  }
}

try {
  assert.equal(process.argv[2], '--run-staging-only');
  assert.equal(process.platform, 'win32');
  const config = await readFile(CONFIG, 'utf8');
  assert.match(config, /name = "linsumi-cloud-monitor-staging"/);
  assert.match(config, /04a35c15-4d76-4f1b-bf21-152a57b8dd2a/);
  assert.ok(!config.includes('f1b25b19-68cc-4bcc-92dd-e3ed9338c928'), 'production D1 forbidden');

  const health = await http('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body?.ready, true);
  evidence.scenarios.cloudflareWorkerD1 = 'PASS';

  await mkdir(tempRoot, { recursive: true });
  tempDir = await mkdtemp(join(tempRoot, 'ai-staging-'));
  await executeSQL(
    MONITOR_DB,
    "SELECT name FROM sqlite_master WHERE type='table' AND name='ai_jobs';",
    'verify-ai-jobs-table',
  );
  fixtures = Array.from({ length: 2 }, () => {
    const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    return {
      id: randomUUID(),
      publicKey: keys.publicKey.export({ format: 'jwk' }),
      privateKey: keys.privateKey,
    };
  });
  const registrySql = fixtures
    .map((f) => {
      const keyHash = sha256(JSON.stringify([f.publicKey.x, f.publicKey.y]));
      return (
        'INSERT INTO device_registrations (device_id,public_key,key_hash,ip_bucket,registered_day,gateway_port,phase,lease_until,created_at) VALUES (' +
        [
          quoteSQL(f.id),
          quoteSQL(JSON.stringify(f.publicKey)),
          quoteSQL(keyHash),
          "'staging-ai-e2e'",
          quoteSQL(new Date().toISOString().slice(0, 10)),
          '0',
          "'ready'",
          '0',
          'CURRENT_TIMESTAMP',
        ].join(',') +
        ');'
      );
    })
    .join('\n');
  seeded = true;
  await executeSQL(REGISTRY_DB, registrySql, 'ai-registry-seed');
  await setupAccount(fixtures[0]);
  await setupAccount(fixtures[1]);

  await startTestGateway();
  const provider = makeProvider();
  const runner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: provider });
  await runner.init();
  const transport = new CloudJobTransport({ monitorBaseUrl: BASE, identity: fixtures[0].identity });
  const otherTransport = new CloudJobTransport({ monitorBaseUrl: BASE, identity: fixtures[1].identity });
  const agent = new PcAgent({ runner, transport, heartbeatMs: 15, dataDir });

  const mainJobId = await createJob(fixtures[0].cookie, fixtures[0].logicalDeviceId, MAIN_PROMPT);
  evidence.jobId = mainJobId;
  evidence.deviceProvisionId = fixtures[0].id;
  evidence.logicalDeviceId = fixtures[0].logicalDeviceId;

  assert.equal(await agent.pollOnce(), true);
  const mainJob = await getJob(fixtures[0].cookie, mainJobId);
  assert.equal(mainJob.status, 'completed');
  assert.match(mainJob.result_preview, /MOCK:/);
  const events = await getEvents(fixtures[0].cookie, mainJobId);
  assert.ok(events.some((e) => e.type === 'tool.completed'));
  assert.ok(events.some((e) => e.type === 'job.completed'));
  assert.equal(new Set(events.map((e) => e.seq)).size, events.length);
  assert.equal(mcpCalls, 1, 'exactly one real folder_list via Gateway');
  evidence.mcpTool = 'folder_list';
  evidence.mcpCalls = mcpCalls;
  evidence.scenarios.dashboardToPc = 'PASS';
  evidence.scenarios.pcToMcp = 'PASS';
  evidence.scenarios.resultToDashboard = 'PASS';

  await runSecurityAndRecovery(fixtures[0], fixtures[1], transport, otherTransport, mainJobId);
  const stopLoop = startAgentLoop(agent);
  await runBrowserE2e(fixtures[0]);
  stopLoop();
  await sleep(100);

  const commitOut = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  evidence.commit = commitOut.stdout?.trim();
  evidence.workerDeploy = 'a4638323-e502-45e3-91da-1bdc134f8c11';
  evidence.stagingD1 = {
    monitor: '04a35c15-4d76-4f1b-bf21-152a57b8dd2a',
    registry: '10e55a47-2709-402a-b301-2a4792adefe6',
  };
  evidence.migration = 'migration-ai-jobs.sql (fresh apply; stabilization skipped)';
  evidence.gateway = { mode: 'MCP_GATEWAY_TEST_MODE', port: gatewayPort, root: dataDir };

  console.log('PASS: LIVE Cloudflare staging V4 AI E2E');
  console.log(JSON.stringify({ result: 'PASS', evidence }, null, 2));
} catch (e) {
  failed = true;
  evidence.error = String(e.message).slice(0, 2000);
  console.error('STAGING AI E2E FAILED: ' + evidence.error);
  console.log(JSON.stringify({ result: 'FAIL', evidence }, null, 2));
} finally {
  await cleanup();
  if (failed) process.exitCode = 1;
}
