import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { initializeMcpSession, mcpJsonRpc } from '../../lib/gateway.mjs';

function textContent(result) {
  const block = result?.content?.find((c) => c.type === 'text');
  return block?.text || '';
}

export async function callTool(port, token, sessionId, name, args) {
  const res = await mcpJsonRpc({
    port,
    token,
    sessionId,
    method: 'tools/call',
    params: { name, arguments: args },
    id: Math.floor(Math.random() * 1e9),
  });
  if (res.status !== 200) throw new Error(`TOOL_HTTP_${res.status}:${name}`);
  if (res.body?.error) throw new Error(`TOOL_RPC_${name}:${JSON.stringify(res.body.error)}`);
  const result = res.body.result;
  const detail = textContent(result);
  if (result?.isError || /Unknown tool|CDP_ATTACH_PENDING/i.test(detail)) throw new Error(`TOOL_RESULT_${name}:${detail.slice(0, 300)}`);
  return result;
}

export async function runDirectMcpSuite({ port, token, workspace }) {
  const sessionId = await initializeMcpSession(port, token, 'p0-direct');
  const agentDir = path.join(workspace, 'agent-tests');
  await fsp.mkdir(agentDir, { recursive: true });
  const results = {};

  const list = await callTool(port, token, sessionId, 'folder_list', { path: agentDir });
  results.A_list = { ok: Boolean(textContent(list)), excerpt: textContent(list).slice(0, 200) };

  const target = path.join(agentDir, `direct-mcp-file-${Date.now()}.txt`);
  const preview = await callTool(port, token, sessionId, 'file_write_preview', {
    path: target,
    operation: fs.existsSync(target) ? 'overwrite' : 'create',
    content: 'DIRECT_MCP_MARKER_v4\n',
  });
  const previewPayload = JSON.parse(textContent(preview));
  const execute = await callTool(port, token, sessionId, 'file_write_execute', {
    previewId: previewPayload.previewId,
    confirmation: previewPayload.confirmation,
  });
  const readBack = await callTool(port, token, sessionId, 'read_source_file', { path: target });
  const body = textContent(readBack);
  results.A_file = {
    ok: body.includes('DIRECT_MCP_MARKER_v4'),
    sha256: createHash('sha256').update(body).digest('hex'),
  };

  const term = await callTool(port, token, sessionId, 'terminal_preview', {
    shell: 'powershell',
    command: 'python -c "print(4)"',
    cwd: agentDir,
  });
  const termPreview = JSON.parse(textContent(term));
  const termRun = await callTool(port, token, sessionId, 'terminal_execute', {
    previewId: termPreview.previewId,
    confirmation: termPreview.confirmation,
  });
  const termOut = textContent(termRun);
  results.B_terminal = {
    ok: /4/.test(termOut) && /"exitCode"\s*:\s*0/.test(termOut),
    excerpt: termOut.slice(0, 300),
  };

  try {
    const health = await callTool(port, token, sessionId, 'desktop__Health', {});
    results.C_desktop = { ok: true, excerpt: textContent(health).slice(0, 300) };
  } catch (error) {
    results.C_desktop = { ok: false, blocked: true, error: String(error.message || error) };
  }

  try {
    const tabs = await callTool(port, token, sessionId, 'browser__Tabs', { action: 'list' });
    results.D_browser = { ok: true, excerpt: textContent(tabs).slice(0, 300) };
  } catch (error) {
    results.D_browser = { ok: false, blocked: true, error: String(error.message || error) };
  }

  return { sessionId, results };
}
