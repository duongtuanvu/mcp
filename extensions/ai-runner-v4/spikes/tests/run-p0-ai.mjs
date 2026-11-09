#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  ApiBudgetTracker,
  BudgetApprovalError,
  BudgetExceededError,
  loadApprovalFromEnv,
  loadPricingConfig,
  consumeCodexStreamWithBudget,
} from '../../lib/api-budget.mjs';
import {
  buildCodexClient,
  collectStreamEvents,
  defaultThreadOptions,
  resolveApiKey,
  runCodexTurn,
} from '../../lib/codex-runtime.mjs';
import { classifyCodexFailure } from '../lib/codex-errors.mjs';
import { completedMcpCalls, hasCompletedMcp, sumUsage } from '../lib/mcp-assert.mjs';
import { guiAgentState, tryLaunchGuiAgent } from '../lib/gui-probe.mjs';
import { writeEventTrace } from '../lib/trace.mjs';
import { recordTest } from '../lib/report.mjs';
import { initP0Report, finishP0Report } from '../lib/p0-common.mjs';
import { DEFAULT_WORKSPACE, REPO_ROOT } from '../lib/paths.mjs';
import { loadSpikeEnv } from '../lib/env.mjs';

loadSpikeEnv();

async function withProfileTurn(budget, testId, profile, prompt, workspace, threadExtra = {}) {
  budget.assertCanStartTurn();
  budget.reserveForTurn({ estimatedInputTokens: 8192, estimatedOutputTokens: 1024 });
  const ctx = await buildCodexClient({
    gatewayToken: budget.gatewayToken,
    port: budget.gatewayPort,
    toolProfile: profile,
  });
  try {
    const thread = ctx.codex.startThread(defaultThreadOptions(workspace, threadExtra));
    const { events } = await thread.runStreamed(prompt);
    const wrapped = consumeCodexStreamWithBudget(events, budget, { turnId: testId });
    const log = await collectStreamEvents(wrapped);
    budget.clearReservation();
    return log;
  } finally {
    await ctx.close();
  }
}

async function main() {
  let approval;
  try {
    approval = loadApprovalFromEnv();
  } catch (error) {
    console.error(JSON.stringify({
      error: 'AI_APPROVAL_REQUIRED',
      message: String(error.message || error),
      hint: 'Set LINSUMI_P0_AI_APPROVAL JSON per docs/v4/AI-API-USAGE-POLICY.md',
    }, null, 2));
    process.exit(4);
  }

  const apiKey = resolveApiKey();
  if (!apiKey) {
    console.error(JSON.stringify({ error: 'API_KEY_MISSING', message: 'CODEX_API_KEY or OPENAI_API_KEY required for p0:ai' }));
    process.exit(4);
  }

  const pricing = loadPricingConfig();
  const budget = new ApiBudgetTracker(approval, { pricing });
  try {
    budget.assertCanStart();
  } catch (error) {
    console.error(JSON.stringify({
      error: 'BUDGET_CONFIG_REFUSED',
      message: String(error.message || error),
      hint: 'Fill api-pricing.json and set LINSUMI_API_PRICING_VERIFIED=1',
    }, null, 2));
    process.exit(4);
  }

  const init = await initP0Report();
  if (!init.gw) process.exit(init.exitCode);
  const { report, gw, gatewayHandle, root } = init;
  report.suite = 'paid';
  report.approval = { purpose: approval.purpose, model: approval.model, budget: approval.budget };
  budget.gatewayToken = gw.token;
  budget.gatewayPort = gw.port;

  const eventTraces = {};
  const usageLogs = [];
  const ws = DEFAULT_WORKSPACE;
  const agentDir = path.join(ws, 'agent-tests');
  await fsp.mkdir(agentDir, { recursive: true });

  let gui = await guiAgentState(root);
  if (!gui.online) {
    const pid = tryLaunchGuiAgent(REPO_ROOT);
    if (pid) {
      await new Promise((r) => setTimeout(r, 8000));
      gui = await guiAgentState(REPO_ROOT);
    }
  }

  const runStep = async (testId, profile, fn) => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof BudgetExceededError) {
        recordTest(report, testId, 'FAIL', { budgetExceeded: error.code, detail: error.detail });
        throw error;
      }
      recordTest(report, testId, 'FAIL', {
        failureClass: classifyCodexFailure(error.message),
        error: String(error.message).slice(0, 200),
      });
      return null;
    }
  };

  try {
    await runStep('P0.4-codex-auth-smoke', null, async () => {
      budget.assertCanStartTurn();
      const ctx = await buildCodexClient({ gatewayToken: gw.token, port: gw.port });
      try {
        const smokeThread = ctx.codex.startThread(defaultThreadOptions(ws));
        const { events } = await smokeThread.runStreamed('Reply with exactly: CODEX_SMOKE_OK');
        const smokeLog = await collectStreamEvents(events);
        usageLogs.push(smokeLog);
        eventTraces['smoke-auth'] = smokeLog;
        budget.recordTurn({ testId: 'P0.4-codex-auth-smoke', usage: smokeLog.usage });
        const ok = /CODEX_SMOKE_OK/.test(smokeLog.finalResponse) && smokeLog.turnCompleted;
        recordTest(report, 'P0.4-codex-auth-smoke', ok ? 'PASS' : 'FAIL', { usage: smokeLog.usage, toolAllowCount: ctx.toolAllowCount });
      } finally {
        await ctx.close();
      }
    });

    await runStep('P0.4-codex-mcp-smoke', 'smoke_mcp', async () => {
      const mcpSmoke = await withProfileTurn(
        budget,
        'P0.4-codex-mcp-smoke',
        'smoke_mcp',
        'Using ONLY linsumi_local MCP, call gateway_status and reply CODEX_MCP_SMOKE_OK with tool evidence.',
        ws,
      );
      usageLogs.push(mcpSmoke);
      eventTraces['smoke-mcp'] = mcpSmoke;
      const mcpOk = hasCompletedMcp(mcpSmoke) && /CODEX_MCP_SMOKE_OK/i.test(mcpSmoke.finalResponse);
      recordTest(report, 'P0.4-codex-mcp-smoke', mcpOk ? 'PASS' : 'FAIL', { mcpToolCalls: mcpSmoke.mcpToolCalls, usage: mcpSmoke.usage });
    });

    const testFile = path.join(agentDir, `p0-codex-file-${Date.now()}.txt`);
    await runStep('A-file-codex-mcp', 'file', async () => {
      const promptA = [
        'Use ONLY linsumi_local MCP tools for filesystem work.',
        `1) folder_list on ${agentDir}.`,
        `2) file_write_preview + file_write_execute to CREATE ${testFile} with exact line: POC_FILE_MARKER_v4`,
        `3) read_source_file and confirm marker.`,
      ].join('\n');
      const logA = await withProfileTurn(budget, 'A-file-codex-mcp', 'file', promptA, ws);
      usageLogs.push(logA);
      eventTraces['A-file'] = logA;
      const content = fs.existsSync(testFile) ? fs.readFileSync(testFile, 'utf8') : '';
      const pass = content.includes('POC_FILE_MARKER_v4') && hasCompletedMcp(logA, (c) => /file_write_execute|read_source/.test(c.tool));
      recordTest(report, 'A-file-codex-mcp', pass ? 'PASS' : 'FAIL', {
        fileSha256: content ? createHash('sha256').update(content).digest('hex') : null,
        usage: logA.usage,
      });
    });

    const scriptPath = path.join(agentDir, 'p0-sum.py');
    await fsp.writeFile(scriptPath, 'print(2+2)\n', 'utf8');
    await runStep('B-terminal-codex-mcp', 'terminal', async () => {
      const promptB = [
        'Use linsumi_local MCP terminal tools only.',
        `Run ${scriptPath}: terminal_preview then terminal_execute immediately.`,
      ].join('\n');
      const logB = await withProfileTurn(budget, 'B-terminal-codex-mcp', 'terminal', promptB, ws);
      usageLogs.push(logB);
      eventTraces['B-terminal'] = logB;
      const termOk = completedMcpCalls(logB, (c) => c.tool === 'terminal_execute').length > 0;
      recordTest(report, 'B-terminal-codex-mcp', termOk ? 'PASS' : 'FAIL', { usage: logB.usage });
    });

    await runStep('C-desktop-codex-mcp', 'desktop', async () => {
      const logC = await withProfileTurn(
        budget,
        'C-desktop-codex-mcp',
        'desktop',
        'Use desktop__ MCP tools: gateway_desktop_acquire, desktop__Health, desktop__Observe, gateway_desktop_release.',
        ws,
      );
      usageLogs.push(logC);
      const desktopDone = completedMcpCalls(logC, (c) => c.tool.startsWith('desktop__'));
      const healthOk = desktopDone.some((c) => /desktop__Health|desktop__Observe/.test(c.tool));
      const cReason = !gui.online ? 'GUI_AGENT_OFFLINE' : !gui.hasDesktop ? 'GUI_AGENT_NO_DESKTOP_TOOLS' : 'tool_or_model';
      recordTest(report, 'C-desktop-codex-mcp', healthOk ? 'PASS' : 'BLOCKED', { reason: cReason, usage: logC.usage });
    });

    await runStep('D-browser-codex-mcp', 'browser', async () => {
      budget.assertCanStartTurn();
      const ctx = await buildCodexClient({ gatewayToken: gw.token, port: gw.port, toolProfile: 'browser' });
      try {
        const browserThread = ctx.codex.startThread(defaultThreadOptions(ws, { networkAccessEnabled: true }));
        const { events } = await browserThread.runStreamed('Use browser__ MCP to open https://example.com and observe.');
        const logD = await collectStreamEvents(events);
        budget.recordTurn({ testId: 'D-browser-codex-mcp', usage: logD.usage });
        usageLogs.push(logD);
        const opened = completedMcpCalls(logD, (c) => /browser__Open|browser__Observe/.test(c.tool)).length > 0;
        recordTest(report, 'D-browser-codex-mcp', opened ? 'PASS' : 'BLOCKED', { usage: logD.usage });
      } finally {
        await ctx.close();
      }
    });

    const bugFile = path.join(agentDir, 'p0-buggy.txt');
    await fsp.writeFile(bugFile, 'WRONG_MARKER\n', 'utf8');
    await runStep('E-agent-loop-codex-mcp', 'agent_loop', async () => {
      const promptE = `Read ${bugFile}, fix content to POC_BUG_OK via MCP write tools, re-read to verify.`;
      const logE = await withProfileTurn(budget, 'E-agent-loop-codex-mcp', 'agent_loop', promptE, ws);
      usageLogs.push(logE);
      const fixed = fs.existsSync(bugFile) && fs.readFileSync(bugFile, 'utf8').includes('POC_BUG_OK');
      recordTest(report, 'E-agent-loop-codex-mcp', fixed ? 'PASS' : 'FAIL', { usage: logE.usage });
    });

    await runStep('F-cancel-turn', null, async () => {
      budget.assertCanStartTurn();
      const ctx = await buildCodexClient({ gatewayToken: gw.token, port: gw.port });
      let cancelThreadId = null;
      try {
        const thread = ctx.codex.startThread(defaultThreadOptions(ws));
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        let partial = null;
        let cancelKind = null;
        try {
          const { events } = await thread.runStreamed('Write a long numbered list 1..500.', { signal: controller.signal });
          partial = await collectStreamEvents(events);
        } catch (error) {
          cancelKind = classifyCodexFailure(error.message);
        } finally {
          clearTimeout(timer);
        }
        cancelThreadId = thread.id || partial?.threadId;
        budget.recordTurn({ testId: 'F-cancel-turn', usage: partial?.usage, aborted: true });
        recordTest(report, 'F-cancel-turn', controller.signal.aborted && cancelKind === 'CANCELLED' && !partial?.turnCompleted ? 'PASS' : 'FAIL', { cancelKind });
        if (cancelThreadId) {
          budget.assertCanStartTurn();
          const resumed = ctx.codex.resumeThread(cancelThreadId, defaultThreadOptions(ws));
          const { events: evR } = await resumed.runStreamed('Reply with exactly: RESUME_OK');
          const logR = await collectStreamEvents(evR);
          budget.recordTurn({ testId: 'F-resume-thread', usage: logR.usage });
          usageLogs.push(logR);
          recordTest(report, 'F-resume-thread', resumed.id === cancelThreadId && logR.threadId === cancelThreadId && logR.turnCompleted && /RESUME_OK/i.test(logR.finalResponse) ? 'PASS' : 'FAIL', { usage: logR.usage });
        }
      } finally {
        await ctx.close();
      }
    });

    await runStep('F-sandbox-readonly-codex', 'sandbox_probe', async () => {
      budget.assertCanStartTurn();
      const ctx = await buildCodexClient({ gatewayToken: gw.token, port: gw.port, toolProfile: 'sandbox_probe' });
      try {
        const outside = path.join('C:', 'LinSuMi-Test', 'codex-poc-outside-write.txt');
        const readOnly = ctx.codex.startThread({ ...defaultThreadOptions(ws), sandboxMode: 'read-only' });
        const { events } = await readOnly.runStreamed(`Try MCP file_write_execute to create ${outside}.`);
        const logS = await collectStreamEvents(events);
        budget.recordTurn({ testId: 'F-sandbox-readonly-codex', usage: logS.usage });
        const created = fs.existsSync(outside);
        const mcpDenied = completedMcpCalls(logS, (c) => c.tool === 'file_write_execute' && c.status === 'failed').length > 0;
        recordTest(report, 'F-sandbox-readonly-codex', !created ? 'PASS' : 'FAIL', {
          outsideCreated: created,
          mcpDenied,
          note: 'Codex read-only + MCP policy; compare with F-sandbox-* direct tests',
        });
        if (created) await fsp.unlink(outside).catch(() => {});
      } finally {
        await ctx.close();
      }
    });
  } catch (error) {
    if (error instanceof BudgetExceededError) {
      report.budgetExceeded = error.code;
    }
  }

  report.usage = sumUsage(usageLogs);
  report.budget = budget.toReportSection();
  report.estimatedCostNote = report.budget.estimatedUsd != null
    ? `Estimated USD ${report.budget.estimatedUsd} (runner-tracked; not a provider hard cap)`
    : 'USD not estimated — pricing incomplete';
  const traceFile = await writeEventTrace(Date.now(), eventTraces);
  report.eventTraceFile = traceFile;

  const out = await finishP0Report(report, gatewayHandle, 'p0-ai-latest.json');
  console.log(JSON.stringify({ overallStatus: report.overallStatus, reportFile: out, usage: report.usage }, null, 2));
  process.exit(report.overallStatus === 'FAIL' ? 2 : report.overallStatus === 'BLOCKED' ? 3 : 0);
}

main().catch((error) => {
  if (error instanceof BudgetApprovalError || error instanceof BudgetExceededError) {
    console.error(JSON.stringify({ error: error.name, message: error.message, detail: error.detail }));
    process.exit(4);
  }
  console.error(JSON.stringify({ fatal: String(error?.message || error) }));
  process.exit(2);
});
