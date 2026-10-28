import { randomUUID } from 'node:crypto';
import {
  buildCodexClient,
  collectStreamEvents,
  defaultThreadOptions,
  resolveCodexModel,
  DEFAULT_CODEX_MODEL,
} from '../spikes/lib/codex-runtime.mjs';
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

  async createContext({ workspace, toolProfile, gatewayPort, gatewayToken, extraTools }) {
    const ctx = await buildCodexClient({
      workspace,
      port: gatewayPort,
      gatewayToken,
      toolProfile,
      extraTools,
      provisionSkills: false,
    });
    return ctx;
  }

  buildBudgetTracker(approvalRaw) {
    const approval = typeof approvalRaw === 'string' ? parseApprovalJson(approvalRaw) : approvalRaw;
    const pricing = loadPricingConfig();
    return new ApiBudgetTracker(approval, { pricing });
  }

  startThread(codex, workspace, extra = {}) {
    const model = resolveCodexModel();
    if (model !== REQUIRED_MODEL) {
      throw new Error(`MODEL_NOT_ALLOWED:${model}`);
    }
    return codex.startThread(defaultThreadOptions(workspace, extra));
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
