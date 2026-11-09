import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PRICING_PATH = path.join(LIB_DIR, 'api-pricing.json');

export const REQUIRED_MODEL = 'gpt-5.6-terra';

/** Codex SDK 0.164.0 reports usage on `turn.completed` only — not per internal model hop. */
export const BUDGET_ENFORCEMENT_NOTE = 'Runner enforces limits at turn boundaries and via AbortSignal; cannot hard-cap intra-turn model hops without SDK support.';

export class BudgetExceededError extends Error {
  constructor(code, detail = {}) {
    super(code);
    this.name = 'BudgetExceededError';
    this.code = code;
    this.detail = detail;
  }
}

export class BudgetApprovalError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = 'BudgetApprovalError';
    this.detail = detail;
  }
}

function assertPositiveInt(name, value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1 || !Number.isInteger(n)) {
    throw new BudgetApprovalError(`Invalid budget field: ${name}`);
  }
  return n;
}

function assertPositiveNumber(name, value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    throw new BudgetApprovalError(`Invalid budget field: ${name}`);
  }
  return n;
}

export function parseApprovalJson(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new BudgetApprovalError('Missing approval payload');
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    throw new BudgetApprovalError('Approval payload is not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new BudgetApprovalError('Approval payload must be an object');
  }
  const model = String(parsed.model || '').trim();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(model))throw new BudgetApprovalError('Invalid model in approval payload');
  const purpose = String(parsed.purpose || '').trim();
  if (!purpose) throw new BudgetApprovalError('Approval must include purpose');

  const b = parsed.budget;
  if (!b || typeof b !== 'object') throw new BudgetApprovalError('Approval must include budget object');

  const limits = {
    maxInputTokens: assertPositiveInt('maxInputTokens', b.maxInputTokens),
    maxOutputTokens: assertPositiveInt('maxOutputTokens', b.maxOutputTokens),
    maxUsd: assertPositiveNumber('maxUsd', b.maxUsd),
    maxApiCalls: assertPositiveInt('maxApiCalls', b.maxApiCalls),
    maxDurationMs: assertPositiveInt('maxDurationMs', b.maxDurationMs),
  };

  const approval = {
    purpose,
    model,
    budget: limits,
    approvedBy: parsed.approvedBy ? String(parsed.approvedBy) : undefined,
    approvedAt: parsed.approvedAt ? String(parsed.approvedAt) : undefined,
    expiresAt: parsed.expiresAt ? String(parsed.expiresAt) : undefined,
    approvalId: parsed.approvalId ? String(parsed.approvalId) : undefined,
  };
  assertApprovalNotExpired(approval);
  return approval;
}

export function assertApprovalNotExpired(approval) {
  if (!approval?.expiresAt) return;
  const exp = Date.parse(approval.expiresAt);
  if (!Number.isFinite(exp)) {
    throw new BudgetApprovalError('Invalid expiresAt on approval');
  }
  if (Date.now() > exp) {
    throw new BudgetApprovalError('APPROVAL_EXPIRED', { expiresAt: approval.expiresAt });
  }
}

export function loadPricingConfig(pricingPath = DEFAULT_PRICING_PATH, model = REQUIRED_MODEL) {
  const raw = fs.readFileSync(pricingPath, 'utf8');
  const cfg = JSON.parse(raw);
  const entry = cfg?.models?.[model];
  if (!entry) return null;
  const { inputUsdPer1M, cachedInputUsdPer1M, outputUsdPer1M, reasoningOutputUsdPer1M } = entry;
  if (
    inputUsdPer1M == null
    || cachedInputUsdPer1M == null
    || outputUsdPer1M == null
    || reasoningOutputUsdPer1M == null
  ) {
    return null;
  }
  return {
    inputUsdPer1M: Number(inputUsdPer1M),
    cachedInputUsdPer1M: Number(cachedInputUsdPer1M),
    outputUsdPer1M: Number(outputUsdPer1M),
    reasoningOutputUsdPer1M: Number(reasoningOutputUsdPer1M),
  };
}

export function estimateUsdFromUsage(usage, pricing) {
  if (!usage || !pricing) return null;
  const nonCachedInput = Math.max(
    0,
    (usage.input_tokens || 0) - (usage.cached_input_tokens || 0) - (usage.cache_write_input_tokens || 0),
  );
  const cached = usage.cached_input_tokens || 0;
  const cacheWrite = usage.cache_write_input_tokens || 0;
  const output = usage.output_tokens || 0;
  const reasoning = usage.reasoning_output_tokens || 0;
  const usd = (
    (nonCachedInput / 1e6) * pricing.inputUsdPer1M
    + (cached / 1e6) * pricing.cachedInputUsdPer1M
    + (cacheWrite / 1e6) * pricing.inputUsdPer1M
    + (output / 1e6) * pricing.outputUsdPer1M
    + (reasoning / 1e6) * pricing.reasoningOutputUsdPer1M
  );
  return Math.round(usd * 1e6) / 1e6;
}

export function normalizeUsage(usage) {
  if (!usage) {
    return {
      input_tokens: 0,
      cached_input_tokens: 0,
      cache_write_input_tokens: 0,
      output_tokens: 0,
      reasoning_output_tokens: 0,
    };
  }
  return {
    input_tokens: usage.input_tokens || 0,
    cached_input_tokens: usage.cached_input_tokens || 0,
    cache_write_input_tokens: usage.cache_write_input_tokens || 0,
    output_tokens: usage.output_tokens || 0,
    reasoning_output_tokens: usage.reasoning_output_tokens || 0,
  };
}

export function mergeUsage(a, b) {
  const x = normalizeUsage(a);
  const y = normalizeUsage(b);
  return {
    input_tokens: x.input_tokens + y.input_tokens,
    cached_input_tokens: x.cached_input_tokens + y.cached_input_tokens,
    cache_write_input_tokens: x.cache_write_input_tokens + y.cache_write_input_tokens,
    output_tokens: x.output_tokens + y.output_tokens,
    reasoning_output_tokens: x.reasoning_output_tokens + y.reasoning_output_tokens,
  };
}

export class ApiBudgetTracker {
  constructor(approval, options = {}) {
    this.approval = approval;
    this.limits = approval.budget;
    this.pricing = options.pricing ?? null;
    this.startedAtMs = options.startedAtMs ?? Date.now();
    this.totals = normalizeUsage(null);
    this.apiCalls = 0;
    this.turns = [];
    this.aborted = false;
    this.reservedInputTokens = 0;
    this.reservedOutputTokens = 0;
  }

  elapsedMs() {
    return Date.now() - this.startedAtMs;
  }

  assertCanStart() {
    assertApprovalNotExpired(this.approval);
    if (process.env.LINSUMI_API_PRICING_VERIFIED !== '1') {
      throw new BudgetApprovalError(
        'Set LINSUMI_API_PRICING_VERIFIED=1 after verifying extensions/ai-runner-v4/lib/api-pricing.json',
      );
    }
    if (!this.pricing) {
      throw new BudgetApprovalError(
        'Pricing for gpt-5.6-terra is incomplete in api-pricing.json; cannot estimate USD — paid run refused',
      );
    }
    this.assertWithinLimits();
  }

  assertWithinLimits() {
    if (this.aborted) throw new BudgetExceededError('BUDGET_ABORTED');
    if (this.apiCalls >= this.limits.maxApiCalls) {
      throw new BudgetExceededError('MAX_API_CALLS', { max: this.limits.maxApiCalls });
    }
    if (this.elapsedMs() >= this.limits.maxDurationMs) {
      throw new BudgetExceededError('MAX_DURATION', { maxDurationMs: this.limits.maxDurationMs });
    }
    const projectedIn = this.totals.input_tokens + this.reservedInputTokens;
    const projectedOut = this.totals.output_tokens + this.reservedOutputTokens;
    if (projectedIn >= this.limits.maxInputTokens) {
      throw new BudgetExceededError('MAX_INPUT_TOKENS', { max: this.limits.maxInputTokens, current: projectedIn });
    }
    if (projectedOut >= this.limits.maxOutputTokens) {
      throw new BudgetExceededError('MAX_OUTPUT_TOKENS', { max: this.limits.maxOutputTokens, current: projectedOut });
    }
    const est = estimateUsdFromUsage({
      ...this.totals,
      input_tokens: projectedIn,
      output_tokens: projectedOut,
    }, this.pricing);
    if (est != null && est > this.limits.maxUsd) {
      throw new BudgetExceededError('MAX_USD', { maxUsd: this.limits.maxUsd, currentUsd: est });
    }
  }

  /** Conservative reservation before a turn starts (SDK has no streaming usage). */
  reserveForTurn({ estimatedInputTokens = 0, estimatedOutputTokens = 0 } = {}) {
    this.assertCanStartTurn();
    this.reservedInputTokens = Math.max(0, estimatedInputTokens);
    this.reservedOutputTokens = Math.max(0, estimatedOutputTokens);
    this.assertWithinLimits();
  }

  clearReservation() {
    this.reservedInputTokens = 0;
    this.reservedOutputTokens = 0;
  }

  assertCanStartTurn() {
    assertApprovalNotExpired(this.approval);
    this.assertWithinLimits();
  }

  recordTurn({ testId, usage, aborted = false }) {
    this.clearReservation();
    this.apiCalls += 1;
    const u = normalizeUsage(usage);
    this.totals = mergeUsage(this.totals, u);
    const turn = {
      testId,
      at: new Date().toISOString(),
      usage: u,
      cumulative: { ...this.totals },
      estimatedUsd: estimateUsdFromUsage(this.totals, this.pricing),
    };
    this.turns.push(turn);
    if (aborted) this.aborted = true;
    this.assertAfterTurn();
    return turn;
  }

  assertAfterTurn() {
    if (this.totals.input_tokens > this.limits.maxInputTokens) {
      throw new BudgetExceededError('MAX_INPUT_TOKENS', { max: this.limits.maxInputTokens, current: this.totals.input_tokens });
    }
    if (this.totals.output_tokens > this.limits.maxOutputTokens) {
      throw new BudgetExceededError('MAX_OUTPUT_TOKENS', { max: this.limits.maxOutputTokens, current: this.totals.output_tokens });
    }
    const est = estimateUsdFromUsage(this.totals, this.pricing);
    if (est != null && est > this.limits.maxUsd) {
      throw new BudgetExceededError('MAX_USD', { maxUsd: this.limits.maxUsd, currentUsd: est });
    }
    if (this.apiCalls > this.limits.maxApiCalls) {
      throw new BudgetExceededError('MAX_API_CALLS', { max: this.limits.maxApiCalls });
    }
    if (this.elapsedMs() > this.limits.maxDurationMs) {
      throw new BudgetExceededError('MAX_DURATION', { maxDurationMs: this.limits.maxDurationMs });
    }
  }

  markAborted() {
    this.aborted = true;
  }

  assertCanResume() {
    assertApprovalNotExpired(this.approval);
    if (this.aborted) throw new BudgetExceededError('BUDGET_ABORTED');
    this.assertWithinLimits();
  }

  toReportSection() {
    return {
      purpose: this.approval.purpose,
      model: this.approval.model,
      limits: this.limits,
      totals: this.totals,
      estimatedUsd: estimateUsdFromUsage(this.totals, this.pricing),
      apiCalls: this.apiCalls,
      durationMs: this.elapsedMs(),
      turns: this.turns,
      enforcementNote: BUDGET_ENFORCEMENT_NOTE,
    };
  }
}

/**
 * Wrap Codex thread events: abort turn when budget exceeded; record usage on turn.completed.
 */
export async function* consumeCodexStreamWithBudget(events, tracker, { signal, turnId } = {}) {
  let usage = null;
  let turnFailed = null;
  let turnCompleted = false;
  const deadline = tracker.startedAtMs + tracker.limits.maxDurationMs;

  for await (const event of events) {
    if (signal?.aborted) {
      tracker.markAborted();
      throw new BudgetExceededError('ABORTED');
    }
    if (Date.now() > deadline) {
      tracker.markAborted();
      throw new BudgetExceededError('MAX_DURATION', { maxDurationMs: tracker.limits.maxDurationMs });
    }

    if (event.type === 'turn.completed') {
      turnCompleted = true;
      usage = event.usage;
      tracker.recordTurn({ testId: turnId, usage });
    } else if (event.type === 'turn.failed') {
      turnFailed = event.error?.message || 'turn.failed';
      tracker.recordTurn({ testId: turnId, usage: null, aborted: true });
    }
    yield event;
  }

  if (!turnCompleted && !turnFailed) {
    tracker.recordTurn({ testId: turnId, usage: null, aborted: Boolean(signal?.aborted) });
  }
}

export function loadApprovalFromEnv() {
  const raw = process.env.LINSUMI_P0_AI_APPROVAL || process.env.LINSUMI_API_BUDGET_APPROVAL;
  return parseApprovalJson(raw);
}
