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

export class LocalJobRunner {
  constructor(options = {}) {
    this.store = options.store || new JobStore(options.dataDir || defaultDataDir());
    this.provider = options.provider || new CodexProvider();
    this.useMock = options.useMock || process.env.LINSUMI_RUNNER_MOCK_CODEX === '1';
    this.mockProvider = options.mockProvider || new MockCodexProvider();
    this.activeControllers = new Map();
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
    const locked = await this.store.tryAcquireRunLock(jobId, executionToken);
    if (!locked) throw new Error('JOB_ALREADY_RUNNING');

    const controller = new AbortController();
    this.activeControllers.set(jobId, controller);
    const { emit } = createEventEmitter(jobId, this.store);

    let budgetTracker = null;
    try {
      const paidApproval = this.resolvePaidApproval(approval || job.approval);
      if (!this.useMock) {
        if (!paidApproval) throw new Error('APPROVAL_REQUIRED_FOR_CODEX');
        budgetTracker = new ApiBudgetTracker(paidApproval, { pricing: loadPricingConfig() });
        budgetTracker.assertCanStart();
      }

      await this.store.transition(jobId, 'starting', { startedAt: new Date().toISOString(), executionToken });
      await emit('job.started', {});

      await fsp.mkdir(job.workspace, { recursive: true });

      let log;
      let threadId;

      const resumeThreadId = job.threadId && job.resumeRequested ? job.threadId : null;

      if (this.useMock) {
        await this.store.transition(jobId, 'running');
        const thread = resumeThreadId
          ? this.mockProvider.resumeThread(resumeThreadId, { workingDirectory: job.workspace })
          : this.mockProvider.startThread({ workingDirectory: job.workspace });
        const { events } = await thread.runStreamed(job.prompt, { signal: controller.signal });
        for await (const event of events) {
          await this._mapCodexEvent(emit, event);
        }
        threadId = thread.id;
        log = { finalResponse: `MOCK:${job.prompt.slice(0, 40)}`, turnCompleted: true, turnFailed: null, mcpToolCalls: [{ tool: 'gateway_status', status: 'completed' }] };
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
            prompt: job.prompt,
            thread: codexThread,
            budgetTracker,
            signal: controller.signal,
            onEvent: (event) => this._mapCodexEvent(emit, event),
          });
          log = result.log;
          threadId = result.threadId;
        } finally {
          await ctx.close?.();
        }
      }

      await this.store.saveJob({
        ...this.store.getJob(jobId),
        threadId,
        usage: budgetTracker?.totals || null,
        estimatedCost: budgetTracker?.toReportSection()?.estimatedUsd ?? null,
      });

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

      await this.store.transition(jobId, 'verifying');
      await emit('job.verifying', {});
      const verify = runPostVerify({ ...this.store.getJob(jobId), threadId });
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
      await this.store.transition(jobId, state, { error: msg }).catch(() => {});
      await emit(state === 'cancelled' ? 'job.cancelled' : 'job.failed', { error: msg });
      throw error;
    } finally {
      this.activeControllers.delete(jobId);
      await this.store.releaseRunLock(jobId);
    }
  }

  async _mapCodexEvent(emit, event) {
    switch (event.type) {
      case 'thread.started':
        await emit('thread.started', { threadId: event.thread_id });
        break;
      case 'item.completed':
        if (event.item?.type === 'agent_message') {
          await emit('agent.message', { preview: String(event.item.text).slice(0, 300) });
        } else if (event.item?.type === 'mcp_tool_call') {
          const type = event.item.status === 'completed' ? 'tool.completed' : 'tool.failed';
          await emit(type, { tool: event.item.tool, server: event.item.server, status: event.item.status });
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
      const tracker = new ApiBudgetTracker(paidApproval, { pricing: loadPricingConfig() });
      tracker.assertCanResume();
    }
    await this.store.transition(jobId, 'queued', { error: null, resumeRequested: true });
    const updated = this.store.getJob(jobId);
    updated.resumeRequested = true;
    await this.store.saveJob(updated);
    return this.runJob(jobId, { approval: paidApproval });
  }
}
