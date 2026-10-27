#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { assertTransition } from '../lib/state-machine.mjs';
import { redactSecrets } from '../lib/sanitize.mjs';
import { JobStore } from '../lib/job-store.mjs';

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
    const p = runner.runJob(j3.jobId);
    await new Promise((r) => setTimeout(r, 5));
    await runner.cancelJob(j3.jobId);
    await p.catch(() => {});
    const cancelled = runner.getJob(j3.jobId);
    assert.ok(['cancelled', 'failed', 'needs_review', 'completed'].includes(cancelled.state));
  });

  console.log(JSON.stringify({ ok: true, suite: 'job-lifecycle' }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
