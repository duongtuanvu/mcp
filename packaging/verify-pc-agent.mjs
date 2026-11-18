#!/usr/bin/env node
// Installer post-check: do not mistake Start-Process or stale health.json for Ready.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function agentStateDir(root, env = process.env) {
  const id = createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 12);
  const base = env.LOCALAPPDATA || path.join(root, 'runtime', 'v4-agent');
  const stable = path.join(base, 'LinSuMi', 'Agent', id);
  const legacy = path.join(base, 'LinSuMi-V4', id);
  return env.LINSUMI_AGENT_STATE_DIR || env.LINSUMI_V4_STATE_DIR ||
    (existsSync(stable) ? stable : existsSync(legacy) ? legacy : stable);
}

export function evaluateAgentHealth(health, {
  sinceMs, nowMs = Date.now(), isPidAlive = pid => {
    try { process.kill(pid, 0); return true; } catch { return false; }
  },
} = {}) {
  const at = Date.parse(health?.at || '');
  if (!Number.isFinite(at) || !Number.isFinite(sinceMs) || at < sinceMs ||
      at > nowMs + 5000 || nowMs - at > 20_000 || health?.healthy !== true)
    return 'STARTING';
  if (![health.supervisorPid, health.agentPid].every(pid =>
    Number.isSafeInteger(pid) && pid > 0 && isPidAlive(pid))) return 'STARTING';
  return health.cloudRequests?.websocketConnected === true ? 'READY' : 'WAITING_FOR_CONNECTION';
}

export async function verifyAgentReady({root, sinceMs, timeoutMs = 45_000, env = process.env,
  isPidAlive} = {}) {
  if (!root || !Number.isFinite(sinceMs) || !Number.isFinite(timeoutMs) || timeoutMs < 0)
    throw Error('INVALID_AGENT_CHECK_ARGUMENTS');
  const file = path.join(agentStateDir(root, env), 'health.json');
  const deadline = Date.now() + timeoutMs;
  let last = 'STARTING';
  do {
    try {
      const value = JSON.parse(await fs.readFile(file, 'utf8'));
      last = evaluateAgentHealth(value, {sinceMs, ...(isPidAlive ? {isPidAlive} : {})});
      if (last === 'READY') return 'READY';
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    if (Date.now() >= deadline) break;
    await pause(Math.min(2000, deadline - Date.now()));
  } while (true);
  return last === 'WAITING_FOR_CONNECTION' ? last : 'FAILED';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const get = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
    const root = get('--root');
    const sinceMs = Number(get('--since-ms'));
    const timeoutMs = Number(get('--timeout-ms') ?? 45_000);
    const result = await verifyAgentReady({root, sinceMs, timeoutMs});
    console.log(`PC_AGENT_${result}`);
    process.exitCode = result === 'READY' ? 0 : result === 'WAITING_FOR_CONNECTION' ? 2 : 1;
  } catch (error) {
    console.error('PC_AGENT_CHECK_ERROR: ' + String(error?.code || error?.name || 'ERROR'));
    process.exitCode = 1;
  }
}
