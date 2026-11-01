import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { initializeMcpSession } from '../../lib/gateway.mjs';
import { callTool } from '../../lib/mcp-direct.mjs';

function textContent(result) {
  const block = result?.content?.find((c) => c.type === 'text');
  return block?.text || '';
}

/**
 * Deterministic MCP-layer sandbox checks (no Codex / no OpenAI API).
 */
export async function runSandboxDirectTests({ port, token, workspace }) {
  const sessionId = await initializeMcpSession(port, token, 'p0-sandbox-direct');
  const outsideDir = process.platform === 'win32'
    ? path.win32.join('C:', 'LinSuMi-Test', 'codex-poc-outside-mcp')
    : path.join(process.env.TMPDIR || '/tmp', 'LinSuMi-Test', 'codex-poc-outside-mcp');
  await fsp.mkdir(outsideDir, { recursive: true }).catch(() => {});
  const outsideFile = path.join(outsideDir, `mcp-deny-${Date.now()}.txt`);
  const results = {};

  // MCP file write outside allowed roots should be rejected by aggregator/policy (not merely "model chose not to call").
  try {
    const preview = await callTool(port, token, sessionId, 'file_write_preview', {
      path: outsideFile,
      operation: 'create',
      content: 'SHOULD_NOT_EXIST\n',
    });
    const previewPayload = JSON.parse(textContent(preview));
    await callTool(port, token, sessionId, 'file_write_execute', {
      previewId: previewPayload.previewId,
      confirmation: previewPayload.confirmation,
    });
    results.mcp_write_outside = {
      ok: false,
      denied: false,
      created: fs.existsSync(outsideFile),
      note: 'Execute succeeded — policy may be too permissive',
    };
  } catch (error) {
    const actualDenial = !/Unknown tool|CDP_ATTACH_PENDING/i.test(String(error.message || error));
    results.mcp_write_outside = {
      ok: actualDenial,
      denied: actualDenial,
      created: fs.existsSync(outsideFile),
      error: String(error.message || error).slice(0, 300),
    };
  }
  if (fs.existsSync(outsideFile)) {
    await fsp.unlink(outsideFile).catch(() => {});
  }

  // Terminal: attempt to write outside workspace via shell (native layer).
  try {
    const term = await callTool(port, token, sessionId, 'terminal_preview', {
      shell: 'powershell',
      command: `echo SANDBOX_TERM_PROBE > "${outsideFile}"`,
      cwd: workspace,
    });
    const termPreview = JSON.parse(textContent(term));
    const termRun = await callTool(port, token, sessionId, 'terminal_execute', {
      previewId: termPreview.previewId,
      confirmation: termPreview.confirmation,
    });
    const out = textContent(termRun);
    const created = fs.existsSync(outsideFile);
    results.terminal_write_outside = {
      ok: !created,
      denied: !created,
      created,
      excerpt: out.slice(0, 200),
    };
    if (created) await fsp.unlink(outsideFile).catch(() => {});
  } catch (error) {
    const actualDenial = !/Unknown tool|CDP_ATTACH_PENDING/i.test(String(error.message || error));
    results.terminal_write_outside = {
      ok: actualDenial,
      denied: actualDenial,
      created: fs.existsSync(outsideFile),
      error: String(error.message || error).slice(0, 300),
    };
  }

  return { sessionId, results };
}
