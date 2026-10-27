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
  assert.equal(redactSecrets('Bearer abcdef12345678901234567890').includes('[REDACTED]'), true);

  await withTempDir(async (dataDir) => {
    const runner = new LocalJobRunner({ dataDir, useMock: true });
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

    const store = new JobStore(dataDir);
    const j2 = await store.createJob({ prompt: 'x', workspace: ws, toolProfile: 'file' });
    const t1 = await store.tryAcquireRunLock(j2.jobId, 'exec-1');
    const t2 = await store.tryAcquireRunLock(j2.jobId, 'exec-2');
    assert.equal(t1, true);
    assert.equal(t2, false);
    await store.releaseRunLock(j2.jobId);

    const j3 = await runner.createJob({ prompt: 'cancel me', workspace: ws, toolProfile: 'file' });
    const p = runner.runJob(j3.jobId).catch(() => {});
    await new Promise((r) => setTimeout(r, 5));
    await runner.cancelJob(j3.jobId);
    await p;
    const cancelled = runner.getJob(j3.jobId);
    assert.equal(cancelled.state, 'cancelled');
    assert.equal(runner.getEvents(j3.jobId).some(e => e.type === 'job.completed'), false);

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

    const invalid = new LocalJobRunner({ dataDir, useMock: false });
    const refused = await invalid.createJob({ prompt: 'must not call API', workspace: ws });
    await invalid.store.transition(refused.jobId, 'failed', { threadId: 'existing-thread' });
    await assert.rejects(() => invalid.resumeJob(refused.jobId), /APPROVAL_REQUIRED/);
    assert.equal(invalid.getJob(refused.jobId).state, 'failed');
    await assert.rejects(() => invalid.resumeJob(refused.jobId, { approval: { budget: { maxApiCalls: 0 } } }), /MAX_API_CALLS|APPROVAL|PRICING|Invalid/);
    assert.equal(invalid.getJob(refused.jobId).state, 'failed');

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
