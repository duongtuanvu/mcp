#!/usr/bin/env node
import { initializeMcpSession, listMcpTools, mcpJsonRpc, readGatewayToken } from '../../lib/gateway.mjs';
import { diagnoseGatewayAuth } from '../lib/gateway-diagnostics.mjs';
import { runDirectMcpSuite } from '../../lib/mcp-direct.mjs';
import { runSandboxDirectTests } from '../lib/sandbox-direct.mjs';
import { guiAgentState, tryLaunchGuiAgent, browserReadinessProbe } from '../lib/gui-probe.mjs';
import { DEFAULT_WORKSPACE, REPO_ROOT } from '../lib/paths.mjs';
import { recordTest } from '../lib/report.mjs';
import { initP0Report, recordSdkImportTests, finishP0Report } from '../lib/p0-common.mjs';
import { toolCountForProfiles, TOOL_PROFILES } from '../../lib/tool-profiles.mjs';

async function main() {
  console.log(JSON.stringify({ phase: 'p0-free-start', ts: new Date().toISOString() }));
  const init = await initP0Report();
  if (!init.gw) {
    console.log(JSON.stringify({ overallStatus: init.report.overallStatus }));
    process.exit(init.exitCode);
  }
  const { report, gw, gatewayHandle, root } = init;
  const port = gw.port;
  const token = gw.token;

  recordSdkImportTests(report);

  recordTest(report, 'P0.2-gateway-token-present', 'PASS', {
    tokenLength: token.length,
    source: gw.source,
  });

  try {
    const diag = await diagnoseGatewayAuth(root);
    recordTest(report, 'P0.3-gateway-auth-diagnostics', 'PASS', diag);
  } catch (error) {
    recordTest(report, 'P0.3-gateway-auth-diagnostics', 'FAIL', { error: String(error.message || error) });
  }

  try {
    const bad = await mcpJsonRpc({
      port,
      token: 'invalid-token-for-poc-test-only',
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        clientInfo: { name: 'bad' },
        capabilities: {},
      },
    });
    recordTest(report, 'F-wrong-mcp-token', bad.status === 401 ? 'PASS' : 'FAIL', { httpStatus: bad.status });
  } catch (error) {
    recordTest(report, 'F-wrong-mcp-token', 'FAIL', { error: String(error.message || error) });
  }

  let toolNames = [];
  let sessionId;
  try {
    sessionId = await initializeMcpSession(port, token, 'linsumi-p0-free');
    toolNames = await listMcpTools(port, token, sessionId);
    recordTest(report, 'P0.3-mcp-tools-list', toolNames.length > 0 ? 'PASS' : 'FAIL', {
      toolCount: toolNames.length,
      sample: toolNames.slice(0, 12),
    });
    recordTest(report, 'P0-tool-profile-footprint', 'PASS', {
      fullGatewayToolCount: toolNames.length,
      smokeMcpProfileToolCount: TOOL_PROFILES.smoke_mcp.length,
      fileProfileToolCount: TOOL_PROFILES.file.length,
      combinedUniqueForTypicalPaidSuite: toolCountForProfiles(['smoke_mcp', 'file', 'terminal', 'agent_loop']),
      note: 'Codex uses MCP filter proxy per test profile to avoid exposing all tools each turn.',
    });
  } catch (error) {
    recordTest(report, 'P0.3-mcp-tools-list', 'FAIL', { error: String(error.message || error) });
  }

  try {
    const direct = await runDirectMcpSuite({ port, token, workspace: DEFAULT_WORKSPACE });
    recordTest(report, 'A-file-direct-mcp', direct.results.A_file.ok ? 'PASS' : 'FAIL', direct.results.A_file);
    recordTest(report, 'A-list-direct-mcp', direct.results.A_list.ok ? 'PASS' : 'FAIL', direct.results.A_list);
    recordTest(report, 'B-terminal-direct-mcp', direct.results.B_terminal.ok ? 'PASS' : 'FAIL', direct.results.B_terminal);
    recordTest(report, 'C-desktop-direct-mcp', direct.results.C_desktop.ok ? 'PASS' : 'BLOCKED', direct.results.C_desktop);
    recordTest(report, 'D-browser-direct-mcp', direct.results.D_browser.ok ? 'PASS' : 'BLOCKED', direct.results.D_browser);
  } catch (error) {
    recordTest(report, 'direct-mcp-suite', 'FAIL', { error: String(error.message || error) });
  }

  try {
    const sandbox = await runSandboxDirectTests({ port, token, workspace: DEFAULT_WORKSPACE });
    recordTest(report, 'F-sandbox-mcp-write-outside', sandbox.results.mcp_write_outside?.denied ? 'PASS' : 'FAIL', sandbox.results.mcp_write_outside);
    recordTest(report, 'F-sandbox-terminal-write-outside', sandbox.results.terminal_write_outside?.denied ? 'PASS' : 'FAIL', sandbox.results.terminal_write_outside);
  } catch (error) {
    recordTest(report, 'F-sandbox-direct', 'FAIL', { error: String(error.message || error) });
  }

  let gui = await guiAgentState(root);
  if (!gui.online) {
    const pid = tryLaunchGuiAgent(REPO_ROOT);
    if (pid) {
      await new Promise((r) => setTimeout(r, 8000));
      gui = await guiAgentState(REPO_ROOT);
    }
  }
  recordTest(report, 'P0-gui-agent-probe', gui.online ? 'PASS' : 'BLOCKED', gui);
  const browserProbe = await browserReadinessProbe(REPO_ROOT);
  recordTest(report, 'P0-browser-readiness-probe', browserProbe.ready ? 'PASS' : 'BLOCKED', browserProbe);

  if (toolNames.length) {
    const gatewayDesktop = toolNames.filter((n) => n.startsWith('desktop__'));
    recordTest(report, 'P0-desktop-tool-discovery', 'PASS', {
      gatewayDesktopToolCount: gatewayDesktop.length,
      gatewayHasDesktop: gatewayDesktop.length > 0,
      guiHasDesktop: gui.hasDesktop === true,
      mismatch: gui.online && gatewayDesktop.length > 0 && !gui.hasDesktop
        ? 'Gateway lists desktop__ tools but GUI agent /tools does not — hybrid GUI aggregator or desktop worker not fully initialized in user session'
        : null,
      sample: gatewayDesktop.slice(0, 8),
    });
  }

  const paidSkipped = [
    'P0.4-codex-auth-smoke',
    'P0.4-codex-mcp-smoke',
    'A-file-codex-mcp',
    'B-terminal-codex-mcp',
    'C-desktop-codex-mcp',
    'D-browser-codex-mcp',
    'E-agent-loop-codex-mcp',
    'F-cancel-turn',
    'F-resume-thread',
    'F-sandbox-readonly-codex',
  ];
  for (const name of paidSkipped) {
    recordTest(report, name, 'BLOCKED', {
      reason: 'PAID_TEST — run npm run p0:ai with LINSUMI_P0_AI_APPROVAL and verified pricing (see docs/v4/AI-API-USAGE-POLICY.md)',
    });
  }

  report.policyNote = 'Free suite only; no OpenAI API calls.';
  const out = await finishP0Report(report, gatewayHandle, 'p0-free-latest.json');
  console.log(JSON.stringify({ overallStatus: report.overallStatus, reportFile: out, tests: report.tests.length }, null, 2));
  process.exit(report.overallStatus === 'FAIL' ? 2 : report.overallStatus === 'BLOCKED' ? 3 : 0);
}

main().catch((error) => {
  console.error(JSON.stringify({ fatal: String(error?.message || error) }));
  process.exit(2);
});
