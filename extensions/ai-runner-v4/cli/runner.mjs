#!/usr/bin/env node
import path from 'node:path';
import os from 'node:os';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { loadSpikeEnv } from '../spikes/lib/env.mjs';

loadSpikeEnv();

const runner = new LocalJobRunner({
  useMock: process.env.LINSUMI_RUNNER_MOCK_CODEX === '1' || process.argv.includes('--mock'),
});
await runner.init();

const [cmd, ...rest] = process.argv.slice(2);

function usage() {
  console.log(`LinSuMi V4 Local Runner
  runner status
  runner jobs
  runner run "<prompt>" [--mock] [--profile file]
  runner show <jobId>
  runner events <jobId>
  runner cancel <jobId>
  runner resume <jobId> [--mock]

Paid Codex requires LINSUMI_API_BUDGET_APPROVAL JSON (gpt-5.6-terra only).
Use --mock or LINSUMI_RUNNER_MOCK_CODEX=1 for free lifecycle tests.`);
}

async function main() {
  if (!cmd || cmd === 'help') {
    usage();
    return;
  }

  if (cmd === 'status') {
    console.log(JSON.stringify(runner.status(), null, 2));
    return;
  }

  if (cmd === 'jobs') {
    console.log(JSON.stringify(runner.listJobs().map((j) => ({
      jobId: j.jobId,
      state: j.state,
      createdAt: j.createdAt,
      threadId: j.threadId,
    })), null, 2));
    return;
  }

  if (cmd === 'show') {
    const jobId = rest[0];
    const job = runner.getJob(jobId);
    if (!job) {
      console.error('NOT_FOUND');
      process.exit(1);
    }
    console.log(JSON.stringify(job, null, 2));
    return;
  }

  if (cmd === 'events') {
    const jobId = rest[0];
    console.log(JSON.stringify(runner.getEvents(jobId), null, 2));
    return;
  }

  if (cmd === 'cancel') {
    const jobId = rest[0];
    console.log(JSON.stringify(await runner.cancelJob(jobId), null, 2));
    return;
  }

  if (cmd === 'resume') {
    const jobId = rest[0];
    const approval = process.env.LINSUMI_API_BUDGET_APPROVAL;
    const job = await runner.resumeJob(jobId, { approval });
    console.log(JSON.stringify(job, null, 2));
    return;
  }

  if (cmd === 'run') {
    const mock = rest.includes('--mock');
    if (mock) runner.useMock = true;
    const profileIdx = rest.indexOf('--profile');
    const toolProfile = profileIdx >= 0 ? rest[profileIdx + 1] : 'file';
    const promptParts = rest.filter((x, i) => x !== '--mock' && x !== '--profile' && (profileIdx < 0 || i !== profileIdx + 1));
    const prompt = promptParts.join(' ').trim();
    if (!prompt) {
      usage();
      process.exit(2);
    }
    const workspace = process.env.LINSUMI_CODEX_WORKSPACE
      || path.join('C:', 'LinSuMi-Test', 'codex-poc-workspace', 'runner-jobs', `${Date.now()}`);
    const job = await runner.createJob({
      prompt,
      workspace,
      toolProfile,
      approval: process.env.LINSUMI_API_BUDGET_APPROVAL || null,
    });
    console.log(JSON.stringify({ jobId: job.jobId, state: job.state }, null, 2));
    for (const event of runner.getEvents(job.jobId)) {
      console.log(JSON.stringify({ stream: event.type, seq: event.seq, payload: event.payload }));
    }
    try {
      const final = await runner.runJob(job.jobId, {
        approval: process.env.LINSUMI_API_BUDGET_APPROVAL,
      });
      console.log(JSON.stringify({ done: final.state, result: final.result, usage: final.usage }, null, 2));
    } catch (error) {
      console.error(JSON.stringify({ error: String(error.message || error) }));
      process.exit(1);
    }
    return;
  }

  usage();
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
