import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { resolveLinsumiRoot } from './runtime-paths.mjs';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8386;

export function gatewayPortForRoot(root = resolveLinsumiRoot(), fallback = DEFAULT_PORT) {
  const portFile = path.join(root, 'mcp-gateway', 'gateway-port.json');
  if (fs.existsSync(portFile)) {
    const cfg = JSON.parse(fs.readFileSync(portFile, 'utf8'));
    if (Number.isInteger(cfg?.port)) return cfg.port;
  }
  return fallback;
}

export async function readGatewayToken(root = resolveLinsumiRoot()) {
  const override = process.env.LINSUMI_MCP_GATEWAY_TOKEN_FILE;
  const tokenFile = override || path.join(root, 'mcp-gateway', 'secrets', 'gateway-token');
  const raw = (await fsp.readFile(tokenFile, 'utf8')).trim();
  if (raw.length < 32) throw new Error('GATEWAY_TOKEN_TOO_SHORT');
  return raw;
}

export function gatewayMcpUrl(port) {
  return `http://${HOST}:${port}/mcp`;
}

export async function mcpJsonRpc({
  port,
  token,
  method,
  params = {},
  sessionId = null,
  id = 1,
}) {
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;

  const body = { jsonrpc: '2.0', id, method, params };
  const response = await fetch(gatewayMcpUrl(port), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (response.status === 202) {
    return { status: 202, sessionId: sessionId || response.headers.get('mcp-session-id'), result: null };
  }

  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text.slice(0, 500) };
  }
  const sid = response.headers.get('mcp-session-id') || sessionId;
  return { status: response.status, sessionId: sid, body: parsed };
}

export async function initializeMcpSession(port, token, clientName = 'codex-poc-v4') {
  const init = await mcpJsonRpc({
    port,
    token,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      clientInfo: { name: clientName, version: '0.1.0' },
      capabilities: {},
    },
  });
  if (init.status !== 200 || !init.sessionId) {
    throw new Error(`MCP_INIT_FAILED:${init.status}`);
  }
  await mcpJsonRpc({
    port,
    token,
    sessionId: init.sessionId,
    method: 'notifications/initialized',
    params: {},
    id: null,
  }).catch(() => {});
  return init.sessionId;
}

export async function listMcpTools(port, token, sessionId) {
  const list = await mcpJsonRpc({
    port,
    token,
    sessionId,
    method: 'tools/list',
    params: {},
    id: 2,
  });
  if (list.status !== 200) throw new Error(`TOOLS_LIST_HTTP_${list.status}`);
  const tools = list.body?.result?.tools;
  if (!Array.isArray(tools)) throw new Error('TOOLS_LIST_BAD_PAYLOAD');
  return tools.map((t) => t.name).sort();
}
