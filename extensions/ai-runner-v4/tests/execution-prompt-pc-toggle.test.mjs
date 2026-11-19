import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExecutionPrompt } from '../lib/execution-prompt.mjs';

test('OFF -> ON -> OFF snapshots override earlier permissions in one resumed Codex thread', () => {
  const job = { remoteToolsEnabled: false };
  const off1 = buildExecutionPrompt(job, 'Read this text');
  assert.match(off1, /THIS JOB: OFF/);
  assert.match(off1, /Do not call browser__\*/);
  assert.match(off1, /An earlier ON state/);
  job.remoteToolsEnabled = true;
  const on = buildExecutionPrompt(job, 'Open YouTube');
  assert.match(on, /THIS JOB: ON/);
  assert.match(on, /Any OFF restrictions in earlier turns/);
  assert.doesNotMatch(on, /THIS JOB: OFF/);
  job.remoteToolsEnabled = false;
  const off2 = buildExecutionPrompt(job, 'Summarize');
  assert.match(off2, /THIS JOB: OFF/);
  assert.doesNotMatch(off2, /THIS JOB: ON/);
  assert.ok(on.endsWith('User task:\nOpen YouTube'));
  assert.ok(off2.endsWith('User task:\nSummarize'));
});

test('an absent or invalid PC flag fails closed in execution instructions', () => {
  for (const permission of [undefined, null, 'true', 0]) {
    const prompt = buildExecutionPrompt({ remoteToolsEnabled: permission }, 'Click a link');
    assert.match(prompt, /THIS JOB: OFF/);
  }
});

test('execution prompt separates web tab browser__* tools from native desktop__* tools and defaults includeScreenshot: false', () => {
  const prompt = buildExecutionPrompt({ remoteToolsEnabled: true }, 'Send message on Zalo Web');
  assert.match(prompt, /ALWAYS stay within browser__Observe and browser__Act/);
  assert.match(prompt, /Do NOT switch to gateway_desktop_acquire, desktop__Observe, or desktop__Act to click web elements/);
  assert.match(prompt, /Reserve desktop__Observe and desktop__Act strictly for/);
  assert.match(prompt, /includeScreenshot: false/);
});
