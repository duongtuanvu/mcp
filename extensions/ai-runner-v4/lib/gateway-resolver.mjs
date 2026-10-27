import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8386;

export function resolveInstallRoot() {
  return process.env.LINSUMI_MCP_ROOT || 'D:\\mcp';
}

export function resolveGatewayPort(root = resolveInstallRoot()) {
  const portFile = path.join(root, 'mcp-gateway', 'gateway-port.json');
  if (fs.existsSync(portFile)) {
    const cfg = JSON.parse(fs.readFileSync(portFile, 'utf8'));
    if (Number.isInteger(cfg?.port)) return cfg.port;
  }
  const envPort = Number(process.env.LINSUMI_MCP_GATEWAY_PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;
  return DEFAULT_PORT;
}

export async function readGatewayToken(root = resolveInstallRoot()) {
  const override = process.env.LINSUMI_MCP_GATEWAY_TOKEN_FILE;
  const tokenFile = override || path.join(root, 'mcp-gateway', 'secrets', 'gateway-token');
  const raw = (await fsp.readFile(tokenFile, 'utf8')).trim();
  if (raw.length < 32) throw new Error('GATEWAY_TOKEN_TOO_SHORT');
  return raw;
}

export function gatewayMcpUrl(port) {
  return `http://${HOST}:${port}/mcp`;
}

export async function probeGatewayAuth(port, token) {
  const body = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      clientInfo: { name: 'runner-probe', version: '1.0.0' },
      capabilities: {},
    },
  };
  const res = await fetch(gatewayMcpUrl(port), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(body),
  });
  return { ok: res.status === 200, status: res.status };
}
