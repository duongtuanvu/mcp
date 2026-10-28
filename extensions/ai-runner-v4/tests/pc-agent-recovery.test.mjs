import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PcAgent } from '../client/pc-agent-core.mjs';
import { CloudJobTransport } from '../client/cloud-transport.mjs';

async function fixture({ status = 'completed', lastEventSeq = 0, events = [] } = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-recover-'));
  const jobId = randomUUID();
  const job = { jobId, state: 'completed', lastEventSeq };
  const calls = [];
  const runner = {
    listJobs: () => [job],
    getJob: () => job,
    getEvents: () => events,
    store: { dataDir, clearStaleRunLock: async () => {} },
  };
  const transport = {
    agentPost: async (id, op) => {
      calls.push(op);
      if (op === 'heartbeat') return { status };
      if (op === 'events') return { acknowledgedSourceSeq: events.at(-1)?.seq };
      if (op === 'complete') return { status: 'completed' };
      throw Error('UNEXPECTED_OPERATION: ' + op);
    },
  };
  const agent = new PcAgent({ runner, transport, dataDir });
  return { agent, calls, jobId, dataDir };
}

test('historical completed jobs never generate recurring heartbeats', async t => {
  const f = await fixture();
  t.after(() => fs.rm(f.dataDir, { recursive: true, force: true }));
  await f.agent.saveDelivery(f.jobId, { leaseGeneration: 2, ack: 0, finished: true });
  for (let i = 0; i < 50; i++) await f.agent.recover();
  assert.deepEqual(f.calls, []);
});

test('cloud-terminal job reconciles once, then stops polling the old lease', async t => {
  const f = await fixture();
  t.after(() => fs.rm(f.dataDir, { recursive: true, force: true }));
  await f.agent.saveDelivery(f.jobId, { leaseGeneration: 2, ack: 0, finished: false });
  for (let i = 0; i < 20; i++) await f.agent.recover();
  assert.deepEqual(f.calls, ['heartbeat']);
  assert.equal((await f.agent.delivery(f.jobId)).finished, true);
});

test('finished jobs with unsent events flush once without a heartbeat', async t => {
  const f = await fixture({
    lastEventSeq: 1,
    events: [{ seq: 1, type: 'tool.completed', payload: {} }],
  });
  t.after(() => fs.rm(f.dataDir, { recursive: true, force: true }));
  await f.agent.saveDelivery(f.jobId, { leaseGeneration: 2, ack: 0, finished: true });
  await f.agent.recover();
  await f.agent.recover();
  assert.deepEqual(f.calls, ['events']);
  assert.deepEqual(await f.agent.delivery(f.jobId), { leaseGeneration: 2, ack: 1, finished: true });
});

test('normal incomplete delivery can still finish after reconnect', async t => {
  const f = await fixture({ status: 'running' });
  t.after(() => fs.rm(f.dataDir, { recursive: true, force: true }));
  await f.agent.saveDelivery(f.jobId, { leaseGeneration: 2, ack: 0, finished: false });
  await f.agent.recover();
  assert.deepEqual(f.calls, ['heartbeat', 'complete']);
  assert.equal((await f.agent.delivery(f.jobId)).finished, true);
  await f.agent.recover();
  assert.equal(f.calls.length, 2);
});

test('staging HTTP budget blocks excessive requests and groups metrics by endpoint', async () => {
  const transport = new CloudJobTransport({
    monitorBaseUrl: 'https://staging.example.invalid',
    identity: {},
    maxRequestsPerMinute: 2,
    fetchFn: async () => new Response('{}', { status: 200 }),
  });
  const a = randomUUID(), b = randomUUID();
  await transport.post('/api/ai/agent/jobs/' + a + '/heartbeat', {});
  await transport.post('/api/ai/agent/jobs/' + b + '/heartbeat', {});
  await assert.rejects(transport.post('/api/ai/agent/claim', {}), { code: 'CLOUD_REQUEST_BUDGET_EXCEEDED' });
  assert.deepEqual(transport.requestStats().byEndpoint, { '/api/ai/agent/jobs/:jobId/heartbeat': 2 });
  assert.equal(transport.requestStats().count, 2);
});

test('polling configuration rejects subsecond request storms', async t => {
  const f = await fixture();
  t.after(() => fs.rm(f.dataDir, { recursive: true, force: true }));
  const agent = new PcAgent({ runner: f.agent.runner, transport: f.agent.transport, dataDir: f.dataDir, pollMs: 1, heartbeatMs: 1, maxIdlePollMs: 1 });
  assert.equal(agent.pollMs, 500);
  assert.equal(agent.heartbeatMs, 1000);
  assert.equal(agent.maxIdlePollMs, 500);
});
