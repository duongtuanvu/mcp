import fs from 'node:fs';
import { createInterface } from 'node:readline';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertTransition, isTerminal } from './state-machine.mjs';

export function defaultDataDir() {
  return process.env.LINSUMI_RUNNER_DATA_DIR || path.join('C:', 'LinSuMi-Test', 'ai-runner-v4');
}

async function atomicWriteJson(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await fsp.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fsp.rename(tmp, file);
}

export class JobStore {
  constructor(dataDir = defaultDataDir()) {
    this.dataDir = dataDir;
    this.jobsDir = path.join(dataDir, 'jobs');
    this.mutations = new Map();
    this.eventSubscribers = new Set();
    // Runtime-only checkpoint: ACK remains authoritative in cloud-delivery.json.
    this.eventReadCursors = new Map();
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

  async _writeJob(job) {
    await atomicWriteJson(this.jobPath(job.jobId), job);
    return job;
  }

  async mutateJob(jobId, fn) {
    const prior = this.mutations.get(jobId) || Promise.resolve();
    const next = prior.catch(() => {}).then(fn);
    this.mutations.set(jobId, next);
    try { return await next; } finally { if (this.mutations.get(jobId) === next) this.mutations.delete(jobId); }
  }

  async saveJob(job) { return this.mutateJob(job.jobId, () => this._writeJob(job)); }

  async updateJob(jobId, patch) {
    return this.mutateJob(jobId, async () => {
      const job = this.getJob(jobId);
      if (!job) throw new Error('JOB_NOT_FOUND');
      Object.assign(job, patch);
      return this._writeJob(job);
    });
  }

  async createJob({ jobId: externalId = null, prompt, workspace, budget = null, approval = null, verify = null, continuationThreadId = null, remoteToolsEnabled = true, aiProvider = 'openai', model = null, aiRuntime = null, apiSource = 'app', byokKeyVersion = null }) {
    const jobId = externalId && /^[0-9a-f-]{36}$/i.test(externalId) ? externalId : randomUUID();
    const existing = this.getJob(jobId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const job = {
      jobId,
      threadId: null,
      continuationThreadId,
      remoteToolsEnabled:Boolean(remoteToolsEnabled),
      aiProvider,
      model,
      aiRuntime:aiRuntime||({openai:'codex',anthropic:'claude'}[aiProvider])||null,
      apiSource:apiSource==='byok'?'byok':'app',
      byokKeyVersion:apiSource==='byok'?byokKeyVersion:null,
      prompt,
      workspace,
      state: 'queued',
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      usage: null,
      apiCalls: 0,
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
    return this.mutateJob(jobId, async () => {
      const job = this.getJob(jobId);
      if (!job) throw new Error('JOB_NOT_FOUND');
      assertTransition(job.state, to);
      job.state = to;
      Object.assign(job, patch);
      if (isTerminal(to) && !job.finishedAt) job.finishedAt = new Date().toISOString();
      if (to === 'queued') job.finishedAt = null;
      await this._writeJob(job);
      return job;
    });
  }

  subscribeEvents(listener) {
    this.eventSubscribers.add(listener);
    return () => this.eventSubscribers.delete(listener);
  }

  async appendEvent(jobId, event) {
    const stored = await this.mutateJob(jobId, async () => {
      const job = this.getJob(jobId);
      if (!job) throw new Error('JOB_NOT_FOUND');
      event.seq = (job.lastEventSeq || 0) + 1;
      job.lastEventSeq = event.seq;
      if (job.events.length < 200) job.events.push({ seq: event.seq, type: event.type, at: event.at });
      await fsp.appendFile(this.eventsPath(jobId), `${JSON.stringify(event)}\n`, 'utf8');
      await this._writeJob(job);
      return event;
    });
    // Realtime observers are best-effort and must never block local persistence.
    for(const listener of this.eventSubscribers) {
      try{listener(stored);}catch{}
    }
    return stored;
  }

  listEvents(jobId) {
    const file = this.eventsPath(jobId);
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }

  /**
   * Read only the next unacknowledged JSONL records.
   *
   * A successful ACK advances the caller's afterSeq and reuses the byte offset.
   * A retry/restart/rewound ACK scans from byte zero instead, so a failed network
   * send cannot silently skip events. The file remains the source of truth.
   */
  async readEventsAfter(jobId, afterSeq = 0, limit = 5) {
    if (!Number.isSafeInteger(afterSeq) || afterSeq < 0) throw Error('INVALID_EVENT_CURSOR');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw Error('INVALID_EVENT_LIMIT');
    const file = this.eventsPath(jobId);
    let info;
    try { info = await fsp.stat(file); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    const cached = this.eventReadCursors.get(jobId);
    const start = cached?.seq === afterSeq && cached.offset <= info.size ? cached.offset : 0;
    let offset = start;
    const events = [];
    const stream = fs.createReadStream(file, { start, encoding: 'utf8' });
    const reader = createInterface({ input: stream, crlfDelay: Infinity });
    try {
      for await (const line of reader) {
        // LinSuMi writes LF-terminated JSONL via appendFile().
        offset += Buffer.byteLength(line, 'utf8') + 1;
        if (!line.trim()) continue;
        const item = JSON.parse(line);
        if (!Number.isSafeInteger(item.seq) || item.seq < 1) throw Error('INVALID_EVENT_SEQUENCE');
        if (item.seq <= afterSeq) continue;
        events.push(item);
        if (events.length === limit) break;
      }
    } finally {
      reader.close();
      stream.destroy();
    }
    if (events.length) this.eventReadCursors.set(jobId, { seq: events.at(-1).seq, offset });
    else this.eventReadCursors.set(jobId, { seq: afterSeq, offset: Math.min(offset, info.size) });
    return events;
  }

  listJobs() {
    if (!fs.existsSync(this.jobsDir)) return [];
    return fs.readdirSync(this.jobsDir)
      .map((id) => this.getJob(id))
      .filter(Boolean)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async clearStaleRunLock(jobId) {
    const lockFile = this.lockPath(jobId);
    if (!fs.existsSync(lockFile)) return;
    let lock;
    try { lock = JSON.parse(await fsp.readFile(lockFile, 'utf8')); } catch { return; }
    if (!Number.isSafeInteger(lock.pid) || !lock.executionToken) return;
    try {
      process.kill(lock.pid, 0);
      return;
    } catch (error) {
      if (error.code !== 'ESRCH') return;
    }
    // The owner is dead. Preserve an uncertain execution for review; never replay it.
    const job = this.getJob(jobId);
    if (job && ['starting', 'running', 'verifying'].includes(job.state)) {
      await this.transition(jobId, 'needs_review', { error: 'EXECUTION_OWNER_LOST' });
    }
    await fsp.unlink(lockFile).catch(() => {});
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

  async releaseRunLock(jobId, executionToken) {
    const file = this.lockPath(jobId);
    try {
      const lock = JSON.parse(await fsp.readFile(file, 'utf8'));
      if (lock.pid === process.pid && lock.executionToken === executionToken) await fsp.unlink(file);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
