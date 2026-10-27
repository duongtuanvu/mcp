// Optional Windows visual E2E. Launches a disposable headless Chrome profile.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeEnv, seedDevice, req } from './live-fixture.mjs';
import worker from '../src/worker.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { PcAgent } from '../../extensions/ai-runner-v4/client/pc-agent-core.mjs';
import { LocalJobRunner } from '../../extensions/ai-runner-v4/lib/job-runner.mjs';
import { MockCodexProvider } from '../../extensions/ai-runner-v4/lib/mock-codex-provider.mjs';
import { initializeMcpSession } from '../../extensions/ai-runner-v4/spikes/lib/gateway.mjs';
import { callTool } from '../../extensions/ai-runner-v4/spikes/lib/mcp-direct.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(root, 'mcp-aggregator', 'node_modules', 'playwright-core'));
const env = makeEnv();
env.MONITOR_BOOTSTRAP_KEY = 'a-local-dev-secret-of-more-than-thirty-two-characters';
const username = 'browserai01';
const password = 'initial-password-strong-2026';
const boot = await req(env, '/api/bootstrap', { method: 'POST', body: { username, password }, headers: { 'x-monitor-bootstrap-key': env.MONITOR_BOOTSTRAP_KEY } });
assert.equal(boot.status, 201);
const ownerId = env.DB.sqlite.prepare('SELECT id FROM users WHERE username=?').get(username).id;
env.DB.sqlite.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(ownerId);
const pc = seedDevice(env, { id: ownerId });
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-ai-browser-'));
let browser, gateway;
const errors = [];
const server = createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, `http://127.0.0.1:${server.address().port}`);
    const relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (['index.html', 'app.js', 'style.css', 'action-context.mjs', 'screen-view.mjs'].includes(relative)) {
      const content = await fs.readFile(path.join(root, 'cloud-monitor', 'public', relative));
      outgoing.writeHead(200, { 'content-type': relative.endsWith('.html') ? 'text/html; charset=utf-8' : relative.endsWith('.css') ? 'text/css' : 'text/javascript' });
      outgoing.end(content); return;
    }
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const response = await worker.fetch(new Request(url, { method: incoming.method, headers: incoming.headers, ...(body.length ? { body } : {}) }), env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    errors.push(error.message);
    outgoing.writeHead(500); outgoing.end('fixture_error');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const portProbe = createTcpServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  const gatewayPort = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  const gatewayToken = 'a'.repeat(43);
  const tokenFile = path.join(dataDir, 'gateway-token');
  await fs.writeFile(tokenFile, gatewayToken);
  gateway = spawn(process.execPath, [path.join(root, 'mcp-gateway', 'server.mjs')], {
    cwd: root, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, MCP_GATEWAY_TEST_MODE: '1', MCP_GATEWAY_PORT: String(gatewayPort), MCP_GATEWAY_TOKEN_FILE: tokenFile, MCP_V2_HYBRID_CORE: '1', MCP_AGGREGATOR_TEST_MODE: '1', MCP_MONITOR_TEST_ROOT: dataDir },
  });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(`http://127.0.0.1:${gatewayPort}/health`); ready = response.ok && (await response.json()).ready === true; } catch {}
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, 'real MCP Gateway/Aggregator/Local MCP must start');
  let mcpCalls = 0;
  const provider = new MockCodexProvider({ toolExecutor: async () => {
    const session = await initializeMcpSession(gatewayPort, gatewayToken, 'v4-free-e2e');
    const result = await callTool(gatewayPort, gatewayToken, session, 'folder_list', { path: path.join(root, 'cloud-monitor') });
    assert.match(JSON.stringify(result), /package\.json/);
    mcpCalls++;
    return result;
  } });
  const runner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: provider });
  await runner.init();
  const transport = new CloudJobTransport({ monitorBaseUrl: base, identity: { deviceId: pc.deviceId, privateKeyPem: pc.privateKeyPem } });
  const agent = new PcAgent({ runner, transport, heartbeatMs: 10, dataDir });
  browser = await chromium.launch({ headless: true, executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#login-form button').click();
  await page.locator('#dashboard').waitFor({ state: 'visible' });
  await page.locator('[data-view="ai"]').first().click();
  await page.locator('#ai-device').selectOption(pc.logicalDeviceId);
  await page.locator('#ai-prompt').fill('BROWSER_E2E_MARKER');
  await page.locator('#ai-prompt-form button').click();
  await page.waitForFunction(() => sessionStorage.getItem('linsumi-ai-active-job'));
  assert.equal(await agent.pollOnce(), true);
  await page.waitForFunction(() => document.querySelector('#ai-job-status')?.textContent?.includes('completed'));
  assert.match(await page.locator('#ai-result').textContent(), /BROWSER_E2E_MARKER/);
  assert.match(await page.locator('#ai-timeline').textContent(), /tool · completed/);
  assert.equal(mcpCalls, 1, 'MockCodex must invoke real LinSuMi MCP tool exactly once');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#ai-job-status')?.textContent?.includes('completed'));
  assert.match(await page.locator('#ai-result').textContent(), /BROWSER_E2E_MARKER/);
  assert.match(await page.locator('#ai-timeline').textContent(), /tool · completed/);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ result: 'PASS', path: 'Dashboard→Worker/D1→PC Agent→Local Runner→MockCodex→LinSuMi MCP→Dashboard', browser: 'disposable-headless-Chrome', realMcpCalls: mcpCalls }));
  await context.close();
} finally {
  await browser?.close();
  if (gateway?.exitCode === null) {
    gateway.kill('SIGTERM');
    await new Promise(resolve => gateway.once('exit', resolve));
  }
  await new Promise(resolve => server.close(resolve));
  await fs.rm(dataDir, { recursive: true, force: true });
}
