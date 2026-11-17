#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { assertTransition } from '../lib/state-machine.mjs';
import { redactSecrets } from '../lib/sanitize.mjs';
import { JobStore } from '../lib/job-store.mjs';
import { MockCodexProvider } from '../lib/mock-codex-provider.mjs';

async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-runner-'));
  try {
    await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  assert.throws(() => assertTransition('completed', 'running'));
  assert.doesNotThrow(() => assertTransition('running', 'completed'));
  assert.equal(redactSecrets('Bearer abcdef12345678901234567890').includes('[REDACTED]'), true);

  await withTempDir(async (dataDir) => {
    const runner = new LocalJobRunner({ dataDir, useMock: true, enablePostVerification: true });
    await runner.init();

    const ws = path.join(dataDir, 'ws');
    const job = await runner.createJob({
      prompt: 'List tools',
      workspace: ws,
      toolProfile: 'smoke_mcp',
      verify: { fileMustExist: path.join(ws, 'missing.txt') },
    });
    assert.equal(job.state, 'queued');

    const done = await runner.runJob(job.jobId);
    assert.equal(done.state, 'needs_review');

    const events = runner.getEvents(job.jobId);
    assert.ok(events.some((e) => e.type === 'job.created'));
    assert.ok(events.some((e) => e.type === 'tool.completed'));

    await assert.rejects(() => runner.runJob(job.jobId), /TERMINAL|RUNNING/);

    // Independent post-verification is disabled by default for normal jobs.
    const directRunner = new LocalJobRunner({
      dataDir: path.join(dataDir, 'no-post-verify'), useMock: true,
      enablePostVerification: false, enforceExcelVerify: true,
      excelVerifier: () => { throw Error('VERIFIER_SHOULD_NOT_RUN'); },
    });
    await directRunner.init();
    const directJob = await directRunner.createJob({
      prompt: 'Create an Excel workbook using attached data',
      workspace: path.join(dataDir, 'direct-ws'),
      verify: { fileMustExist: path.join(dataDir, 'absent.xlsx') },
    });
    const directlyCompleted = await directRunner.runJob(directJob.jobId);
    assert.equal(directlyCompleted.state, 'completed');
    const directEvents = directRunner.getEvents(directJob.jobId);
    assert.equal(directEvents.some(e => e.type === 'job.verifying'), false);
    assert.equal(directEvents.some(e => e.type === 'excel.verify.result'), false);

    const store = new JobStore(dataDir);
    const j2 = await store.createJob({ prompt: 'x', workspace: ws, toolProfile: 'file' });
    const t1 = await store.tryAcquireRunLock(j2.jobId, 'exec-1');
    const t2 = await store.tryAcquireRunLock(j2.jobId, 'exec-2');
    assert.equal(t1, true);
    assert.equal(t2, false);
    await store.releaseRunLock(j2.jobId);

    // The default mock turn may finish before the timer on fast CI runners.
    // Use a delayed fixture, not a race against the wall clock.
    const cancelRunner = new LocalJobRunner({ dataDir, useMock:true, mockProvider:new MockCodexProvider({delayMs:250}) });
    await cancelRunner.init();
    const j3 = await cancelRunner.createJob({ prompt: 'cancel me', workspace: ws, toolProfile: 'file' });
    const p = cancelRunner.runJob(j3.jobId).catch(() => {});
    await new Promise((r) => setTimeout(r, 5));
    await cancelRunner.cancelJob(j3.jobId);
    await p;
    const cancelled = cancelRunner.getJob(j3.jobId);
    assert.equal(cancelled.state, 'cancelled');
    assert.equal(cancelRunner.getEvents(j3.jobId).some(e => e.type === 'job.completed'), false);

    const provider = new MockCodexProvider({ failTurn: true });
    const resumeRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: provider });
    const resumable = await resumeRunner.createJob({ prompt: 'once only', workspace: ws });
    assert.equal((await resumeRunner.runJob(resumable.jobId)).state, 'failed');
    const originalThread = resumeRunner.getJob(resumable.jobId).threadId;
    assert.ok(originalThread);
    provider.failTurn = false;
    provider.startThread = () => { throw Error('NEW_THREAD_ON_RESUME'); };
    const resumed = await resumeRunner.resumeJob(resumable.jobId);
    assert.equal(resumed.state, 'completed');
    assert.equal(resumed.threadId, originalThread);
    assert.equal(provider.threads.size, 1);

    const badToolRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: new MockCodexProvider({ toolResult: { content: [{ type: 'text', text: 'Unknown tool' }] } }) });
    const badTool = await badToolRunner.createJob({ prompt: 'tool must exist', workspace: ws });
    assert.equal((await badToolRunner.runJob(badTool.jobId)).state, 'needs_review');
    assert.equal(badToolRunner.getEvents(badTool.jobId).some(e => e.type === 'tool.completed'), false);

    const turns = [
      { usage: { input_tokens: 4, output_tokens: 2, cache_write_input_tokens: 9 }, fail: true },
      { usage: { input_tokens: 1, output_tokens: 1, cached_input_tokens: 0 }, fail: false },
    ];
    let turnIndex = 0;
    const counted = {
      startThread() { return this.thread('thread-usage'); },
      resumeThread(id) { return this.thread(id); },
      thread(id) {
        const turn = turns[turnIndex++] || turns.at(-1);
        return {
          id,
          async runStreamed() {
            return { events: (async function* () {
              yield { type: 'thread.started', thread_id: id };
              yield { type: 'turn.completed', usage: turn.usage };
              if (turn.fail) yield { type: 'turn.failed', error: { message: 'SCRIPT_FAIL' } };
            })() };
          },
        };
      },
    };
    const usageRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: counted });
    const countedJob = await usageRunner.createJob({ prompt: 'count tokens', workspace: ws });
    const countedResult = await usageRunner.runJob(countedJob.jobId);
    assert.equal(countedResult.state, 'failed');
    assert.deepEqual(countedResult.usage, { input_tokens: 4, output_tokens: 2 });
    assert.equal(Object.hasOwn(countedResult.usage, 'cached_input_tokens'), false);
    const resumedUsage = await usageRunner.resumeJob(countedJob.jobId);
    assert.equal(resumedUsage.state, 'completed');
    assert.deepEqual(resumedUsage.usage, { input_tokens: 5, output_tokens: 3, cached_input_tokens: 0 });

    const missingUsage = new MockCodexProvider({ failTurn: true, usagePerTurn: null });
    const missingRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: missingUsage });
    const missingJob = await missingRunner.createJob({ prompt: 'no usage', workspace: ws });
    assert.equal((await missingRunner.runJob(missingJob.jobId)).usage, null);

    const lateFail = {
      startThread() {
        return {
          id: 'thread-usage-then-fail',
          async runStreamed() {
            return { events: (async function* () {
              yield { type: 'thread.started', thread_id: 'thread-usage-then-fail' };
              yield { type: 'turn.completed', usage: { input_tokens: 7, output_tokens: 3 } };
              throw new Error('AFTER_USAGE');
            })() };
          },
        };
      },
    };
    const lateRunner = new LocalJobRunner({ dataDir, useMock: true, mockProvider: lateFail });
    const lateJob = await lateRunner.createJob({ prompt: 'fail after usage', workspace: ws });
    await assert.rejects(() => lateRunner.runJob(lateJob.jobId), /AFTER_USAGE/);
    const persisted = lateRunner.getJob(lateJob.jobId);
    assert.equal(persisted.state, 'failed');
    assert.deepEqual(persisted.usage, { input_tokens: 7, output_tokens: 3 });

    const owned = await store.createJob({ prompt: 'lock', workspace: ws });
    assert.equal(await store.tryAcquireRunLock(owned.jobId, 'mine'), true);
    const old = new Date(Date.now() - 2 * 3600_000);
    fs.utimesSync(store.lockPath(owned.jobId), old, old);
    await store.clearStaleRunLock(owned.jobId);
    assert.equal(fs.existsSync(store.lockPath(owned.jobId)), true, 'live PID lock survives old mtime');
    await store.releaseRunLock(owned.jobId, 'mine');
  });

  console.log(JSON.stringify({ ok: true, suite: 'job-lifecycle' }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
