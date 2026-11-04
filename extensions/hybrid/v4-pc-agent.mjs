// Per-user V4 supervisor. Keeps one PC Agent alive without touching V2 Core.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildAgentChildEnv, loadOpenAiAuth, publicAuthView } from '../ai-runner-v4/lib/openai-auth.mjs';
import { createAgentDiagnostics, captureAgentStderr } from './agent-diagnostics.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (root.toLowerCase() === 'd:\\mcp') throw new Error('PROTECTED_PRODUCTION_ROOT');
const configRoot = path.join(root, 'runtime', 'v4-agent');
const installId = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 12);
// Fresh installs use LinSuMi/Agent; existing state stays at the legacy path until explicitly migrated.
const stateBase = process.env.LOCALAPPDATA || configRoot;
const stableDir = path.join(stateBase, 'LinSuMi', 'Agent', installId);
const legacyDir = path.join(stateBase, 'LinSuMi-V4', installId);
const dir = process.env.LINSUMI_AGENT_STATE_DIR || process.env.LINSUMI_V4_STATE_DIR || (existsSync(stableDir) ? stableDir : existsSync(legacyDir) ? legacyDir : stableDir);
process.title = 'LinSuMi Agent';
const configFile = path.join(configRoot, 'config.json');
const lockFile = path.join(dir, 'supervisor.lock');
const healthFile = path.join(dir, 'health.json');
const diagnostics = createAgentDiagnostics(dir);
const token = randomUUID();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function config() {
  try { return JSON.parse(await fs.readFile(configFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return { enabled: false }; throw error; }
}

async function acquire() {
  await fs.mkdir(dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const file = await fs.open(lockFile, 'wx', 0o600);
      await file.writeFile(JSON.stringify({ pid: process.pid, token }));
      await file.close();
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let old;
      try { old = JSON.parse(await fs.readFile(lockFile, 'utf8')); } catch { return false; }
      if (!Number.isSafeInteger(old.pid) || !old.token) return false;
      try { process.kill(old.pid, 0); return false; }
      catch (probe) { if (probe.code !== 'ESRCH') return false; }
      await fs.unlink(lockFile).catch(() => {});
    }
  }
  return false;
}

async function release() {
  try {
    const lock = JSON.parse(await fs.readFile(lockFile, 'utf8'));
    if (lock.pid === process.pid && lock.token === token) await fs.unlink(lockFile);
  } catch { /* Lost ownership is never cleared. */ }
}

await diagnostics.write('supervisor.start', { pid: process.pid, nodeVersion: process.version, installId });
let enabled;
try { enabled = (await config()).enabled; }
catch (error) {
  await diagnostics.write('supervisor.config_error', { code: String(error.code || error.name) });
  throw error;
}
if (!enabled) { await diagnostics.write('supervisor.disabled', { pid: process.pid }); process.exit(0); }
if (!await acquire()) { await diagnostics.write('supervisor.lock_held', { pid: process.pid }); process.exit(0); }

let stopping = false;
let child = null;
const stop = () => { stopping = true; void diagnostics.write('supervisor.signal', { pid: process.pid }); child?.kill(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

let restartCount = 0;
let lastAgentExit = null;
try {
  while (!stopping) {
    const settings = await config();
    if (!settings.enabled) break;
    if (typeof settings.monitorUrl !== 'string' || !/^https:\/\//.test(settings.monitorUrl)) throw new Error('V4_MONITOR_URL_REQUIRED');
    const script = path.join(root, 'extensions', 'ai-runner-v4', 'client', 'pc-agent.mjs');
    let lastHealth = Date.now();
    let latestCloudRequests = null;
    const openAiAuth = settings.mock ? { ok: false, source: 'mock' } : await loadOpenAiAuth({ installRoot: root, env: process.env });
    const openAiStatus = publicAuthView(openAiAuth, process.env);
    await diagnostics.write('agent.config', {
      configured: Boolean(openAiStatus.configured),
      authSource: String(openAiStatus.source || 'none'),
      mock: Boolean(settings.mock),
      channel: String(settings.updateChannel || 'stable'),
    });
    const childEnv = buildAgentChildEnv(process.env, {
      mock: Boolean(settings.mock),
      auth: openAiAuth,
      extra: {
        MCP_V2_HYBRID_CORE: '0',
        LINSUMI_MCP_ROOT: root,
        LINSUMI_MONITOR_URL: settings.monitorUrl,
        LINSUMI_UPDATE_CHANNEL: settings.updateChannel || 'stable',
        LINSUMI_RUNNER_DATA_DIR: path.join(dir, 'runner'),
        LINSUMI_CODEX_HOME: path.join(root, 'runtime', 'codex-home'),
        LINSUMI_CODEX_WORKSPACE: path.join(root, 'runtime', 'codex-workspace'),
        LINSUMI_V4_LIBRARY_DIR: path.join(root, 'runtime', 'library-runtime'),
        LINSUMI_RUNNER_MOCK_CODEX: settings.mock ? '1' : '0',
      },
    });
    child = spawn(process.execPath, [script, ...(settings.mock ? ['--mock'] : [])], {
      cwd: root,
      windowsHide: true,
      // Never collect stdout (may contain AI output). Only bounded, sanitized stderr.
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: childEnv,
    });
    const startedAt = Date.now();
    let lastAgentStage = 'spawn';
    let childFinished = false;
    await diagnostics.write('agent.spawn', { pid: child.pid || null, restartCount });
    if (child.stderr) captureAgentStderr(child.stderr, diagnostics, child.pid || null);
    child.on('message', message => {
      if (message?.kind === 'health') {
        lastHealth = Date.now();
        if (message.cloudRequests) {
          const oldConnected = latestCloudRequests?.websocketConnected;
          latestCloudRequests = message.cloudRequests;
          if (oldConnected !== latestCloudRequests.websocketConnected)
            void diagnostics.write('agent.websocket', {
              pid: child?.pid || null,
              connected: Boolean(latestCloudRequests.websocketConnected),
              lastEventKind: String(latestCloudRequests.wsLastEvent?.kind || 'none'),
            });
        }
      } else if (message?.kind === 'diagnostic' && typeof message.stage === 'string') {
        lastAgentStage = message.stage.slice(0, 64);
        void diagnostics.write('agent.stage', {
          pid: child?.pid || null,
          stage: lastAgentStage,
          code: String(message.code || 'none'),
        });
      }
    });
    const exited = new Promise(resolve => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
      child.once('error', error => {
        void diagnostics.write('agent.spawn_error', { code: String(error.code || error.name) });
        resolve({ code: null, signal: 'spawn_error' });
      });
    });
    void exited.then(() => { childFinished = true; });
    while (!stopping && !childFinished) {
      await fs.writeFile(healthFile, JSON.stringify({
        supervisorPid: process.pid, agentPid: child.pid, at: new Date().toISOString(),
        healthy: Date.now() - lastHealth < 90_000, cloudRequests: latestCloudRequests,
        openAiConfigured: openAiStatus.configured, openAiSource: openAiStatus.source,
        lastAgentStage, lastAgentExit, restartCount,
      }), { mode: 0o600 });
      await Promise.race([exited, sleep(5000)]);
      if (!childFinished && (!(await config()).enabled || Date.now() - lastHealth > 90_000)) {
        await diagnostics.write('agent.watchdog_stop', { pid: child.pid, lastAgentStage });
        child.kill();
        break;
      }
    }
    const exit = await exited;
    lastAgentExit = { at: new Date().toISOString(), code: exit.code, signal: exit.signal, stage: lastAgentStage };
    await diagnostics.write('agent.exit', {
      pid: child.pid || null, code: exit.code, signal: String(exit.signal || 'none'),
      stage: lastAgentStage, uptimeMs: Date.now() - startedAt, restartCount,
    });
    child = null;
    if (!stopping) {
      restartCount += 1;
      // Persistent configuration/ACL errors must not respawn hundreds of
      // children per hour. A healthy long-running child resets the backoff.
      const delayMs = Date.now() - startedAt >= 180000
        ? 3000 : Math.min(60000, 3000 * 2 ** Math.min(restartCount - 1, 6));
      if(Date.now() - startedAt >= 180000)restartCount=0;
      await diagnostics.write('agent.restart_scheduled', { restartCount, delayMs });
      await sleep(delayMs);
    }
  }
} catch (error) {
  await diagnostics.write('supervisor.fatal', {
    code: String(error?.code || error?.name || 'error'),
  });
  throw error;
} finally {
  child?.kill();
  await release();
  await fs.unlink(healthFile).catch(() => {});
  await diagnostics.write('supervisor.stop', { pid: process.pid });
  await diagnostics.flush();
}
