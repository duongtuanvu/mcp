import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO_ROOT, resolveLinsumiRoot } from './paths.mjs';

export async function guiAgentState(installRoot = resolveLinsumiRoot()) {
  const stateFile = path.join(installRoot, 'runtime', 'gui-agent', 'gui-agent.json');
  if (!fs.existsSync(stateFile)) {
    return { online: false, reason: 'NO_GUI_STATE_FILE', stateFile };
  }
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const r = await fetch(`http://127.0.0.1:${state.port}/tools`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${state.secret}`,
        'content-type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return { online: false, reason: `HTTP_${r.status}`, port: state.port };
    const body = await r.json();
    const hasDesktop = body.tools?.some((t) => /^desktop__/.test(t.name));
    return { online: true, port: state.port, hasDesktop, toolCount: body.tools?.length || 0 };
  } catch (error) {
    return { online: false, reason: String(error.message || error) };
  }
}

export function tryLaunchGuiAgent(installRoot = REPO_ROOT) {
  const script = path.join(installRoot, 'extensions', 'hybrid', 'gui-agent.mjs');
  if (!fs.existsSync(script)) return null;
  const child = spawn(process.execPath, [script], {
    cwd: installRoot,
    env: { ...process.env, MCP_V2_ROOT: installRoot },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return child.pid;
}
