import { randomUUID } from 'node:crypto';
import {
  buildCodexClient,
  collectStreamEvents,
  defaultThreadOptions,
  resolveCodexModel,
  DEFAULT_CODEX_MODEL,
} from './codex-runtime.mjs';
import {
  ApiBudgetTracker,
  consumeCodexStreamWithBudget,
  loadPricingConfig,
  parseApprovalJson,
  REQUIRED_MODEL,
} from './api-budget.mjs';
import { createEventEmitter } from './runner-events.mjs';

export class CodexProvider {
  constructor(options = {}) {
    this.options = options;
  }

  async createContext({ workspace, gatewayPort, gatewayToken, remoteToolsEnabled = true, aiProvider = 'openai', model = null, apiKey = null }) {
    const ctx = await buildCodexClient({
      workspace,
      port: gatewayPort,
      gatewayToken,
      remoteToolsEnabled,
      aiProvider,
      model,
      apiKey,
      provisionSkills: false,
    });
    return ctx;
  }

  resumeThread(context, id, workspace, extra = {}) {
    return context.codex.resumeThread(id, defaultThreadOptions(workspace, extra));
  }

  buildBudgetTracker(approvalRaw) {
    const approval = typeof approvalRaw === 'string' ? parseApprovalJson(approvalRaw) : approvalRaw;
    const pricing = loadPricingConfig();
    return new ApiBudgetTracker(approval, { pricing });
  }

  startThread(codex, workspace, extra = {}) {
    return codex.startThread(defaultThreadOptions(workspace,{...extra,model:resolveCodexModel(extra.model)}));
  }

  async runTurn({
    codex,
    workspace,
    prompt,
    thread = null,
    budgetTracker = null,
    signal = null,
    onEvent = null,
    threadExtra = {},
  }) {
    const activeThread = thread || this.startThread(codex, workspace, threadExtra);
    if (budgetTracker) {
      budgetTracker.assertCanStartTurn();
      budgetTracker.reserveForTurn({ estimatedInputTokens: 4096, estimatedOutputTokens: 512 });
    }
    const turnId = randomUUID();
    const { events } = await activeThread.runStreamed(prompt, { signal });

    const stream = budgetTracker
      ? consumeCodexStreamWithBudget(events, budgetTracker, { signal, turnId })
      : events;

    const forwarded = [];
    for await (const event of stream) {
      if (onEvent) await onEvent(event);
      forwarded.push(event);
    }

    async function* replay() {
      for (const e of forwarded) yield e;
    }
    const log = await collectStreamEvents(replay());
    return { thread: activeThread, log, threadId: activeThread.id || log.threadId };
  }
}

export { DEFAULT_CODEX_MODEL, REQUIRED_MODEL, collectStreamEvents, defaultThreadOptions };
