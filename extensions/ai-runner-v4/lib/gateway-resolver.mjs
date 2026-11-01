import { gatewayMcpUrl, gatewayPortForRoot, readGatewayToken as readToken } from './gateway.mjs';
export { gatewayMcpUrl };

export function resolveInstallRoot() {
  return process.env.LINSUMI_MCP_ROOT || 'D:\\mcp';
}

export function resolveGatewayPort(root = resolveInstallRoot()) {
  const envPort = Number(process.env.LINSUMI_MCP_GATEWAY_PORT);
  return gatewayPortForRoot(root, Number.isInteger(envPort) && envPort > 0 ? envPort : undefined);
}

// Preserve the runner's historical default root while sharing token validation.
export async function readGatewayToken(root = resolveInstallRoot()) {
  return readToken(root);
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
