// Per-user V4 supervisor. Keeps one PC Agent alive without touching V2 Core.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildAgentChildEnv, loadOpenAiAuth, publicAuthView } from '../ai-runner-v4/lib/openai-auth.mjs';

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

if (!(await config()).enabled) process.exit(0);
if (!await acquire()) process.exit(0);

let stopping = false;
let child = null;
const stop = () => { stopping = true; child?.kill(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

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
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: childEnv,
    });
    child.on('message', message => {
      if (message?.kind === 'health') {
        lastHealth = Date.now();
        if (message.cloudRequests) latestCloudRequests = message.cloudRequests;
      }
    });
    const exited = new Promise(resolve => child.once('exit', resolve));
    while (!stopping && child.exitCode === null) {
      await fs.writeFile(healthFile, JSON.stringify({ supervisorPid: process.pid, agentPid: child.pid, at: new Date().toISOString(), healthy: Date.now() - lastHealth < 90_000, cloudRequests: latestCloudRequests, openAiConfigured: openAiStatus.configured, openAiSource: openAiStatus.source }), { mode: 0o600 });
      await Promise.race([exited, sleep(5000)]);
      if (!(await config()).enabled || Date.now() - lastHealth > 90_000) { child.kill(); break; }
    }
    await exited;
    child = null;
    if (!stopping) await sleep(3000);
  }
} finally {
  child?.kill();
  await release();
  await fs.unlink(healthFile).catch(() => {});
}
