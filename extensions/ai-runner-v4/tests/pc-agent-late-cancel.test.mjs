import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PcAgent} from '../client/pc-agent-core.mjs';

test('a late Cloud cancel is acknowledged after local completion without rerunning SDK',async t=>{
  const dataDir=await mkdtemp(join(tmpdir(),'linsumi-late-cancel-'));
  t.after(()=>rm(dataDir,{recursive:true,force:true}));
  const jobId=randomUUID(),calls=[];
  const pc=Object.create(PcAgent.prototype);
  pc.dataDir=dataDir;
  pc.transport={
    agentPost:async (_id,op,body)=>{
      calls.push({op,body});
      if(op==='complete')Object.assign(new Error('job_not_active'),{status:409,code:'job_not_active'});
      if(op==='complete')throw Object.assign(new Error('job_not_active'),{status:409,code:'job_not_active'});
      if(op==='heartbeat')return {cancelRequested:true,status:'running'};
      if(op==='fail')return {ok:true,status:'cancelled'};
      throw Error('Unexpected '+op);
    },
  };
  await pc.saveDelivery(jobId,{ack:0,leaseGeneration:2,finished:false,artifactPending:true});
  await pc.finish(jobId,2,{
    state:'completed',result:'Excel saved locally',threadId:randomUUID(),
    usage:{input_tokens:25,output_tokens:3,cached_input_tokens:10},
  });
  assert.deepEqual(calls.map(x=>x.op),['complete','heartbeat','fail']);
  assert.equal(calls[2].body.usage.input_tokens,25);
  assert.equal(calls[2].body.leaseGeneration,2);
  assert.equal((await pc.delivery(jobId)).cloudStatus,'cancelled');
  assert.equal((await pc.delivery(jobId)).finished,true);
  pc.runner={getJob:()=>({state:'completed',jobId,workspace:dataDir})};
  await pc.publishJobArtifacts(jobId);
  assert.equal((await pc.delivery(jobId)).artifactPending,false);
  assert.equal((await pc.delivery(jobId)).artifactError,'CLOUD_FINAL_NOT_COMPLETED');
});

test('a normal Cloud completion remains unchanged',async t=>{
  const dataDir=await mkdtemp(join(tmpdir(),'linsumi-complete-'));
  t.after(()=>rm(dataDir,{recursive:true,force:true}));
  const jobId=randomUUID(),calls=[];
  const pc=Object.create(PcAgent.prototype);
  pc.dataDir=dataDir;
  pc.transport={agentPost:async (_id,op)=>{calls.push(op);return {ok:true}}};
  await pc.saveDelivery(jobId,{leaseGeneration:1,finished:false});
  await pc.finish(jobId,1,{state:'completed',result:'ok'});
  assert.deepEqual(calls,['complete']);
  assert.equal((await pc.delivery(jobId)).finished,true);
});
