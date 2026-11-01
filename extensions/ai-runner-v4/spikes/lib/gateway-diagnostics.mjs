import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { gatewayPortForRoot, gatewayMcpUrl, mcpJsonRpc, readGatewayToken } from '../../lib/gateway.mjs';

async function probeMcp(port, token) {
  try {
    const init = await mcpJsonRpc({
      port,
      token,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        clientInfo: { name: 'gateway-diag', version: '0.1.0' },
        capabilities: {},
      },
    });
    return { httpStatus: init.status, ok: init.status === 200, sessionId: init.sessionId || null };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

async function health(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return { ok: false, httpStatus: r.status };
    const body = await r.json();
    return { ok: true, httpStatus: r.status, ready: body?.ready, body };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

export async function diagnoseGatewayAuth(linsumiRoot) {
  const portFromFile = gatewayPortForRoot(linsumiRoot);
  const tokenPath = process.env.LINSUMI_MCP_GATEWAY_TOKEN_FILE
    || path.join(linsumiRoot, 'mcp-gateway', 'secrets', 'gateway-token');
  const portPath = path.join(linsumiRoot, 'mcp-gateway', 'gateway-port.json');

  let tokenReadable = false;
  let tokenLength = 0;
  let tokenError = null;
  try {
    const token = await readGatewayToken(linsumiRoot);
    tokenReadable = true;
    tokenLength = token.length;
  } catch (error) {
    tokenError = String(error.message || error);
  }

  const probes = [];
  for (const port of [8386, portFromFile, 8392].filter((p, i, a) => a.indexOf(p) === i)) {
    let token = null;
    if (port === 8392) {
      const pocFile = process.env.LINSUMI_POC_GATEWAY_DIR
        ? path.join(process.env.LINSUMI_POC_GATEWAY_DIR, 'gateway-token')
        : (process.platform === 'win32'
          ? path.win32.join('C:', 'LinSuMi-Test', 'codex-poc-gateway', 'gateway-token')
          : path.join(process.env.TMPDIR || '/tmp', 'LinSuMi-Test', 'codex-poc-gateway', 'gateway-token'));
      if (fs.existsSync(pocFile)) {
        token = (await fsp.readFile(pocFile, 'utf8')).trim();
      }
    } else if (tokenReadable) {
      token = await readGatewayToken(linsumiRoot);
    }
    const h = await health(port);
    const mcp = token ? await probeMcp(port, token) : { ok: false, skipped: true, reason: 'no_token' };
    probes.push({
      port,
      mcpUrl: gatewayMcpUrl(port),
      health: h,
      mcp,
      tokenSource: port === 8392 ? 'codex-poc-gateway' : tokenPath,
      tokenLength: token ? token.length : 0,
    });
  }

  const prod = probes.find((p) => p.port === 8386);
  const mismatchLikely = prod && prod.health.ok && prod.mcp.httpStatus === 401;

  return {
    linsumiRoot,
    portFromFile,
    portFileExists: fs.existsSync(portPath),
    tokenPath,
    tokenReadable,
    tokenLength,
    tokenError,
    probes,
    analysis: mismatchLikely
      ? 'HTTP listener on 8386 is up but rejected the install-root gateway-token (401). Typical causes: stale token file, different install root than the running service, or production gateway was re-keyed without updating secrets on disk. Use isolated POC 8392 for dev; do not reset production credentials without ops approval.'
      : prod && !prod.health.ok
        ? 'No healthy listener on default production port 8386.'
        : null,
  };
}
