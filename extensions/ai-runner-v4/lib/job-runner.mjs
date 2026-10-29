import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { JobStore, defaultDataDir } from './job-store.mjs';
import { createEventEmitter } from './runner-events.mjs';
import { CodexProvider } from './codex-provider.mjs';
import { MockCodexProvider } from './mock-codex-provider.mjs';
import { runPostVerify } from './verification.mjs';
import { parseApprovalJson, ApiBudgetTracker, loadPricingConfig } from './api-budget.mjs';
import { resolveGatewayPort, readGatewayToken, probeGatewayAuth } from './gateway-resolver.mjs';
import { isTerminal } from './state-machine.mjs';
import { defaultThreadOptions } from './codex-provider.mjs';
import { acquireMaintenanceLock } from './safe-files.mjs';
import { recoverUpdate } from './update-transaction.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
import { resolveInstallationPaths } from '../runtime/paths.mjs';

export class LocalJobRunner {
  constructor(options = {}) {
    this.store = options.store || new JobStore(options.dataDir || defaultDataDir());
    this.provider = options.provider || new CodexProvider();
    this.useMock = options.useMock || process.env.LINSUMI_RUNNER_MOCK_CODEX === '1';
    this.mockProvider = options.mockProvider || new MockCodexProvider();
    this.activeControllers = new Map();
    this.provisionSkillsInMock = options.provisionSkillsInMock === true;
    this.installRoot = options.installRoot || process.env.LINSUMI_MCP_ROOT || (this.useMock ? null : resolveInstallationPaths().installRoot);
  }

  async init() {
    await this.store.init();
  }

  status() {
    const jobs = this.store.listJobs();
    return {
      dataDir: this.store.dataDir,
      jobCount: jobs.length,
      running: jobs.filter((j) => j.state === 'running' || j.state === 'starting').length,
      mockMode: this.useMock,
    };
  }

  listJobs() {
    return this.store.listJobs();
  }

  getJob(jobId) {
    return this.store.getJob(jobId);
  }

  getEvents(jobId) {
    return this.store.listEvents(jobId);
  }

  async createJob(input) {
    const job = await this.store.createJob({ ...input, jobId: input.jobId });
    const { emit } = createEventEmitter(job.jobId, this.store);
    await emit('job.created', { state: job.state, toolProfile: job.toolProfile });
    return job;
  }

  resolvePaidApproval(approval) {
    if (!approval) return null;
    if (typeof approval === 'string') return parseApprovalJson(approval);
    return approval;
  }

  async runJob(jobId, { approval = null, gatewayPort = null, gatewayToken = null } = {}) {
    const job = this.store.getJob(jobId);
    if (!job) throw new Error('JOB_NOT_FOUND');
    if (isTerminal(job.state)) throw new Error(`JOB_ALREADY_TERMINAL:${job.state}`);
    if (job.state !== 'queued') {
      throw new Error(`JOB_RUN_INVALID_STATE:${job.state}`);
    }

    const executionToken = randomUUID();
    let releaseMaintenance;
    if (this.installRoot) releaseMaintenance = await acquireMaintenanceLock(this.installRoot);
    try {
      if (this.installRoot) await recoverUpdate(this.installRoot);
      if (!this.useMock || this.provisionSkillsInMock) await provisionLinSuMiSkills({ ...resolveInstallationPaths({ installRoot: this.installRoot, workspace: job.workspace }), maintenanceLockHeld: Boolean(releaseMaintenance) });
      const locked = await this.store.tryAcquireRunLock(jobId, executionToken);
      if (!locked) throw new Error('JOB_ALREADY_RUNNING');
    } catch (e) { await releaseMaintenance?.(); throw e; }

    const controller = new AbortController();
    this.activeControllers.set(jobId, controller);
    const { emit } = createEventEmitter(jobId, this.store);

    let budgetTracker = null;
    try {
      const paidApproval = this.resolvePaidApproval(approval || job.approval);
      if (!this.useMock) {
        if (!paidApproval) throw new Error('APPROVAL_REQUIRED_FOR_CODEX');
        if (paidApproval.approvalId !== jobId) throw new Error('JOB_APPROVAL_MISMATCH');
        budgetTracker = new ApiBudgetTracker(paidApproval, { pricing: loadPricingConfig() });
        budgetTracker.totals = job.usage || budgetTracker.totals;
        budgetTracker.apiCalls = job.apiCalls || 0;
        budgetTracker.assertCanStart();
      }

      if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
      await this.store.transition(jobId, 'starting', { startedAt: new Date().toISOString(), executionToken });
      await emit('job.started', {});

      await fsp.mkdir(job.workspace, { recursive: true });

      let log;
      let threadId;

      const resumeThreadId = job.resumeRequested ? job.threadId : job.continuationThreadId;
      const turnPrompt = job.resumeRequested
        ? 'Continue the existing thread. Inspect prior actions and do not repeat completed side effects. Report any uncertain action for review.'
        : job.prompt;

      if (this.useMock) {
        await this.store.transition(jobId, 'running');
        const thread = resumeThreadId
          ? this.mockProvider.resumeThread(resumeThreadId, { workingDirectory: job.workspace })
          : this.mockProvider.startThread({ workingDirectory: job.workspace });
        const { events } = await thread.runStreamed(turnPrompt, { signal: controller.signal });
        let mockFailed = null;
        let mockCompleted = false;
        const mockCalls = [];
        for await (const event of events) {
          if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
          await this._mapCodexEvent(emit, event);
          if (event.type === 'turn.failed') mockFailed = event.error?.message || 'MOCK_FAIL';
          if (event.type === 'turn.completed') mockCompleted = true;
          if (event.type === 'item.completed' && event.item?.type === 'mcp_tool_call') mockCalls.push(event.item);
        }
        threadId = thread.id;
        log = { finalResponse: `MOCK:${turnPrompt.slice(0, 40)}`, turnCompleted: mockCompleted, turnFailed: mockFailed, mcpToolCalls: mockCalls };
      } else {
        const port = gatewayPort ?? resolveGatewayPort();
        const token = gatewayToken ?? await readGatewayToken();
        const probe = await probeGatewayAuth(port, token);
        if (!probe.ok) throw new Error(`GATEWAY_AUTH_FAILED:${probe.status}`);

        const ctx = await this.provider.createContext({
          workspace: job.workspace,
          toolProfile: job.toolProfile,
          gatewayPort: port,
          gatewayToken: token,
        });

        try {
          await this.store.transition(jobId, 'running');
          const codexThread = resumeThreadId
            ? ctx.codex.resumeThread(resumeThreadId, defaultThreadOptions(job.workspace))
            : null;
          const result = await this.provider.runTurn({
            codex: ctx.codex,
            workspace: job.workspace,
            prompt: turnPrompt,
            thread: codexThread,
            budgetTracker,
            signal: controller.signal,
            onEvent: async (event) => {
              if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
              if (event.type === 'thread.started' && event.thread_id) {
                await this.store.updateJob(jobId, { threadId: event.thread_id });
              }
              await this._mapCodexEvent(emit, event);
            },
          });
          log = result.log;
          threadId = result.threadId;
        } finally {
          await ctx.close?.();
        }
      }

      await this.store.updateJob(jobId, {
        threadId,
        usage: budgetTracker?.totals || null,
        estimatedCost: budgetTracker?.toReportSection()?.estimatedUsd ?? null,
        apiCalls: budgetTracker?.apiCalls || 0,
      });

      if (controller.signal.aborted || this.store.getJob(jobId).state === 'cancelled') {
        throw new Error('JOB_CANCELLED');
      }

      if (log.turnFailed || !log.turnCompleted) {
        const errMsg = log.turnFailed || 'CODEX_TURN_INCOMPLETE';
        await this.store.transition(jobId, log.turnFailed ? 'failed' : 'needs_review', {
          threadId,
          error: errMsg,
          result: log.finalResponse || null,
        });
        await emit('job.failed', { error: errMsg });
        return this.store.getJob(jobId);
      }

      if ((log.mcpToolCalls || []).some(call => /Unknown tool|CDP_ATTACH_PENDING/i.test(JSON.stringify(call.error || call.result || '')))) {
        await this.store.transition(jobId, 'needs_review', { threadId, error: 'TOOL_RESULT_UNAVAILABLE', result: log.finalResponse || null });
        await emit('job.failed', { reason: 'TOOL_RESULT_UNAVAILABLE' });
        return this.store.getJob(jobId);
      }

      await this.store.transition(jobId, 'verifying');
      await emit('job.verifying', {});
      const verify = runPostVerify({ ...this.store.getJob(jobId), threadId });
      if (controller.signal.aborted || this.store.getJob(jobId).state === 'cancelled') throw new Error('JOB_CANCELLED');
      if (!verify.ok) {
        await this.store.transition(jobId, 'needs_review', {
          result: log.finalResponse,
          error: 'VERIFY_FAILED',
          artifacts: verify.checks,
        });
        await emit('job.failed', { reason: 'VERIFY_FAILED', checks: verify.checks });
        return this.store.getJob(jobId);
      }

      await this.store.transition(jobId, 'completed', {
        result: log.finalResponse,
        error: null,
      });
      await emit('job.completed', { resultPreview: String(log.finalResponse).slice(0, 500) });
      return this.store.getJob(jobId);
    } catch (error) {
      const msg = String(error.message || error);
      const state = msg.includes('VERIFY') ? 'needs_review' : (controller.signal.aborted ? 'cancelled' : 'failed');
      if (this.store.getJob(jobId)?.state !== 'cancelled') {
        await this.store.transition(jobId, state, { error: msg }).catch(() => {});
        await emit(state === 'cancelled' ? 'job.cancelled' : 'job.failed', { error: msg });
      }
      throw error;
    } finally {
      this.activeControllers.delete(jobId);
      await this.store.releaseRunLock(jobId, executionToken);
      await releaseMaintenance?.();
    }
  }

  async _mapCodexEvent(emit, event) {
    switch (event.type) {
      case 'thread.started':
        await emit('thread.started', { threadId: event.thread_id });
        break;
      case 'item.started':
        if(event.item?.type==='mcp_tool_call'&&typeof event.item.tool==='string')
          await emit('tool.started',{tool:event.item.tool,server:event.item.server});
        else if(event.item?.type==='command_execution')
          await emit('tool.started',{tool:'terminal'});
        else if(event.item?.type==='file_change')
          await emit('tool.started',{tool:'file_edit'});
        break;
      case 'item.completed':
        if (event.item?.type === 'agent_message') {
          await emit('agent.message', { preview: String(event.item.text).slice(0, 300) });
        } else if (event.item?.type === 'mcp_tool_call') {
          const unusable = /Unknown tool|CDP_ATTACH_PENDING/i.test(JSON.stringify(event.item.error || event.item.result || ''));
          const type = event.item.status === 'completed' && !unusable ? 'tool.completed' : 'tool.failed';
          await emit(type, { tool: event.item.tool, server: event.item.server, status: event.item.status });
        } else if(event.item?.type==='command_execution'||event.item?.type==='file_change'){
          await emit(event.item.status==='completed'?'tool.completed':'tool.failed',
            {tool:event.item.type==='command_execution'?'terminal':'file_edit'});
        }
        break;
      case 'turn.completed':
        await emit('usage.updated', { usage: event.usage });
        break;
      default:
        break;
    }
  }

  async cancelJob(jobId) {
    const ctrl = this.activeControllers.get(jobId);
    if (ctrl) ctrl.abort();
    const job = this.store.getJob(jobId);
    if (job && !isTerminal(job.state)) {
      await this.store.transition(jobId, 'cancelled', { error: 'USER_CANCEL' });
      const { emit } = createEventEmitter(jobId, this.store);
      await emit('job.cancelled', { reason: 'USER_CANCEL' });
    }
    return this.store.getJob(jobId);
  }

  async resumeJob(jobId, { approval = null } = {}) {
    const job = this.store.getJob(jobId);
    if (!job) throw new Error('JOB_NOT_FOUND');
    if (!job.threadId) throw new Error('NO_THREAD_TO_RESUME');
    if (job.state !== 'needs_review' && job.state !== 'failed') {
      throw new Error(`RESUME_NOT_ALLOWED:${job.state}`);
    }
    const paidApproval = this.resolvePaidApproval(approval || job.approval);
    if (!this.useMock && !paidApproval) throw new Error('APPROVAL_REQUIRED_FOR_CODEX');
    if (!this.useMock) {
      if (paidApproval.approvalId !== jobId) throw new Error('JOB_APPROVAL_MISMATCH');
      const tracker = new ApiBudgetTracker(paidApproval, { pricing: loadPricingConfig() });
      tracker.totals = job.usage || tracker.totals;
      tracker.apiCalls = job.apiCalls || 0;
      tracker.assertCanStart();
      tracker.assertCanResume();
    }
    await this.store.transition(jobId, 'queued', { error: null, resumeRequested: true });
    return this.runJob(jobId, { approval: paidApproval });
  }
}
