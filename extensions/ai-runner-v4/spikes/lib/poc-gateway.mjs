import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { REPO_ROOT } from './paths.mjs';
import { gatewayMcpUrl, initializeMcpSession, mcpJsonRpc } from '../../lib/gateway.mjs';

const POC_GATEWAY_DIR = process.env.LINSUMI_POC_GATEWAY_DIR
  || (process.platform === 'win32'
    ? path.win32.join('C:', 'LinSuMi-Test', 'codex-poc-gateway')
    : path.join(process.env.TMPDIR || '/tmp', 'LinSuMi-Test', 'codex-poc-gateway'));
const DEFAULT_POC_PORT = 8392;

export async function canUseGateway(port, token) {
  try {
    const init = await mcpJsonRpc({
      port,
      token,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        clientInfo: { name: 'poc-probe', version: '0.1.0' },
        capabilities: {},
      },
    });
    return init.status === 200;
  } catch {
    return false;
  }
}

export async function startPocGateway(port = DEFAULT_POC_PORT) {
  await fsp.mkdir(POC_GATEWAY_DIR, { recursive: true });
  const tokenFile = path.join(POC_GATEWAY_DIR, 'gateway-token');
  if (!fs.existsSync(tokenFile)) {
    await fsp.writeFile(tokenFile, `${randomBytes(32).toString('base64url')}\n`, { mode: 0o600 });
  }
  const token = (await fsp.readFile(tokenFile, 'utf8')).trim();
  const env = {
    ...process.env,
    MCP_GATEWAY_TEST_MODE: '1',
    MCP_GATEWAY_PORT: String(port),
    MCP_GATEWAY_TOKEN_FILE: tokenFile,
    MCP_V2_HYBRID_CORE: process.env.MCP_V2_HYBRID_CORE || '1',
  };
  const serverPath = path.join(REPO_ROOT, 'mcp-gateway', 'server.mjs');
  const child = spawn(process.execPath, [serverPath], {
    cwd: REPO_ROOT,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    try {
      const health = await fetch(`http://127.0.0.1:${port}/health`);
      if (health.ok && (await health.json()).ready) {
        return { port, token, tokenFile, pid: child.pid, child, mcpUrl: gatewayMcpUrl(port) };
      }
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error(`POC_GATEWAY_START_TIMEOUT:${stderr.slice(0, 400)}`);
}

export async function stopPocGateway(handle) {
  if (!handle?.child || handle.child.killed) return;
  handle.child.kill();
  await new Promise((r) => setTimeout(r, 500));
}

export async function resolveWorkingGateway({ linsumiRoot, readToken }) {
  const prodPort = 8386;
  let prodToken;
  try {
    prodToken = await readToken(linsumiRoot);
    if (await canUseGateway(prodPort, prodToken)) {
      return {
        source: 'production',
        port: prodPort,
        token: prodToken,
        mcpUrl: gatewayMcpUrl(prodPort),
        handle: null,
      };
    }
  } catch {
    // fall through
  }

  const pocTokenFile = path.join(POC_GATEWAY_DIR, 'gateway-token');
  if (fs.existsSync(pocTokenFile)) {
    const existingToken = (await fsp.readFile(pocTokenFile, 'utf8')).trim();
    if (await canUseGateway(DEFAULT_POC_PORT, existingToken)) {
      return {
        source: 'poc-isolated',
        port: DEFAULT_POC_PORT,
        token: existingToken,
        mcpUrl: gatewayMcpUrl(DEFAULT_POC_PORT),
        handle: null,
        note: prodToken
          ? 'Production gateway on 8386 rejected install token; reusing POC gateway on 8392.'
          : 'Reusing POC gateway on 8392.',
      };
    }
  }
  const poc = await startPocGateway(DEFAULT_POC_PORT);
  await initializeMcpSession(poc.port, poc.token, 'poc-verify');
  return {
    source: 'poc-isolated',
    port: poc.port,
    token: poc.token,
    mcpUrl: poc.mcpUrl,
    handle: poc,
    note: prodToken
      ? 'Production gateway on 8386 rejected install token; using isolated POC gateway on 8392 from repo checkout.'
      : 'Using isolated POC gateway on 8392 from repo checkout.',
  };
}
