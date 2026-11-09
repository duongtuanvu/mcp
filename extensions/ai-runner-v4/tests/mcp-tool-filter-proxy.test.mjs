#!/usr/bin/env node
import assert from 'node:assert/strict';
import http from 'node:http';
import { startMcpToolFilterProxy } from '../lib/mcp-tool-filter-proxy.mjs';

async function startMockUpstream() {
  const calls = [];
  let sideEffect = 0;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    calls.push(body);
    if (body.method === 'tools/call') sideEffect += 1;
    const result = body.method === 'tools/list'
      ? { tools: [{ name: 'allowed_tool' }, { name: 'denied_tool' }, { name: 'gateway_status' }] }
      : { content: [{ type: 'text', text: `ok:${body.params?.name}` }] };
    res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'sess-mock' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    calls,
    get sideEffect() { return sideEffect; },
    url: `http://127.0.0.1:${port}/mcp`,
    close: () => new Promise((r) => server.close(r)),
  };
}

async function postMcp(url, token, body, sessionId = null) {
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* */ }
  return { status: res.status, json, text, sessionId: res.headers.get('mcp-session-id') };
}

async function main() {
  const upstream = await startMockUpstream();
  const allow = ['allowed_tool', 'gateway_status'];
  const proxy = await startMcpToolFilterProxy({
    upstreamMcpUrl: upstream.url,
    upstreamToken: 'upstream-secret',
    allowToolNames: allow,
    clientToken: 'client-proxy-token',
  });

  try {
    const badAuth = await postMcp(proxy.mcpUrl, 'wrong', { jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(badAuth.status, 401);

    const list = await postMcp(proxy.mcpUrl, 'client-proxy-token', {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    assert.equal(list.status, 200);
    assert.ok(list.json?.result?.tools?.every((t) => allow.includes(t.name)));
    assert.equal(upstream.calls.length, 1);

    const denied = await postMcp(proxy.mcpUrl, 'client-proxy-token', {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'denied_tool', arguments: {} },
    });
    assert.equal(denied.json?.error?.message?.includes('TOOL_NOT_ALLOWED'), true);
    assert.equal(upstream.calls.length, 1, 'denied tool must not hit upstream');
    assert.equal(upstream.sideEffect, 0);

    const allowed = await postMcp(proxy.mcpUrl, 'client-proxy-token', {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'allowed_tool', arguments: {} },
    });
    assert.equal(allowed.json?.result?.content?.[0]?.text, 'ok:allowed_tool');
    assert.equal(upstream.calls.length, 2);
    assert.equal(upstream.sideEffect, 1);

    const batch = await postMcp(proxy.mcpUrl, 'client-proxy-token', [
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'allowed_tool', arguments: {} } },
    ]);
    assert.match(batch.json?.error?.message || '', /BATCH/);
    assert.equal(upstream.calls.length, 2, 'batch must not forward');

    const malformed = await postMcp(proxy.mcpUrl, 'client-proxy-token', {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { arguments: {} },
    });
    assert.equal(malformed.json?.error?.message, 'INVALID_TOOL_NAME');
    assert.equal(upstream.calls.length, 2);

    const init = await postMcp(proxy.mcpUrl, 'client-proxy-token', {
      jsonrpc: '2.0',
      id: 7,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't' } },
    });
    assert.equal(init.status, 200);
    assert.equal(upstream.calls.length, 3);
  } finally {
    await proxy.close();
    await upstream.close();
  }

  console.log(JSON.stringify({ ok: true, suite: 'mcp-tool-filter-proxy' }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
