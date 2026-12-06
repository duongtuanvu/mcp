import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ensureModel, verified, modelSources} from '../scripts/vision-download.mjs';
import {models} from '../scripts/vision-models.mjs';

const payload = Buffer.from('fixture model bytes');
const model = {file:'fixture.task',bytes:payload.length,sha256:createHash('sha256').update(payload).digest('hex')};
const sources = ['https://primary.example/model','https://mirror.example/model'];
const options = {sources, rounds:2, sleep:async()=>{}, log:()=>{}};
async function fixture(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'monster-vision-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
test('production model pins and independent download origins',()=>{
  assert.equal(models.length,2);
  for(const m of models) {
    assert.match(m.sha256,/^[a-f0-9]{64}$/);
    assert.ok(m.bytes>100000);
    assert.ok(new Set(modelSources(m).map(u=>new URL(u).hostname)).size>=2);
  }
});
test('valid local cache avoids network',async t=>{
  const dir=await fixture(t);
  await fs.writeFile(path.join(dir,model.file),payload);
  assert.equal(await ensureModel(dir,model,{...options,fetchImpl:async()=>{throw Error('unexpected fetch')}}),'cached');
});
test('ECONNRESET on primary falls back to verified mirror',async t=>{
  const dir=await fixture(t);
  const calls=[];
  assert.equal(await ensureModel(dir,model,{...options,fetchImpl:async url=>{
    calls.push(url);
    if(url===sources[0])throw Object.assign(Error('fetch failed'),{cause:{code:'ECONNRESET'}});
    return new Response(payload);
  }}),'downloaded');
  assert.deepEqual(calls,sources);
  assert.ok(verified(await fs.readFile(path.join(dir,model.file)),model));
  assert.deepEqual(await fs.readdir(dir),[model.file]);
});
test('bad cached model and wrong digest are replaced with verified bytes',async t=>{
  const dir=await fixture(t);
  await fs.writeFile(path.join(dir,model.file),Buffer.alloc(payload.length));
  await ensureModel(dir,model,{...options,fetchImpl:async url=>new Response(url===sources[0]?Buffer.alloc(payload.length):payload)});
  assert.deepEqual(await fs.readFile(path.join(dir,model.file)),payload);
});
test('retry after all sources fail in first round',async t=>{
  const dir=await fixture(t);
  let calls=0;
  await ensureModel(dir,model,{...options,fetchImpl:async()=>{
    if(++calls<=2)return new Response(null,{status:503});
    return new Response(payload);
  }});
  assert.equal(calls,3);
});
test('reject truncated and oversized models; never publish partial file',async t=>{
  const dir=await fixture(t);
  let calls=0;
  await assert.rejects(ensureModel(dir,model,{...options,fetchImpl:async()=>new Response(++calls%2?payload.subarray(0,3):Buffer.alloc(payload.length+1))}),/Unable to obtain verified/);
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal(calls,4);
});
