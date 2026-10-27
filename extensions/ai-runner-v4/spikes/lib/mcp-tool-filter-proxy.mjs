import http from 'node:http';
import { gatewayMcpUrl } from './gateway.mjs';

const MAX_TOOL_RESULT_CHARS = Number(process.env.LINSUMI_MCP_MAX_TOOL_RESULT_CHARS || 12_000);

function truncateToolListPayload(result, allowSet) {
  if (!result?.tools || !Array.isArray(result.tools)) return result;
  const tools = result.tools.filter((t) => allowSet.has(t.name));
  return { ...result, tools };
}

function truncateCallResult(result) {
  if (!result?.content || !Array.isArray(result.content)) return result;
  const content = result.content.map((block) => {
    if (block.type !== 'text' || typeof block.text !== 'string') return block;
    if (block.text.length <= MAX_TOOL_RESULT_CHARS) return block;
    return {
      ...block,
      text: block.text.slice(0, MAX_TOOL_RESULT_CHARS) + '\n…[truncated by LinSuMi MCP filter proxy]',
    };
  });
  return { ...result, content };
}

/**
 * Local loopback MCP proxy: forwards Streamable HTTP to upstream gateway but filters tools/list and tools/call.
 */
export async function startMcpToolFilterProxy({
  upstreamPort,
  upstreamToken,
  allowToolNames,
  host = '127.0.0.1',
}) {
  const allowSet = new Set(allowToolNames);
  const upstreamUrl = gatewayMcpUrl(upstreamPort);

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyRaw = Buffer.concat(chunks).toString('utf8');
    let message;
    try {
      message = JSON.parse(bodyRaw);
    } catch {
      res.writeHead(400);
      res.end(JSON.stringify({ error: 'invalid_json' }));
      return;
    }

    const headers = {
      Authorization: `Bearer ${upstreamToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    const sid = req.headers['mcp-session-id'];
    if (sid) headers['Mcp-Session-Id'] = sid;

    const upstream = await fetch(upstreamUrl, { method: 'POST', headers, body: bodyRaw });
    const text = await upstream.text();
    const outSid = upstream.headers.get('mcp-session-id') || sid;
    const resHeaders = {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
    };
    if (outSid) resHeaders['Mcp-Session-Id'] = outSid;

    if (upstream.status !== 200) {
      res.writeHead(upstream.status, resHeaders);
      res.end(text);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      res.writeHead(200, resHeaders);
      res.end(text);
      return;
    }

    const method = message?.method;
    if (method === 'tools/list' && parsed?.result) {
      parsed.result = truncateToolListPayload(parsed.result, allowSet);
    } else if (method === 'tools/call') {
      const name = message?.params?.name;
      if (name && !allowSet.has(name)) {
        res.writeHead(200, resHeaders);
        res.end(JSON.stringify({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32602, message: `TOOL_NOT_ALLOWED_BY_PROFILE:${name}` },
        }));
        return;
      }
      if (parsed?.result) parsed.result = truncateCallResult(parsed.result);
    }

    res.writeHead(200, resHeaders);
    res.end(JSON.stringify(parsed));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });
  const port = server.address().port;
  return {
    port,
    mcpUrl: `http://${host}:${port}/mcp`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
    allowCount: allowSet.size,
  };
}
