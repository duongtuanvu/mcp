import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO_ROOT, resolveLinsumiRoot } from './paths.mjs';

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function guiAgentState(installRoot = resolveLinsumiRoot()) {
  const stateFile = path.join(installRoot, 'runtime', 'gui-agent', 'gui-agent.json');
  if (!fs.existsSync(stateFile)) {
    return { online: false, reason: 'NO_GUI_STATE_FILE', stateFile };
  }
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const pidAliveFlag = pidAlive(state.pid);
    const r = await fetch(`http://127.0.0.1:${state.port}/tools`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${state.secret}`,
        'content-type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) {
      return {
        online: false,
        reason: `HTTP_${r.status}`,
        port: state.port,
        pid: state.pid,
        pidAlive: pidAliveFlag,
      };
    }
    const body = await r.json();
    const names = (body.tools || []).map((t) => t.name);
    const hasDesktop = names.some((n) => /^desktop__/.test(n));
    const hasBrowser = names.some((n) => /^browser__/.test(n));
    return {
      online: true,
      port: state.port,
      pid: state.pid,
      pidAlive: pidAliveFlag,
      hasDesktop,
      hasBrowser,
      toolCount: names.length,
      toolPrefixes: [...new Set(names.map((n) => (n.includes('__') ? n.split('__')[0] + '__' : n)))],
    };
  } catch (error) {
    return { online: false, reason: String(error.message || error) };
  }
}

/**
 * Launch hybrid GUI agent only when no healthy agent is already registered (avoid duplicate workers).
 */
export function tryLaunchGuiAgent(installRoot = REPO_ROOT) {
  const script = path.join(installRoot, 'extensions', 'hybrid', 'gui-agent.mjs');
  if (!fs.existsSync(script)) return null;
  const stateFile = path.join(installRoot, 'runtime', 'gui-agent', 'gui-agent.json');
  if (fs.existsSync(stateFile)) {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (pidAlive(state.pid)) return null;
    } catch {
      // stale state — allow launch
    }
  }
  const child = spawn(process.execPath, [script], {
    cwd: installRoot,
    env: { ...process.env, MCP_V2_ROOT: installRoot, MCP_V2_HYBRID_CORE: '0' },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return child.pid;
}

/** Read-only browser bridge preflight via GUI agent (no OpenAI API). */
export async function browserReadinessProbe(installRoot = resolveLinsumiRoot()) {
  const gui = await guiAgentState(installRoot);
  if (!gui.online) return { ready: false, reason: gui.reason || 'GUI_AGENT_OFFLINE', gui };
  if (!gui.hasBrowser) return { ready: false, reason: 'GUI_AGENT_NO_BROWSER_TOOLS', gui };
  return { ready: true, gui, note: 'Browser tools advertised; CDP consent still required for browser__Open on Windows.' };
}
