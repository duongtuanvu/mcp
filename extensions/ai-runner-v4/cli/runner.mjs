#!/usr/bin/env node
import path from 'node:path';
import os from 'node:os';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { applyResolvedAuth, loadOpenAiAuth } from '../lib/openai-auth.mjs';

const openAiAuth = await loadOpenAiAuth();
applyResolvedAuth(openAiAuth, process.env);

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

Product Chat and Resume run gpt-5.6-terra without a budget approval id.
Developer spikes still require LINSUMI_P0_AI_APPROVAL. Use --mock for free tests.`);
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
    const job = await runner.resumeJob(jobId);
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
    });
    console.log(JSON.stringify({ jobId: job.jobId, state: job.state }, null, 2));
    for (const event of runner.getEvents(job.jobId)) {
      console.log(JSON.stringify({ stream: event.type, seq: event.seq, payload: event.payload }));
    }
    try {
      const final = await runner.runJob(job.jobId);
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
