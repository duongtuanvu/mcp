import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertTransition, isTerminal } from './state-machine.mjs';

export function defaultDataDir() {
  return process.env.LINSUMI_RUNNER_DATA_DIR || path.join('C:', 'LinSuMi-Test', 'ai-runner-v4');
}

async function atomicWriteJson(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fsp.rename(tmp, file);
}

export class JobStore {
  constructor(dataDir = defaultDataDir()) {
    this.dataDir = dataDir;
    this.jobsDir = path.join(dataDir, 'jobs');
  }

  jobPath(jobId) {
    return path.join(this.jobsDir, jobId, 'job.json');
  }

  eventsPath(jobId) {
    return path.join(this.jobsDir, jobId, 'events.jsonl');
  }

  lockPath(jobId) {
    return path.join(this.jobsDir, jobId, 'run.lock');
  }

  async init() {
    await fsp.mkdir(this.jobsDir, { recursive: true });
  }

  getJob(jobId) {
    const file = this.jobPath(jobId);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  async saveJob(job) {
    await atomicWriteJson(this.jobPath(job.jobId), job);
    return job;
  }

  async createJob({ jobId: externalId = null, prompt, workspace, budget = null, toolProfile = 'file', approval = null, verify = null }) {
    const jobId = externalId && /^[0-9a-f-]{36}$/i.test(externalId) ? externalId : randomUUID();
    const existing = this.getJob(jobId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const job = {
      jobId,
      threadId: null,
      prompt,
      workspace,
      toolProfile,
      state: 'queued',
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      usage: null,
      estimatedCost: null,
      budget,
      approval,
      events: [],
      lastEventSeq: 0,
      result: null,
      error: null,
      artifacts: [],
      verify,
      executionToken: null,
    };
    await fsp.mkdir(path.dirname(this.jobPath(jobId)), { recursive: true });
    await this.saveJob(job);
    return job;
  }

  async transition(jobId, to, patch = {}) {
    const job = this.getJob(jobId);
    if (!job) throw new Error('JOB_NOT_FOUND');
    assertTransition(job.state, to);
    job.state = to;
    Object.assign(job, patch);
    if (isTerminal(to) && !job.finishedAt) job.finishedAt = new Date().toISOString();
    await this.saveJob(job);
    return job;
  }

  async appendEvent(jobId, event) {
    const job = this.getJob(jobId);
    if (!job) throw new Error('JOB_NOT_FOUND');
    job.lastEventSeq = event.seq;
    if (job.events.length < 200) job.events.push({ seq: event.seq, type: event.type, at: event.at });
    await fsp.appendFile(this.eventsPath(jobId), `${JSON.stringify(event)}\n`, 'utf8');
    await this.saveJob(job);
    return event;
  }

  listEvents(jobId) {
    const file = this.eventsPath(jobId);
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }

  listJobs() {
    if (!fs.existsSync(this.jobsDir)) return [];
    return fs.readdirSync(this.jobsDir)
      .map((id) => this.getJob(id))
      .filter(Boolean)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async clearStaleRunLock(jobId, maxAgeMs = 3600_000) {
    const lockFile = this.lockPath(jobId);
    if (!fs.existsSync(lockFile)) return;
    const stat = fs.statSync(lockFile);
    if (Date.now() - stat.mtimeMs > maxAgeMs) await fsp.unlink(lockFile).catch(() => {});
  }

  async tryAcquireRunLock(jobId, executionToken) {
    await this.clearStaleRunLock(jobId);
    const lockFile = this.lockPath(jobId);
    try {
      const fd = await fsp.open(lockFile, 'wx');
      await fd.writeFile(JSON.stringify({ pid: process.pid, executionToken, at: new Date().toISOString() }));
      await fd.close();
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    }
  }

  async releaseRunLock(jobId) {
    await fsp.unlink(this.lockPath(jobId)).catch(() => {});
  }
}
