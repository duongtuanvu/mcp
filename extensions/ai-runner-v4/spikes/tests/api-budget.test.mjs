#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  ApiBudgetTracker,
  BudgetExceededError,
  BudgetApprovalError,
  parseApprovalJson,
  estimateUsdFromUsage,
  mergeUsage,
} from '../../lib/api-budget.mjs';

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

function testParseApproval() {
  const a = parseApprovalJson(JSON.stringify(sampleApproval));
  assert.equal(a.model, 'gpt-5.6-terra');
  assert.equal(a.budget.maxApiCalls, 3);
  assert.equal(parseApprovalJson(JSON.stringify({ ...sampleApproval, model: 'gpt-4' })).model, 'gpt-4');
  assert.throws(() => parseApprovalJson(JSON.stringify({ ...sampleApproval, model: 'bad model!' })), BudgetApprovalError);
}

function testBudgetEnforcement() {
  const pricing = {
    inputUsdPer1M: 1,
    cachedInputUsdPer1M: 0.1,
    outputUsdPer1M: 2,
    reasoningOutputUsdPer1M: 2,
  };
  process.env.LINSUMI_API_PRICING_VERIFIED = '1';
  const tracker = new ApiBudgetTracker(parseApprovalJson(JSON.stringify(sampleApproval)), { pricing });
  tracker.assertCanStart();
  tracker.reserveForTurn({ estimatedInputTokens: 100, estimatedOutputTokens: 10 });
  tracker.clearReservation();
  tracker.recordTurn({
    testId: 't1',
    usage: { input_tokens: 900, output_tokens: 50, cached_input_tokens: 0 },
  });
  assert.throws(() => {
    tracker.recordTurn({
      testId: 't2',
      usage: { input_tokens: 200, output_tokens: 0 },
    });
  }, BudgetExceededError);
}

function testEstimateUsd() {
  const pricing = {
    inputUsdPer1M: 10,
    cachedInputUsdPer1M: 1,
    outputUsdPer1M: 20,
    reasoningOutputUsdPer1M: 20,
  };
  const usd = estimateUsdFromUsage({
    input_tokens: 1_000_000,
    cached_input_tokens: 500_000,
    output_tokens: 100_000,
    reasoning_output_tokens: 0,
  }, pricing);
  assert.ok(usd > 0);
  const merged = mergeUsage({ input_tokens: 1 }, { input_tokens: 2, output_tokens: 1 });
  assert.equal(merged.input_tokens, 3);
}

testParseApproval();
testBudgetEnforcement();
testEstimateUsd();
console.log(JSON.stringify({ ok: true, tests: 3 }));
