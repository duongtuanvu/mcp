import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { JobStore, defaultDataDir } from './job-store.mjs';
import { createEventEmitter } from './runner-events.mjs';
import { describeToolActivity, classifyToolActivity, buildUnifiedToolPayload } from './tool-activity.mjs';
import { MAX_CDP_RECOVERY_TURNS, newCdpRecoveryState, recordCdpToolResult, cdpRecoveryPrompt } from './cdp-recovery.mjs';
import { appendCodexToolTrace, appendToolTrace } from './tool-trace.mjs';
import { createBrowserRetryGuard } from './browser-retry-guard.mjs';
import { CodexProvider } from './codex-provider.mjs';
import { ProviderRouter, defaultRuntimeForProvider } from './provider-router.mjs';
import { describeClaudeError } from './claude-errors.mjs';
import { buildExecutionPrompt } from './execution-prompt.mjs';
import { WorkProgressTracker, stripWorkProgress } from './work-progress.mjs';
import { redactSecrets } from './sanitize.mjs';
import { MockCodexProvider } from './mock-codex-provider.mjs';
import { runPostVerify } from './verification.mjs';
import { verifyExcelJob, requiresExcelSemanticVerification, excelRepairPrompt } from './excel-verification.mjs';
import { prepareExcelSourceBaseline } from './source-output-verification.mjs';
import { resolveGatewayPort, readGatewayToken, probeGatewayAuth } from './gateway-resolver.mjs';
import { accumulateUsage, usageSnapshot } from './usage-tracker.mjs';
import { readCodexSessionTotals, reconcileSessionUsage } from './codex-session-usage.mjs';
import { writeModelUsage } from './codex-model-usage.mjs';
import { isTerminal } from './state-machine.mjs';
import { acquireMaintenanceLock, isProtectedWindowsInstall } from './safe-files.mjs';
import { recoverUpdate } from './update-transaction.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
import { snapshotSdkInput } from './sdk-input-snapshot.mjs';
import { resolveInstallationPaths } from '../runtime/paths.mjs';
import { applyResolvedAuth, cloudFailureFields, describeRunnerError, loadOpenAiAuth, preflightOpenAiAuth } from './openai-auth.mjs';

export class LocalJobRunner {
  constructor(options = {}) {
    this.store = options.store || new JobStore(options.dataDir || defaultDataDir());
    this.provider = options.provider || new CodexProvider();
    this.providerRouter = options.providerRouter || new ProviderRouter({ codex: this.provider, claude: options.claudeProvider });
    this.useMock = options.useMock || process.env.LINSUMI_RUNNER_MOCK_CODEX === '1';
    // Mock test fixtures intentionally bypass the semantic gate unless explicitly opted in.
    // Temporarily OFF in production: preserve verifier for optional tests/rollout.
    this.enablePostVerification = options.enablePostVerification ??
      (process.env.LINSUMI_ENABLE_POST_VERIFICATION === '1');
    this.enforceExcelVerify = options.enforceExcelVerify ?? !this.useMock;
    this.excelVerifier = options.excelVerifier || verifyExcelJob;
    this.excelRepairAttempts = Math.min(2, Math.max(0, options.excelRepairAttempts ?? 2));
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
    await emit('job.created', { state: job.state });
    return job;
  }

  async runJob(jobId, { gatewayPort = null, gatewayToken = null, apiKey = null } = {}) {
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
      // Protected installs are recovered only by the LocalService updater.
      if (this.installRoot && !isProtectedWindowsInstall(this.installRoot)) await recoverUpdate(this.installRoot);
      if (!this.useMock || this.provisionSkillsInMock) await provisionLinSuMiSkills({ ...resolveInstallationPaths({ installRoot: this.installRoot, workspace: job.workspace }), maintenanceLockHeld: Boolean(releaseMaintenance) });
      const locked = await this.store.tryAcquireRunLock(jobId, executionToken);
      if (!locked) throw new Error('JOB_ALREADY_RUNNING');
    } catch (e) { await releaseMaintenance?.(); throw e; }

    const controller = new AbortController();
    // Preserve user cancellation separately from an SDK retry-loop stop.
    const codexController = new AbortController();
    controller.signal.addEventListener('abort', () => codexController.abort(), { once: true });
    const browserRetryGuard = createBrowserRetryGuard();
    let browserRetryBlocked = null;
    this.activeControllers.set(jobId, controller);
    const { emit } = createEventEmitter(jobId, this.store);
    const workProgress = new WorkProgressTracker();

    let usage = usageSnapshot(job.usage);
    const initialUsage = usageSnapshot(job.usage);
    let activeCodexHome = null;
    let activeThreadId = null;
    let sessionBaseline = null;
    let resumedSession = false;
    let excelVerification = null;
    const excelOutputJob = this.enablePostVerification && this.enforceExcelVerify && requiresExcelSemanticVerification(job.prompt);
    const aiRuntime = job.aiRuntime || defaultRuntimeForProvider(job.aiProvider || 'openai');
    const isClaude = aiRuntime === 'claude';
    const isPi = aiRuntime === 'pi';
    const describeError = error => {
      const code = String(error?.message || '');
      if (['PROVIDER_RUNTIME_UNSUPPORTED','UNSUPPORTED_JOB_MODEL','SESSION_PROVIDER_MODEL_MISMATCH'].includes(code))
        return { code, stage:'provider_router', httpStatus:null, relatedCode:null, safeMessage:code, detail:null, stateHint:'needs_review' };
      if (isPi) {
        const piCode = String((typeof error === 'string' ? error : (error?.code || error?.message)) || 'PI_RUNTIME_FAILED');
        const piDetail = typeof error?.detail === 'string' && error.detail ? redactSecrets(error.detail).slice(0, 500) : null;
        return { code: piCode, stage: 'pi_runtime', safeMessage: piCode.slice(0, 150), httpStatus: null, relatedCode: error?.tool || null, detail: piDetail };
      }
      return isClaude ? describeClaudeError(error) : describeRunnerError(error);
    };
    const rememberUsage = async (raw) => {
      const next = accumulateUsage(usage, raw);
      if (next === usage) return;
      usage = next;
      await this.store.updateJob(jobId, { usage });
      // Cloud uses a cumulative, never per-turn, snapshot for log history.
      await emit('usage.updated', { usage });
    };
    try {
      if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
      await this.store.transition(jobId, 'starting', { startedAt: new Date().toISOString(), executionToken });
      await emit('job.started', {});
      // Immutable source snapshot before any model/tool operation, outside its workspace.
      if (excelOutputJob && !job.resumeRequested) {
        const sourceBaseline = await prepareExcelSourceBaseline(job, this.store.dataDir);
        if (sourceBaseline) {
          await this.store.updateJob(jobId, { sourceBaseline });
          await emit('excel.source.snapshot', { files: sourceBaseline.files.map(f => ({name:f.name, sha256:f.sha256})) });
        }
      }

      const source=job.apiSource||'app';
      if(source!=='app'&&source!=='byok')throw Error('INVALID_JOB_API_SOURCE');
      if(source==='byok'&&(typeof apiKey!=='string'||!apiKey.trim()))
        throw Error('BYOK_CREDENTIAL_REQUIRED');
      const provider = this.providerRouter.resolve(job.aiProvider || 'openai', job.model || null, aiRuntime);
      await fsp.mkdir(job.workspace, { recursive: true });

      let log;
      let threadId;
      let cdpRecovery = null;

      const resumeThreadId = job.resumeRequested ? job.threadId : job.continuationThreadId;
      if (resumeThreadId) {
        const owner = this.store.listJobs().find(item => item.threadId === resumeThreadId);
        if (owner && ((owner.aiProvider || 'openai') !== (job.aiProvider || 'openai')
          || (owner.model && job.model && owner.model !== job.model)
          || (owner.aiRuntime || defaultRuntimeForProvider(owner.aiProvider || 'openai')) !== aiRuntime
          || path.resolve(owner.workspace) !== path.resolve(job.workspace)))
          throw Object.assign(new Error('SESSION_PROVIDER_MODEL_MISMATCH'), { code: 'CLAUDE_SESSION_MISMATCH' });
      }
      activeThreadId = resumeThreadId || null;
      resumedSession = Boolean(resumeThreadId);
      const turnPrompt = job.resumeRequested
        ? 'Continue the existing thread. Inspect prior actions and do not repeat completed side effects. Report any uncertain action for review.'
        : job.prompt;

      if (this.useMock && !isClaude && !isPi) {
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
          if (event.type === 'turn.completed') await rememberUsage(event.usage);
          await appendCodexToolTrace(this.store,jobId,event);
          await this._mapCodexEvent(emit, event);
          if (event.type === 'turn.failed') mockFailed = event.error?.message || 'MOCK_FAIL';
          if (event.type === 'turn.completed') mockCompleted = true;
          if (event.type === 'item.completed' && event.item?.type === 'mcp_tool_call') mockCalls.push(event.item);
        }
        threadId = thread.id;
        log = { finalResponse: `MOCK:${turnPrompt.slice(0, 40)}`, turnCompleted: mockCompleted, turnFailed: mockFailed, mcpToolCalls: mockCalls };
      } else {
        if (isClaude && source==='app') provider.preflight?.();
        if (isClaude && this.useMock && !provider.options?.sdk)
          throw Object.assign(new Error('CLAUDE_MOCK_SDK_REQUIRED'), { code:'CLAUDE_MOCK_SDK_REQUIRED' });
        if (!isClaude && !isPi && source==='app') {
        const resolved = await loadOpenAiAuth({ installRoot: this.installRoot, env: process.env });
        applyResolvedAuth(resolved, process.env);
        const preflight = preflightOpenAiAuth(resolved, process.env);
        if (!preflight.ok) throw Object.assign(new Error(preflight.code), preflight);
        }
        const remoteToolsEnabled=job.remoteToolsEnabled!==false;
        const port = gatewayPort ?? resolveGatewayPort();
        const token = remoteToolsEnabled?(gatewayToken ?? await readGatewayToken()):null;
        if(remoteToolsEnabled){
          const probe = await probeGatewayAuth(port, token);
          if (!probe.ok) throw new Error(`GATEWAY_AUTH_FAILED:${probe.status}`);
        }

        const ctx = await provider.createContext({
          installRoot: this.installRoot,
          workspace: job.workspace,
          dataDir: this.store.dataDir,
          gatewayPort: port,
          gatewayToken: token,
          remoteToolsEnabled,
          aiProvider:job.aiProvider||'openai',
          aiRuntime,
          model:job.model||undefined,
          ...(source==='byok'?{apiKey,jobApiKey:apiKey}:{}),
        });
        activeCodexHome = (isClaude||isPi) ? null : ctx.codexHome || null;
        if(resumeThreadId && !isClaude && !isPi){
          sessionBaseline = await readCodexSessionTotals(activeCodexHome,resumeThreadId).catch(()=>null);
        }

        try {
          await this.store.transition(jobId, 'running');
          // Give Codex an explicit recovery procedure for Chrome CDP consent.
          // MCP server instructions and tool descriptions alone may be skipped.
          const sdkPrompt = buildExecutionPrompt(job, turnPrompt);
          // Persist pre-SDK metadata before the model turn; never capture credentials.
          const sdkInput = await snapshotSdkInput({ job, context: ctx, prompt: sdkPrompt, resumeThreadId });
          await emit('sdk.input', sdkInput);
          // Capture exact prepared task and LinSuMi instructions in 1.2K chunks.
          const auditedPrompt=redactSecrets(sdkPrompt);
          const promptParts=auditedPrompt.match(/[\s\S]{1,1200}/g)||[];
          for(let index=0;index<promptParts.length;index++)
            await emit('sdk.prompt.part',{index,total:promptParts.length,text:promptParts[index]});
          const codexThread = resumeThreadId
            ? provider.resumeThread(ctx, resumeThreadId, job.workspace, job.model?{model:job.model}:{})
            : null;
          cdpRecovery = newCdpRecoveryState();
          const onCodexEvent = async (event) => {
            if ((isClaude||isPi) && event.type === 'usage.reported') { await rememberUsage(event.usage); return; }
            if (isPi && event.type === 'usage.call') {
              await emit('usage.call',{provider:event.provider,model:event.model,callId:event.callId,
                usage:event.usage,costUsd:event.costUsd});
              return;
            }
            if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
            if (event.type === 'turn.completed') await rememberUsage(event.usage);
            // Progress telemetry cannot change a tool outcome or abort the SDK.
            await workProgress.acceptSdkEvent(event,aiRuntime,emit).catch(()=>{});
            if (event.type === 'thread.started' && event.thread_id) {
              activeThreadId = event.thread_id;
              await this.store.updateJob(jobId, { threadId: event.thread_id });
            }
            if ((isClaude||isPi) && event.type === 'session.started') {
              activeThreadId = event.sessionId;
              await this.store.updateJob(jobId, { threadId: event.sessionId });
            }
            // Both SDKs feed the same verified MCP result guards, not prose.
            const toolItem = (isClaude||isPi)
              ? (event.type === 'tool.completed' ? event.item : null)
              : (event.type === 'item.completed' ? event.item : null);
            if (toolItem) recordCdpToolResult(cdpRecovery, toolItem);
            if (isClaude||isPi) {
              if (event.item) await appendToolTrace(this.store,jobId,event.type,event.item,isPi?'pi':'anthropic');
              await this._mapClaudeEvent(emit, event, isPi ? 'pi' : 'claude');
            } else {
              await appendCodexToolTrace(this.store,jobId,event);
              await this._mapCodexEvent(emit, event);
            }
            const blocked = toolItem ? browserRetryGuard.observeTool(toolItem) : null;
            if (blocked) {
              browserRetryBlocked = blocked;
              await emit('browser.retry.blocked', blocked);
              codexController.abort();
              throw new Error('BROWSER_RETRY_EXHAUSTED');
            }
          };
          let result = await provider.runTurn({
            context: ctx,
            codex: ctx.codex,
            workspace: job.workspace,
            prompt: sdkPrompt,
            thread: codexThread,
            signal: codexController.signal,
            onEvent: onCodexEvent,
            threadExtra:job.model?{model:job.model}:{},
          });
          const allMcpCalls = [...(result.log?.mcpToolCalls || [])];
          // Continue the SAME SDK thread, not the whole job, if browser CDP
          // consent was left unfinished. Retries are limited and cancellable.
          for (let attempt = 1;
            cdpRecovery.pending && attempt <= MAX_CDP_RECOVERY_TURNS &&
            result.log?.turnCompleted && !result.log?.turnFailed;
            attempt++) {
            if (controller.signal.aborted) throw new Error('JOB_CANCELLED');
            await emit('cdp.recovery.attempt', {
              attempt, maxAttempts: MAX_CDP_RECOVERY_TURNS, stage: cdpRecovery.stage,
            });
            const resumed = await provider.runTurn({
            context: ctx,
              codex: ctx.codex,
              workspace: job.workspace,
              thread: result.thread,
              prompt: cdpRecoveryPrompt(cdpRecovery, attempt),
              signal: codexController.signal,
              onEvent: onCodexEvent,
            });
            allMcpCalls.push(...(resumed.log?.mcpToolCalls || []));
            result = resumed;
          }
          if (cdpRecovery.hadPending) {
            await emit(cdpRecovery.pending ? 'cdp.recovery.blocked' : 'cdp.recovery.completed', {
              attemptsExhausted: Boolean(cdpRecovery.pending),
              stage: cdpRecovery.stage || 'completed',
            });
          }
          log = { ...result.log, mcpToolCalls: allMcpCalls };
          threadId = result.threadId;
          // Independent verification while the exact SDK thread is still available for repair.
          // No new agent/thread is started and no repaired output is published before PASS.
          if (excelOutputJob && log.turnCompleted && !log.turnFailed && !cdpRecovery.pending) {
            excelVerification = await this.excelVerifier(this.store.getJob(jobId), { installRoot: this.installRoot });
            await emit('excel.verify.result', { status: excelVerification.status, counts: excelVerification.counts,
              checks: (excelVerification.checks || []).filter(c => c.status !== 'PASS').slice(0, 5), attempt: 0 });
            // Recalculate-only UNKNOWN may be repairable; absent business evidence is NOT.
            const repairable = report => report?.status === 'FAIL' ||
              (report?.status === 'UNKNOWN' && (report.checks || []).some(c =>
                ['ROW_FORMULA_CACHE_MISSING', 'SUMMARY_CACHE_MISSING',
                  'CATEGORY_CACHE_MISSING', 'FLAG_CACHE_MISSING'].includes(c.code)) &&
                (report.checks || []).filter(c => c.status === 'UNKNOWN').every(c =>
                  ['ROW_FORMULA_CACHE_MISSING', 'SUMMARY_CACHE_MISSING',
                    'CATEGORY_CACHE_MISSING', 'FLAG_CACHE_MISSING'].includes(c.code)));
            for (let attempt = 1; repairable(excelVerification) &&
                 attempt <= this.excelRepairAttempts && !controller.signal.aborted; attempt++) {
              await emit('excel.repair.started', { attempt, maxAttempts: this.excelRepairAttempts });
              const repaired = await provider.runTurn({
                context: ctx, codex: ctx.codex, workspace: job.workspace,
                prompt: excelRepairPrompt(excelVerification, attempt), thread: result.thread,
                signal: codexController.signal, onEvent: onCodexEvent,
              });
              allMcpCalls.push(...(repaired.log?.mcpToolCalls || []));
              result = repaired;
              log = { ...result.log, mcpToolCalls: allMcpCalls };
              threadId = result.threadId;
              if (log.turnFailed || !log.turnCompleted || cdpRecovery.pending) break;
              excelVerification = await this.excelVerifier(this.store.getJob(jobId), { installRoot: this.installRoot });
              await emit('excel.verify.result', { status: excelVerification.status, counts: excelVerification.counts,
                checks: (excelVerification.checks || []).filter(c => c.status !== 'PASS').slice(0, 5), attempt });
              if (excelVerification.status === 'PASS') await emit('excel.repair.completed', { attempt });
            }
          }
        } finally {
          await ctx.close?.();
        }
      }

      // Mock SDK test mode has no live context to repair. Production goes through the
      // same gate inside the provider context before that context is closed.
      if (excelOutputJob && excelVerification === null && log?.turnCompleted && !log?.turnFailed) {
        excelVerification = await this.excelVerifier(this.store.getJob(jobId), { installRoot: this.installRoot });
        await emit('excel.verify.result', { status: excelVerification.status,
          counts: excelVerification.counts, checks: (excelVerification.checks || []).filter(c => c.status !== 'PASS').slice(0, 5), attempt: 0 });
      }
      if (typeof log?.finalResponse === 'string') log.finalResponse=stripWorkProgress(log.finalResponse);
      await this.store.updateJob(jobId, {
        threadId,
        usage,
        estimatedCost: null,
        ...(excelVerification ? { verificationReport: excelVerification } : {}),
      });

      if (controller.signal.aborted || this.store.getJob(jobId).state === 'cancelled') {
        throw new Error('JOB_CANCELLED');
      }

      if (log.turnFailed || !log.turnCompleted) {
        const described = log.turnFailed
          ? describeError(log.turnFailed)
          : { code: 'CODEX_TURN_INCOMPLETE', stage: 'codex_turn', httpStatus: null, relatedCode: null, safeMessage: 'Codex chưa trả kết quả hoàn chỉnh.', detail: null };
        const state = log.turnFailed ? 'failed' : 'needs_review';
        await this.store.transition(jobId, state, {
          threadId,
          error: described.safeMessage,
          errorCode: described.code,
          errorStage: described.stage,
          errorHttpStatus: described.httpStatus,
          relatedCode: described.relatedCode,
          errorDetail: described.detail,
          result: log.finalResponse || null,
        });
        await emit('job.failed', cloudFailureFields(described));
        return this.store.getJob(jobId);
      }

      if (cdpRecovery?.pending) {
        // The model may have ended its turn without the required native Allow
        // action, or without a successful retry of the original browser call.
        // Never promote that run to completed, regardless of the final prose.
        await this.store.transition(jobId, 'needs_review', {
          threadId,
          error: 'Chrome CDP consent or browser retry was not completed.',
          errorCode: 'CDP_CONSENT_UNRESOLVED',
          errorStage: 'cdp_recovery',
          result: log.finalResponse || null,
        });
        await emit('job.failed', { errorCode: 'CDP_CONSENT_UNRESOLVED', errorStage: 'cdp_recovery' });
        return this.store.getJob(jobId);
      }

      // Codex may recover from a transient MCP "Unknown tool" or CDP attach
      // failure by selecting another working tool. Only an unrecovered failure
      // may override an otherwise completed turn; keep the original safeguards
      // when no later successful MCP tool call is observed.
      const mcpCalls = log.mcpToolCalls || [];
      const unavailable = call => /Unknown tool|CDP_ATTACH_PENDING|CDP_CONSENT_UNRESOLVED|CDP_CONSENT_REQUIRED/i.test(JSON.stringify(call.error || call.result || ''));
      const lastUnavailable = mcpCalls.findLastIndex(unavailable);
      const lastCdpPending = mcpCalls.findLastIndex(call => /CDP_ATTACH_PENDING/i.test(JSON.stringify(call.error || call.result || '')));
      // A desktop observation/click is not proof that CDP attached. Require a
      // successful browser call AFTER the pending response before marking recovery.
      // A browser tool alone is not proof that the CDP Allow sequence ran.
      // Require the tracked Observe -> verified Act -> original browser retry.
      const cdpRecovered = lastCdpPending < 0 ||
        (cdpRecovery?.hadPending === true && cdpRecovery.recovered === true);
      const recovered = lastUnavailable >= 0
        && mcpCalls.slice(lastUnavailable + 1).some(call => call.status === 'completed' && !unavailable(call))
        && cdpRecovered;
      if (lastUnavailable >= 0 && !recovered) {
        await this.store.transition(jobId, 'needs_review', { threadId, error: 'TOOL_RESULT_UNAVAILABLE', errorCode: 'TOOL_RESULT_UNAVAILABLE', errorStage: 'tool_result', result: log.finalResponse || null });
        await emit('job.failed', { errorCode: 'TOOL_RESULT_UNAVAILABLE', errorStage: 'tool_result' });
        return this.store.getJob(jobId);
      }
      const recoveredCount = (recovered ? mcpCalls.filter(unavailable).length : 0) + (Number(log.recoveredToolErrors) || 0);
      if (recoveredCount > 0) await emit('tool.recovered', { recoveredToolErrors: recoveredCount });

      // When disabled, a successful SDK turn transitions directly to completed.
      if (this.enablePostVerification) {
        await this.store.transition(jobId, 'verifying');
        await emit('job.verifying', {});
        const verify = runPostVerify({ ...this.store.getJob(jobId), threadId });
        if (!verify.ok) {
          await this.store.transition(jobId, 'needs_review', {
            result: log.finalResponse,
            error: 'VERIFY_FAILED',
            errorCode: 'VERIFY_FAILED',
            errorStage: 'verify',
            artifacts: verify.checks,
          });
          await emit('job.failed', { errorCode: 'VERIFY_FAILED', errorStage: 'verify' });
          return this.store.getJob(jobId);
        }

        if (excelOutputJob && excelVerification?.status !== 'PASS') {
          const code = excelVerification?.status === 'FAIL' ? 'EXCEL_VERIFY_FAILED' : 'EXCEL_VERIFY_UNKNOWN';
          await this.store.transition(jobId, 'needs_review', {
            result: log.finalResponse || null,
            error: code, errorCode: code, errorStage: 'verify',
            verificationReport: excelVerification || { status: 'UNKNOWN', checks: [] },
          });
          await emit('job.failed', { errorCode: code, errorStage: 'verify' });
          return this.store.getJob(jobId);
        }
      }
      if (controller.signal.aborted || this.store.getJob(jobId).state === 'cancelled') throw new Error('JOB_CANCELLED');
      await this.store.transition(jobId, 'completed', {
        result: log.finalResponse,
        error: null,
      });
      await emit('job.completed', { resultPreview: String(log.finalResponse).slice(0, 500) });
      return this.store.getJob(jobId);
    } catch (error) {
      // A cancelled in-flight SDK turn usually has no turn.completed event.
      // Recover the latest REAL token_count counters from its Codex journal;
      // never invent zero tokens or count a prior resumed thread's lifetime.
      if(activeCodexHome && activeThreadId){
        try {
          const latest=await readCodexSessionTotals(activeCodexHome,activeThreadId);
          const recovered=reconcileSessionUsage({
            initialUsage,currentUsage:usage,baseline:sessionBaseline,
            latest,resumed:resumedSession
          });
          if(recovered&&JSON.stringify(recovered)!==JSON.stringify(usage)){
            usage=recovered;
            await this.store.updateJob(jobId,{usage});
            await emit('usage.updated',{usage});
          }
        } catch { /* Preserve already-reported SDK usage on journal failure. */ }
      }
      const described = browserRetryBlocked ? {
        code: 'BROWSER_RETRY_EXHAUSTED',
        stage: 'browser_tool',
        httpStatus: null,
        relatedCode: browserRetryBlocked.reason,
        safeMessage: 'Đã dừng thao tác trình duyệt do lặp lại cùng lỗi, tránh tiêu tốn thêm token.',
        detail: 'Repeated browser tool failure: ' + browserRetryBlocked.tool +
          ', attempts=' + browserRetryBlocked.failuresForTarget,
        stateHint: 'needs_review'
      } : describeError(error);
      const raw = String(error?.message || error);
      let state = controller.signal.aborted || described.code === 'cancelled'
        ? 'cancelled'
        : (described.stateHint === 'needs_review' || raw.includes('VERIFY') ? 'needs_review' : 'failed');
      // Admission failed before SDK execution; starting has no needs_review edge.
      if (state === 'needs_review' && this.store.getJob(jobId)?.state === 'starting') state = 'failed';
      const fields = state === 'cancelled'
        ? { code: 'cancelled', stage: 'runner', httpStatus: null, relatedCode: null, safeMessage: 'Đã hủy.', detail: null }
        : described;
      if (usage) await this.store.updateJob(jobId, { usage }).catch(() => {});
      if (this.store.getJob(jobId)?.state !== 'cancelled') {
        await this.store.transition(jobId, state, {
          error: fields.safeMessage,
          errorCode: fields.code,
          errorStage: fields.stage,
          errorHttpStatus: fields.httpStatus,
          relatedCode: fields.relatedCode,
          errorDetail: fields.detail,
        }).catch(() => {});
        await emit(state === 'cancelled' ? 'job.cancelled' : 'job.failed', cloudFailureFields(fields));
      }
      throw error;
    } finally {
      // Local telemetry only: never alter job state, credits or SDK execution.
      if (!isClaude && !isPi && activeCodexHome && activeThreadId) {
        try {
          await writeModelUsage({
            jobsDir: this.store.jobsDir, jobId, codexHome: activeCodexHome,
            threadId: activeThreadId, since: job.createdAt, model: job.model,
          });
        } catch { /* Missing or corrupt journal must not fail an otherwise valid job. */ }
      }
      this.activeControllers.delete(jobId);
      await this.store.releaseRunLock(jobId, executionToken);
      await releaseMaintenance?.();
    }
  }

  _toolTracker(emit) {
    if (!this._emitTrackers) this._emitTrackers = new WeakMap();
    let tracker = this._emitTrackers.get(emit);
    if (!tracker) {
      tracker = { seq: 0, byId: new Map(), byTool: new Map() };
      this._emitTrackers.set(emit, tracker);
    }
    return tracker;
  }

  _emitUnifiedTool(emit, type, item, runtime = 'codex') {
    const tracker = this._toolTracker(emit);
    const toolKey = item?.type === 'command_execution' ? 'terminal'
      : item?.type === 'file_change' ? 'file_edit'
      : (typeof item?.tool === 'string' && item.tool ? item.tool : 'unknown');
    const explicitId = typeof item?.id === 'string' && item.id ? item.id : null;
    if (type === 'tool.started') {
      const toolCallId = explicitId || `${runtime}-${toolKey}-${++tracker.seq}`;
      const startedAt = new Date().toISOString();
      const entry = { toolCallId, startedAt };
      if (explicitId) tracker.byId.set(explicitId, entry);
      else {
        if (!tracker.byTool.has(toolKey)) tracker.byTool.set(toolKey, []);
        tracker.byTool.get(toolKey).push(entry);
      }
      return emit(type, buildUnifiedToolPayload(item, type, { runtime, toolCallId, startedAt }));
    }
    let entry = null;
    if (explicitId && tracker.byId.has(explicitId)) {
      entry = tracker.byId.get(explicitId);
      tracker.byId.delete(explicitId);
    } else if (!explicitId && tracker.byTool.get(toolKey)?.length) {
      entry = tracker.byTool.get(toolKey).shift();
    }
    const toolCallId = explicitId || entry?.toolCallId || `${runtime}-${toolKey}-${++tracker.seq}`;
    const startedAt = entry?.startedAt || null;
    const endedAt = new Date().toISOString();
    return emit(type, buildUnifiedToolPayload(item, type, { runtime, toolCallId, startedAt, endedAt }));
  }

  async _mapClaudeEvent(emit, event, runtime = 'claude') {
    if (event.type === 'session.started') return emit('thread.started', { threadId: event.sessionId });
    if (event.type === 'assistant.delta') return;
    if (event.type === 'assistant.message') {
      const preview = stripWorkProgress(String(event.text || '')).slice(0, 300);
      return preview ? emit('agent.message', { preview }) : undefined;
    }
    if (event.type === 'usage.detail') return emit('usage.detail', { provider: 'anthropic', cacheCreationInputTokens: event.cacheCreationInputTokens });
    if (!event.item) return;
    const item = event.item;
    const unusable = /Unknown tool|CDP_ATTACH_PENDING/i.test(JSON.stringify(item.error || item.result || ''));
    const type = event.type === 'tool.started' ? 'tool.started'
      : item.status === 'completed' && !unusable ? 'tool.completed' : 'tool.failed';
    return this._emitUnifiedTool(emit, type, item, runtime);
  }

  async _mapCodexEvent(emit, event) {
    switch (event.type) {
      case 'thread.started':
        await emit('thread.started', { threadId: event.thread_id });
        break;
      case 'item.started':
        if ((event.item?.type === 'mcp_tool_call' && typeof event.item.tool === 'string')
          || event.item?.type === 'command_execution'
          || event.item?.type === 'file_change') {
          await this._emitUnifiedTool(emit, 'tool.started', event.item, 'codex');
        }
        break;
      case 'item.completed':
        if (event.item?.type === 'agent_message') {
          const preview = stripWorkProgress(String(event.item.text || '')).slice(0, 300);
          if (preview) await emit('agent.message', { preview });
        } else if (event.item?.type === 'mcp_tool_call') {
          const unusable = /Unknown tool|CDP_ATTACH_PENDING/i.test(JSON.stringify(event.item.error || event.item.result || ''));
          const type = event.item.status === 'completed' && !unusable ? 'tool.completed' : 'tool.failed';
          await this._emitUnifiedTool(emit, type, event.item, 'codex');
        } else if (event.item?.type === 'command_execution' || event.item?.type === 'file_change') {
          const type = event.item.status === 'completed' ? 'tool.completed' : 'tool.failed';
          await this._emitUnifiedTool(emit, type, event.item, 'codex');
        }
        break;
      case 'turn.completed':
        // rememberUsage() persists and emits the cumulative snapshot.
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

  async resumeJob(jobId,{apiKey=null}={}) {
    const job = this.store.getJob(jobId);
    if (!job) throw new Error('JOB_NOT_FOUND');
    if (!job.threadId) throw new Error('NO_THREAD_TO_RESUME');
    if (job.state !== 'needs_review' && job.state !== 'failed') {
      throw new Error(`RESUME_NOT_ALLOWED:${job.state}`);
    }
    await this.store.transition(jobId, 'queued', { error: null, resumeRequested: true });
    return this.runJob(jobId,{apiKey});
  }
}


