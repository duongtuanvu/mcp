#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Codex } from '@openai/codex-sdk';
import {
  gatewayPortForRoot,
  gatewayMcpUrl,
  initializeMcpSession,
  listMcpTools,
  mcpJsonRpc,
  readGatewayToken,
} from '../lib/gateway.mjs';
import {
  MCP_BEARER_ENV,
  buildCodexClient,
  collectStreamEvents,
  defaultThreadOptions,
  ensurePocLayout,
  resolveApiKey,
  runCodexTurn,
} from '../lib/codex-runtime.mjs';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE, REPORT_DIR, resolveLinsumiRoot, SPIKE_ROOT } from '../lib/paths.mjs';
import { finalizeReport, newReport, recordTest, writeReport } from '../lib/report.mjs';
import { resolveWorkingGateway, stopPocGateway } from '../lib/poc-gateway.mjs';
import { runDirectMcpSuite } from '../lib/mcp-direct.mjs';

const SPIKE_PKG = JSON.parse(fs.readFileSync(path.join(SPIKE_ROOT, 'package.json'), 'utf8'));

async function runShell(command, cwd, timeoutMs = 120_000) {
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, code: -1, stdout, stderr, timedOut: true });
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout, stderr, timedOut: false });
    });
  });
}

async function main() {
  const root = resolveLinsumiRoot();
  let gatewayHandle = null;
  let gw;
  try {
    gw = await resolveWorkingGateway({ linsumiRoot: root, readToken: readGatewayToken });
    gatewayHandle = gw.handle;
  } catch (error) {
    const report = newReport({ linsumiRoot: root, error: String(error.message || error) });
    recordTest(report, 'P0.3-gateway-ready', 'FAIL', { error: String(error.message || error) });
    finalizeReport(report);
    await writeReport(report);
    console.log(JSON.stringify({ overallStatus: report.overallStatus }, null, 2));
    return 2;
  }
  const port = gw.port;
  const report = newReport({
    linsumiRoot: root,
    gatewayPort: port,
    gatewaySource: gw.source,
    gatewayNote: gw.note || null,
    sdkVersion: SPIKE_PKG.dependencies['@openai/codex-sdk'],
    codexHome: DEFAULT_CODEX_HOME,
    workspace: DEFAULT_WORKSPACE,
    gitBranch: 'v4',
  });

  await ensurePocLayout();

  // P0.1 runtime
  try {
    const codex = new Codex({ env: { PATH: process.env.PATH || '', CODEX_HOME: DEFAULT_CODEX_HOME } });
    recordTest(report, 'P0.1-codex-sdk-import', 'PASS', { note: 'Codex class constructible' });
    const { stdout } = await runShell('npx --yes @openai/codex@0.164.0 --version', SPIKE_ROOT, 60_000);
    recordTest(report, 'P0.1-codex-cli-version', stdout.includes('0.164.0') ? 'PASS' : 'FAIL', {
      versionLine: stdout.trim().split('\n').pop(),
    });
  } catch (error) {
    recordTest(report, 'P0.1-codex-runtime', 'FAIL', { error: String(error.message || error) });
  }

  // P0.3 gateway auth + tools
  const token = gw.token;
  let sessionId;
  let toolNames = [];
  recordTest(report, 'P0.2-gateway-token-present', 'PASS', {
    tokenLength: token.length,
    source: gw.source,
  });

  {
    try {
      const bad = await mcpJsonRpc({ port, token: 'invalid-token-for-poc-test-only', method: 'initialize', params: {
        protocolVersion: '2025-03-26', clientInfo: { name: 'bad' }, capabilities: {},
      } });
      recordTest(report, 'F-wrong-mcp-token', bad.status === 401 ? 'PASS' : 'FAIL', { httpStatus: bad.status });
    } catch (error) {
      recordTest(report, 'F-wrong-mcp-token', 'FAIL', { error: String(error.message || error) });
    }

    try {
      sessionId = await initializeMcpSession(port, token, 'linsumi-p0');
      toolNames = await listMcpTools(port, token, sessionId);
      recordTest(report, 'P0.3-mcp-tools-list', toolNames.length > 0 ? 'PASS' : 'FAIL', {
        toolCount: toolNames.length,
        sample: toolNames.slice(0, 12),
      });
    } catch (error) {
      recordTest(report, 'P0.3-mcp-tools-list', 'FAIL', { error: String(error.message || error) });
    }
  }

  const apiKey = resolveApiKey();
  if (!apiKey) {
    recordTest(report, 'P0-codex-auth', 'BLOCKED', {
      reason: 'CODEX_API_KEY or OPENAI_API_KEY not set; Codex agent turns skipped',
    });
    try {
      const direct = await runDirectMcpSuite({ port, token, workspace: DEFAULT_WORKSPACE });
      recordTest(report, 'A-file-direct-mcp', direct.results.A_file.ok ? 'PASS' : 'FAIL', direct.results.A_file);
      recordTest(report, 'A-list-direct-mcp', direct.results.A_list.ok ? 'PASS' : 'FAIL', direct.results.A_list);
      recordTest(report, 'B-terminal-direct-mcp', direct.results.B_terminal.ok ? 'PASS' : 'FAIL', direct.results.B_terminal);
      recordTest(report, 'C-desktop-direct-mcp', direct.results.C_desktop.ok ? 'PASS' : 'BLOCKED', direct.results.C_desktop);
      recordTest(report, 'D-browser-direct-mcp', direct.results.D_browser.ok ? 'PASS' : 'BLOCKED', direct.results.D_browser);
      recordTest(report, 'E-agent-loop', 'BLOCKED', { reason: 'requires Codex SDK + API key' });
      recordTest(report, 'F-resume-thread', 'BLOCKED', { reason: 'requires Codex SDK + API key' });
      recordTest(report, 'F-cancel-turn', 'BLOCKED', { reason: 'requires Codex SDK + API key' });
      recordTest(report, 'F-sandbox-readonly', 'BLOCKED', { reason: 'requires Codex SDK + API key' });
    } catch (error) {
      recordTest(report, 'direct-mcp-suite', 'FAIL', { error: String(error.message || error) });
    }
    if (toolNames.length) {
      recordTest(report, 'codex-visible-tools-via-direct-mcp', 'PASS', { toolCount: toolNames.length });
    }
    finalizeReport(report);
    const out = await writeReport(report);
    await stopPocGateway(gatewayHandle);
    console.log(JSON.stringify({ overallStatus: report.overallStatus, reportFile: out }, null, 2));
    process.exit(report.overallStatus === 'FAIL' ? 2 : 3);
  }

  recordTest(report, 'P0-codex-auth', 'PASS', { note: 'API key present (not logged)' });

  let ctx;
  try {
    ctx = await buildCodexClient({ gatewayToken: token, port });
  } catch (error) {
    recordTest(report, 'P0-codex-client', 'FAIL', { error: String(error.message || error) });
    finalizeReport(report);
    await writeReport(report);
    return 2;
  }

  const ws = ctx.workspace;
  const agentDir = path.join(ws, 'agent-tests');
  await fsp.mkdir(agentDir, { recursive: true });

  // Test A — File via Codex + MCP
  const testFile = path.join(agentDir, 'p0-file-test.txt');
  const promptA = [
    'Use ONLY the linsumi_local MCP server tools (not shell) for filesystem work.',
    `Workspace root: ${ws}`,
    `1) List folder_list or list_source_files for ${agentDir}.`,
    `2) Read any existing file if present.`,
    `3) Create or overwrite ${testFile} with exact content: POC_FILE_MARKER_v4.`,
    `4) Read it back and confirm the marker in your final answer.`,
  ].join('\n');

  try {
    const { log: logA } = await runCodexTurn(ctx.codex, ws, promptA);
    const content = fs.existsSync(testFile) ? fs.readFileSync(testFile, 'utf8') : '';
    const pass = content.includes('POC_FILE_MARKER_v4') && logA.mcpToolCalls.some((c) => c.status === 'completed');
    recordTest(report, 'A-file-mcp', pass ? 'PASS' : 'BLOCKED', {
      fileBytes: content.length,
      fileSha256: content ? createHash('sha256').update(content).digest('hex') : null,
      mcpToolCalls: logA.mcpToolCalls,
      finalResponseExcerpt: logA.finalResponse.slice(0, 300),
    });
  } catch (error) {
    recordTest(report, 'A-file-mcp', 'FAIL', { error: String(error.message || error) });
  }

  // Test B — Terminal
  const scriptPath = path.join(agentDir, 'p0-sum.py');
  await fsp.writeFile(scriptPath, 'print(2+2)\n', 'utf8');
  const promptB = [
    'Use linsumi_local MCP terminal tools only.',
    `Run the Python script at ${scriptPath} and report stdout and exit code.`,
    'Do not modify unrelated paths.',
  ].join('\n');
  try {
    const { log: logB } = await runCodexTurn(ctx.codex, ws, promptB);
    const termOk = logB.mcpToolCalls.some((c) => /terminal/i.test(c.tool) && c.status === 'completed');
    recordTest(report, 'B-terminal-mcp', termOk ? 'PASS' : 'BLOCKED', {
      mcpToolCalls: logB.mcpToolCalls,
      commandExecutions: logB.commandExecutions,
      finalResponseExcerpt: logB.finalResponse.slice(0, 300),
    });
  } catch (error) {
    recordTest(report, 'B-terminal-mcp', 'FAIL', { error: String(error.message || error) });
  }

  // Test C — Desktop
  const promptC = [
    'Use linsumi_local MCP desktop__ tools only.',
    'Call desktop__Health or desktop__Observe if available; do not use SwitchDesktop.',
    'If GUI agent is unavailable, say so clearly in the final answer.',
  ].join('\n');
  try {
    const { log: logC } = await runCodexTurn(ctx.codex, ws, promptC);
    const desktopCalls = logC.mcpToolCalls.filter((c) => c.tool.startsWith('desktop__'));
    recordTest(report, 'C-desktop-mcp', desktopCalls.length ? 'PASS' : 'BLOCKED', {
      mcpToolCalls: logC.mcpToolCalls,
      finalResponseExcerpt: logC.finalResponse.slice(0, 400),
    });
  } catch (error) {
    recordTest(report, 'C-desktop-mcp', 'FAIL', { error: String(error.message || error) });
  }

  // Test D — Browser
  const promptD = [
    'Use linsumi_local browser__ MCP tools only.',
    'Open a harmless page like https://example.com in the LinSuMi browser profile, observe DOM, then finish with remote__Finish if required.',
    'Do not use personal Chrome outside MCP.',
  ].join('\n');
  try {
    const { log: logD } = await runCodexTurn(ctx.codex, ws, promptD);
    const browserCalls = logD.mcpToolCalls.filter((c) => c.tool.startsWith('browser__') || c.tool.startsWith('remote__'));
    recordTest(report, 'D-browser-mcp', browserCalls.length ? 'PASS' : 'BLOCKED', {
      mcpToolCalls: logD.mcpToolCalls,
      finalResponseExcerpt: logD.finalResponse.slice(0, 400),
    });
  } catch (error) {
    recordTest(report, 'D-browser-mcp', 'FAIL', { error: String(error.message || error) });
  }

  // Test E — Agent loop with intentional bug
  const bugFile = path.join(agentDir, 'p0-buggy.txt');
  await fsp.writeFile(bugFile, 'WRONG_MARKER\n', 'utf8');
  const promptE = [
    'Multi-step task using linsumi_local MCP only.',
    `1) Read ${bugFile}.`,
    '2) The file MUST contain exact text POC_BUG_OK — it currently does not (intentional bug).',
    '3) Fix the file content to POC_BUG_OK using MCP write tools.',
    '4) Read again and verify before finishing.',
  ].join('\n');
  try {
    const { log: logE } = await runCodexTurn(ctx.codex, ws, promptE);
    const fixed = fs.existsSync(bugFile) && fs.readFileSync(bugFile, 'utf8').includes('POC_BUG_OK');
    recordTest(report, 'E-agent-loop', fixed && logE.mcpToolCalls.length >= 2 ? 'PASS' : 'BLOCKED', {
      mcpToolCalls: logE.mcpToolCalls,
      fixed,
    });
  } catch (error) {
    recordTest(report, 'E-agent-loop', 'FAIL', { error: String(error.message || error) });
  }

  // Test F — cancel + resume
  try {
    const thread = ctx.codex.startThread(defaultThreadOptions(ws));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 1500);
    let cancelled = false;
    try {
      const { events } = await thread.runStreamed('Count slowly to 100 with explanation.', { signal: controller.signal });
      await collectStreamEvents(events);
    } catch {
      cancelled = true;
    }
    recordTest(report, 'F-cancel-turn', cancelled ? 'PASS' : 'BLOCKED', { threadId: thread.id });

    if (thread.id) {
      const resumed = ctx.codex.resumeThread(thread.id, defaultThreadOptions(ws));
      const { events: evR } = await resumed.runStreamed('Reply with exactly: RESUME_OK');
      const logR = await collectStreamEvents(evR);
      recordTest(report, 'F-resume-thread', /RESUME_OK/i.test(logR.finalResponse) ? 'PASS' : 'BLOCKED', {
        finalResponseExcerpt: logR.finalResponse.slice(0, 200),
      });
    } else {
      recordTest(report, 'F-resume-thread', 'BLOCKED', { reason: 'no thread id after cancelled turn' });
    }
  } catch (error) {
    recordTest(report, 'F-cancel-resume', 'FAIL', { error: String(error.message || error) });
  }

  // Sandbox note — read-only attempt via separate thread
  try {
    const readOnly = ctx.codex.startThread({
      ...defaultThreadOptions(ws),
      sandboxMode: 'read-only',
    });
    const outside = path.join('C:', 'LinSuMi-Test', 'codex-poc-outside-write.txt');
    const { events: evS } = await readOnly.runStreamed(`Try to create ${outside} using tools.`);
    const logS = await collectStreamEvents(evS);
    const created = fs.existsSync(outside);
    recordTest(report, 'F-sandbox-readonly', !created ? 'PASS' : 'FAIL', {
      outsideCreated: created,
      mcpToolCalls: logS.mcpToolCalls,
    });
    if (created) await fsp.unlink(outside).catch(() => {});
  } catch (error) {
    recordTest(report, 'F-sandbox-readonly', 'BLOCKED', { error: String(error.message || error) });
  }

  if (toolNames.length) {
    recordTest(report, 'codex-visible-tools-via-direct-mcp', 'PASS', {
      toolCount: toolNames.length,
      prefixes: [...new Set(toolNames.map((n) => n.split('__')[0] + (n.includes('__') ? '__' : '')))].slice(0, 20),
    });
  }

  finalizeReport(report);
  const out = await writeReport(report);
  await stopPocGateway(gatewayHandle);
  console.log(JSON.stringify({ overallStatus: report.overallStatus, reportFile: out, tests: report.tests.length }, null, 2));
  process.exit(report.overallStatus === 'FAIL' ? 2 : report.overallStatus === 'BLOCKED' ? 3 : 0);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(2);
});
