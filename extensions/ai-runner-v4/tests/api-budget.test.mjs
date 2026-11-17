#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  ApiBudgetTracker,
  BudgetExceededError,
  BudgetApprovalError,
  parseApprovalJson,
  estimateUsdFromUsage,
  consumeCodexStreamWithBudget,
  assertApprovalNotExpired,
} from '../lib/api-budget.mjs';

const pricing = {
  inputUsdPer1M: 1,
  cachedInputUsdPer1M: 0.1,
  outputUsdPer1M: 2,
  reasoningOutputUsdPer1M: 2,
};

const sampleApproval = {
  purpose: 'unit-test',
  model: 'gpt-5.6-terra',
  budget: {
    maxInputTokens: 1000,
    maxOutputTokens: 200,
    maxUsd: 0.05,
    maxApiCalls: 3,
    maxDurationMs: 60_000,
  },
};

async function testExpiredApproval() {
  const expired = {
    ...sampleApproval,
    expiresAt: new Date(Date.now() - 1000).toISOString(),
  };
  assert.throws(() => parseApprovalJson(JSON.stringify(expired)), BudgetApprovalError);
}

async function testPreflightReservation() {
  process.env.LINSUMI_API_PRICING_VERIFIED = '1';
  const tracker = new ApiBudgetTracker(parseApprovalJson(JSON.stringify(sampleApproval)), { pricing });
  tracker.assertCanStart();
  assert.throws(
    () => tracker.reserveForTurn({ estimatedInputTokens: 1001, estimatedOutputTokens: 1 }),
    BudgetExceededError,
  );
}

async function testStreamingBudgetAbort() {
  process.env.LINSUMI_API_PRICING_VERIFIED = '1';
  const tight = {
    ...sampleApproval,
    budget: { ...sampleApproval.budget, maxOutputTokens: 5 },
  };
  const tracker = new ApiBudgetTracker(parseApprovalJson(JSON.stringify(tight)), { pricing });

  async function* events() {
    yield { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 10 } };
  }

  await assert.rejects(async () => {
    for await (const _ of consumeCodexStreamWithBudget(events(), tracker, { turnId: 't' })) {
      // drain
    }
  }, BudgetExceededError);
}

async function testAbortWithoutUsage() {
  process.env.LINSUMI_API_PRICING_VERIFIED = '1';
  const tracker = new ApiBudgetTracker(parseApprovalJson(JSON.stringify(sampleApproval)), { pricing });
  tracker.assertCanStartTurn();
  tracker.recordTurn({ testId: 'abort', usage: null, aborted: true });
  assert.throws(() => tracker.assertCanStartTurn(), BudgetExceededError);
}

async function testResumeAfterBudget() {
  process.env.LINSUMI_API_PRICING_VERIFIED = '1';
  const tracker = new ApiBudgetTracker(parseApprovalJson(JSON.stringify(sampleApproval)), { pricing });
  tracker.markAborted();
  assert.throws(() => tracker.assertCanResume(), BudgetExceededError);
}

async function main() {
  const a = parseApprovalJson(JSON.stringify(sampleApproval));
  assert.equal(a.model, 'gpt-5.6-terra');
  assert.equal(parseApprovalJson(JSON.stringify({ ...sampleApproval, model: 'gpt-4' })).model, 'gpt-4');
  assert.throws(() => parseApprovalJson(JSON.stringify({ ...sampleApproval, model: 'bad model!' })), BudgetApprovalError);

  await testExpiredApproval();
  await testPreflightReservation();
  await testStreamingBudgetAbort();
  await testAbortWithoutUsage();
  await testResumeAfterBudget();

  const usd = estimateUsdFromUsage({
    input_tokens: 1_000_000,
    cached_input_tokens: 500_000,
    output_tokens: 100_000,
    reasoning_output_tokens: 0,
  }, pricing);
  assert.ok(usd > 0);

  assertApprovalNotExpired({ expiresAt: new Date(Date.now() + 60_000).toISOString() });

  console.log(JSON.stringify({ ok: true, suite: 'api-budget', tests: 8 }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
