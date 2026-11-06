import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readModelUsage, writeModelUsage } from '../lib/codex-model-usage.mjs';

test('Codex journal responses are logged once per job without cumulative double count', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'usage-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const threadId = '01a1aef3-a5fe-7712-9f41-5b472511de66';
  const jobId = '8965ddaa-8f91-4a13-859d-344779e9db3a';
  const dir = path.join(root, 'codex', 'sessions', '2026', '11', '06');
  await fs.mkdir(dir, {recursive:true});
  const sample = (at, usage) => JSON.stringify({timestamp:at, type:'event_msg',
    payload:{type:'token_count',info:{total_token_usage:{input_tokens:9000},last_token_usage:usage}}});
  await fs.writeFile(path.join(dir, 'rollout-2026-11-06-' + threadId + '.jsonl'), [
    sample('2026-11-06T03:42:00Z', {input_tokens:10}),
    sample('2026-11-06T03:43:00Z', {input_tokens:1000,cached_input_tokens:800,output_tokens:70,reasoning_output_tokens:20}),
    sample('2026-11-06T03:44:00Z', {input_tokens:2000,cached_input_tokens:1600,cache_write_input_tokens:60,output_tokens:100}),
    '{invalid', JSON.stringify({type:'response_item',payload:{text:'do-not-copy'}})
  ].join('\n')+'\n');
  const opts={jobsDir:path.join(root,'jobs'),jobId,codexHome:path.join(root,'codex'),
    threadId,since:'2026-11-06T03:42:44Z',model:'gpt-test'};
  const records=await readModelUsage(opts);
  assert.equal(records.length,2);
  assert.deepEqual(records.map(r=>r.usage.input_tokens),[1000,2000]);
  assert.equal(records[0].usage.reasoning_output_tokens,20);
  assert.equal(records[1].usage.cache_write_input_tokens,60);
  await writeModelUsage(opts);
  await writeModelUsage(opts);
  const data=await fs.readFile(path.join(opts.jobsDir,jobId,'model-usage.jsonl'),'utf8');
  assert.equal(data.trim().split('\n').length,2);
  assert.ok(!data.includes('do-not-copy'));
});
