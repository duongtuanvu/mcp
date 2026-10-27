import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const DEFAULT_MAX_BODY = Number(process.env.LINSUMI_MCP_PROXY_MAX_BODY || 256 * 1024);
const DEFAULT_MAX_RESPONSE = Number(process.env.LINSUMI_MCP_PROXY_MAX_RESPONSE || 2 * 1024 * 1024);
const DEFAULT_UPSTREAM_TIMEOUT_MS = Number(process.env.LINSUMI_MCP_PROXY_TIMEOUT_MS || 120_000);
const MAX_TOOL_RESULT_CHARS = Number(process.env.LINSUMI_MCP_MAX_TOOL_RESULT_CHARS || 12_000);

function safeEqualToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function jsonRpcError(id, code, message) {
  return JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
}

function truncateToolListPayload(result, allowSet) {
  if (!result?.tools || !Array.isArray(result.tools)) return result;
  const tools = result.tools.filter((t) => t?.name && allowSet.has(t.name));
  return { ...result, tools };
}

function truncateCallResult(result) {
  if (!result?.content || !Array.isArray(result.content)) return result;
  const content = result.content.map((block) => {
    if (block.type !== 'text' || typeof block.text !== 'string') return block;
    if (block.text.length <= MAX_TOOL_RESULT_CHARS) return block;
    return {
      ...block,
      text: `${block.text.slice(0, MAX_TOOL_RESULT_CHARS)}\n…[truncated by LinSuMi MCP filter proxy]`,
    };
  });
  return { ...result, content };
}

function extractToolCallName(message) {
  if (!message || typeof message !== 'object') return null;
  if (message.method !== 'tools/call') return null;
  const name = message.params?.name;
  return typeof name === 'string' && name.length > 0 ? name : null;
}

/**
 * Local loopback MCP proxy: enforces allowlist before upstream `tools/call`.
 * Requires Bearer clientToken (not the upstream gateway secret).
 */
export async function startMcpToolFilterProxy({
  upstreamMcpUrl,
  upstreamToken,
  allowToolNames,
  host = '127.0.0.1',
  clientToken = randomBytes(32).toString('base64url'),
  maxBodyBytes = DEFAULT_MAX_BODY,
  maxResponseBytes = DEFAULT_MAX_RESPONSE,
  upstreamTimeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS,
}) {
  if (!upstreamMcpUrl || !upstreamToken) {
    throw new Error('MCP_FILTER_PROXY_MISCONFIGURED');
  }
  if (!allowToolNames?.length) {
    throw new Error('MCP_FILTER_ALLOWLIST_EMPTY');
  }
  const allowSet = new Set(allowToolNames);
  const stats = {
    upstreamRequests: 0,
    deniedToolCalls: 0,
    allowedToolCalls: 0,
  };

  async function forwardUpstream(bodyRaw, incomingHeaders) {
    stats.upstreamRequests += 1;
    const headers = {
      Authorization: `Bearer ${upstreamToken}`,
      'Content-Type': 'application/json',
      Accept: incomingHeaders.accept || 'application/json, text/event-stream',
    };
    const sid = incomingHeaders['mcp-session-id'];
    if (sid) headers['Mcp-Session-Id'] = sid;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), upstreamTimeoutMs);
    try {
      const upstream = await fetch(upstreamMcpUrl, {
        method: 'POST',
        headers,
        body: bodyRaw,
        signal: controller.signal,
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > maxResponseBytes) {
        throw new Error('UPSTREAM_RESPONSE_TOO_LARGE');
      }
      return {
        status: upstream.status,
        text: buf.toString('utf8'),
        sessionId: upstream.headers.get('mcp-session-id') || sid,
        contentType: upstream.headers.get('content-type') || 'application/json',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/mcp') {
        res.writeHead(404);
        res.end();
        return;
      }

      const auth = req.headers.authorization || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!safeEqualToken(token, clientToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(jsonRpcError(null, -32001, 'PROXY_UNAUTHORIZED'));
        return;
      }

      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > maxBodyBytes) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(jsonRpcError(null, -32600, 'REQUEST_TOO_LARGE'));
          return;
        }
        chunks.push(chunk);
      }
      const bodyRaw = Buffer.concat(chunks).toString('utf8');
      let message;
      try {
        message = JSON.parse(bodyRaw);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(jsonRpcError(null, -32700, 'PARSE_ERROR'));
        return;
      }

      if (Array.isArray(message)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(jsonRpcError(null, -32600, 'BATCH_REQUESTS_NOT_SUPPORTED'));
        return;
      }

      const method = message?.method;
      const resHeadersBase = { 'Content-Type': 'application/json' };

      if (method === 'tools/call') {
        const name = extractToolCallName(message);
        if (!name) {
          res.writeHead(200, resHeadersBase);
          res.end(jsonRpcError(message.id, -32602, 'INVALID_TOOL_NAME'));
          return;
        }
        if (!allowSet.has(name)) {
          stats.deniedToolCalls += 1;
          res.writeHead(200, resHeadersBase);
          res.end(jsonRpcError(message.id, -32602, `TOOL_NOT_ALLOWED_BY_PROFILE:${name}`));
          return;
        }
        stats.allowedToolCalls += 1;
      }

      let upstream;
      try {
        upstream = await forwardUpstream(bodyRaw, req.headers);
      } catch (error) {
        const msg = error.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE';
        res.writeHead(502, resHeadersBase);
        res.end(jsonRpcError(message?.id ?? null, -32002, msg));
        return;
      }

      const resHeaders = {
        'Content-Type': upstream.contentType,
      };
      if (upstream.sessionId) resHeaders['Mcp-Session-Id'] = upstream.sessionId;

      if (upstream.status !== 200) {
        res.writeHead(upstream.status, resHeaders);
        res.end(upstream.text);
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(upstream.text);
      } catch {
        res.writeHead(200, resHeaders);
        res.end(upstream.text);
        return;
      }

      if (method === 'tools/list' && parsed?.result) {
        parsed.result = truncateToolListPayload(parsed.result, allowSet);
      } else if (method === 'tools/call' && parsed?.result) {
        parsed.result = truncateCallResult(parsed.result);
      }

      res.writeHead(200, resHeaders);
      res.end(JSON.stringify(parsed));
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(jsonRpcError(null, -32603, 'PROXY_INTERNAL_ERROR'));
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });
  const port = server.address().port;
  return {
    port,
    mcpUrl: `http://${host}:${port}/mcp`,
    clientToken,
    stats,
    getStats: () => ({ ...stats }),
    close: () => new Promise((resolve) => server.close(() => resolve())),
    allowCount: allowSet.size,
  };
}
