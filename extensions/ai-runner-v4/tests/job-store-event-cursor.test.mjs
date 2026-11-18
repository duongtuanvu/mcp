import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {JobStore} from '../lib/job-store.mjs';
import {PcAgent} from '../client/pc-agent-core.mjs';

async function fixture(t){
  const dataDir=await mkdtemp(path.join(tmpdir(),'linsumi-cursor-'));
  t.after(()=>rm(dataDir,{recursive:true,force:true}));
  const store=new JobStore(dataDir);
  await store.init();
  const jobId=randomUUID();
  await store.createJob({jobId,prompt:'cursor fixture',workspace:dataDir});
  return {store,jobId,dataDir};
}
async function append(store,jobId,start,end){
  for(let i=start;i<=end;i++)await store.appendEvent(jobId,{
    type:'tool.event',payload:{note:'event '+i+' tiếng Việt',index:i},
    at:'2026-11-04T00:00:00.000Z'
  });
}

test('incremental JSONL reader returns exact ordered sequence in batches and after append',async t=>{
  const {store,jobId}=await fixture(t);
  await append(store,jobId,1,23);
  const read=[];
  for(let ack=0;ack<23;){
    const events=await store.readEventsAfter(jobId,ack,5);
    assert.ok(events.length>=1&&events.length<=5);
    read.push(...events.map(e=>e.seq));
    ack=events.at(-1).seq;
  }
  assert.deepEqual(read,Array.from({length:23},(_,i)=>i+1));
  assert.deepEqual(await store.readEventsAfter(jobId,23,5),[]);
  await append(store,jobId,24,25);
  assert.deepEqual((await store.readEventsAfter(jobId,23,5)).map(e=>e.seq),[24,25]);
});

test('resend after missing ACK and new JobStore after restart never skip events',async t=>{
  const {store,jobId,dataDir}=await fixture(t);
  await append(store,jobId,1,11);
  assert.deepEqual((await store.readEventsAfter(jobId,0,5)).map(e=>e.seq),[1,2,3,4,5]);
  assert.deepEqual((await store.readEventsAfter(jobId,0,5)).map(e=>e.seq),[1,2,3,4,5]);
  assert.deepEqual((await store.readEventsAfter(jobId,5,5)).map(e=>e.seq),[6,7,8,9,10]);
  // Rewound ACK (e.g. server lost session) must re-scan from disk.
  assert.deepEqual((await store.readEventsAfter(jobId,3,5)).map(e=>e.seq),[4,5,6,7,8]);
  const restarted=new JobStore(dataDir);
  await restarted.init();
  assert.deepEqual((await restarted.readEventsAfter(jobId,10,5)).map(e=>e.seq),[11]);
  assert.deepEqual(restarted.listEvents(jobId).map(e=>e.seq),Array.from({length:11},(_,i)=>i+1));
});

test('PcAgent sends D1-safe 12-event durable batches with no duplication and ACK resume',async t=>{
  const {store,jobId,dataDir}=await fixture(t);
  await append(store,jobId,1,65);
  const posted=[];
  let failAckOnce=true;
  const transport={agentPost:async(id,op,payload)=>{
    assert.equal(id,jobId);
    assert.equal(op,'events');
    posted.push(payload.events.map(e=>e.seq));
    if(failAckOnce){
      failAckOnce=false;
      throw Object.assign(new Error('TEMPORARY_NETWORK_FAILURE'),{status:503});
    }
    return {acknowledgedSourceSeq:payload.events.at(-1).seq};
  }};
  const agent=new PcAgent({runner:{store,getJob:id=>store.getJob(id),getEvents:id=>store.listEvents(id)},transport,dataDir});
  await assert.rejects(agent.flushEvents(jobId,1),/TEMPORARY_NETWORK_FAILURE/);
  assert.equal((await agent.delivery(jobId)).ack,0);
  await agent.flushAllEvents(jobId,1);
  const chunks=Array.from({length:Math.ceil(65/12)},(_,i)=>
    Array.from({length:Math.min(12,65-i*12)},(_,j)=>i*12+j+1));
  assert.deepEqual(posted,[chunks[0],...chunks]);
  assert.equal((await agent.delivery(jobId)).ack,65);
  assert.deepEqual((await store.readEventsAfter(jobId,65,5)),[]);
});
