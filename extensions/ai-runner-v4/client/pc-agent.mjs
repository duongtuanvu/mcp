#!/usr/bin/env node
/**
 * Outbound HTTPS PC job client — polls Cloudflare, runs LocalJobRunner (mock or Codex per policy).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDeviceIdentity } from './agent-sign.mjs';
import { CloudJobTransport } from './cloud-transport.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { resolveLinsumiRoot } from '../spikes/lib/paths.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const monitorUrl = process.env.LINSUMI_MONITOR_URL || process.env.MONITOR_URL;
const pollMs = Number(process.env.LINSUMI_AGENT_POLL_MS || 4000);
const useMock = process.env.LINSUMI_RUNNER_MOCK_CODEX === '1' || process.argv.includes('--mock');

if (!monitorUrl) {
  console.error(JSON.stringify({ error: 'LINSUMI_MONITOR_URL required' }));
  process.exit(2);
}

const identity = await loadDeviceIdentity(resolveLinsumiRoot());
const transport = new CloudJobTransport({ monitorBaseUrl: monitorUrl, identity });
const runner = new LocalJobRunner({ useMock });
await runner.init();

let backoff = pollMs;

async function syncEvents(jobId, leaseGeneration, events) {
  if (!events.length) return;
  await transport.agentPost(jobId, 'events', {
    leaseGeneration,
    events: events.map((e) => ({ type: e.type, payload: e.payload })),
    status: 'running',
  });
}

async function runCloudJob(cloudJob) {
  const { jobId, prompt, toolProfile, leaseGeneration } = cloudJob;
  await transport.agentPost(jobId, 'heartbeat', { leaseGeneration });

  const workspace = path.join(
    process.env.LINSUMI_RUNNER_DATA_DIR || 'C:\\LinSuMi-Test\\ai-runner-v4',
    'workspaces',
    jobId,
  );

  let local = runner.getJob(jobId);
  if (!local) {
    local = await runner.store.createJob({
      jobId,
      prompt,
      workspace,
      toolProfile: toolProfile || 'file',
    });
  }

  const eventBuffer = [];
  const origEmit = runner.store.appendEvent.bind(runner.store);
  runner.store.appendEvent = async (id, event) => {
    const out = await origEmit(id, event);
    if (id === jobId) eventBuffer.push(event);
    if (eventBuffer.length >= 5) {
      const batch = eventBuffer.splice(0, eventBuffer.length);
      await syncEvents(jobId, leaseGeneration, batch);
    }
    return out;
  };

  try {
    const hb = setInterval(() => {
      transport.agentPost(jobId, 'heartbeat', { leaseGeneration }).catch(() => {});
    }, 30_000);

    const final = await runner.runJob(jobId, {
      approval: process.env.LINSUMI_API_BUDGET_APPROVAL || null,
    });
    clearInterval(hb);
    if (eventBuffer.length) await syncEvents(jobId, leaseGeneration, eventBuffer);

    if (final.state === 'completed') {
      await transport.agentPost(jobId, 'complete', {
        leaseGeneration,
        resultPreview: String(final.result || '').slice(0, 2000),
        threadId: final.threadId,
        usage: final.usage,
        estimatedCost: final.estimatedCost,
      });
    } else if (final.state === 'needs_review') {
      await transport.agentPost(jobId, 'fail', { leaseGeneration, errorCode: 'needs_review', needsReview: true });
    } else if (final.state === 'cancelled') {
      await transport.agentPost(jobId, 'fail', { leaseGeneration, errorCode: 'cancelled' });
    } else {
      await transport.agentPost(jobId, 'fail', { leaseGeneration, errorCode: final.error || 'failed' });
    }
  } finally {
    runner.store.appendEvent = origEmit;
  }
}

async function loop() {
  try {
    const { job } = await transport.claimJob();
    if (job?.jobId) {
      backoff = pollMs;
      await runCloudJob(job);
    } else {
      await new Promise((r) => setTimeout(r, backoff));
      backoff = Math.min(backoff * 1.5, 60_000);
    }
  } catch (error) {
    console.error(JSON.stringify({ agentError: String(error.message || error), at: new Date().toISOString() }));
    await new Promise((r) => setTimeout(r, backoff));
    backoff = Math.min(backoff * 2, 120_000);
  }
  setImmediate(loop);
}

console.log(JSON.stringify({ phase: 'pc-agent-start', mock: useMock, monitorUrl }));
loop();
