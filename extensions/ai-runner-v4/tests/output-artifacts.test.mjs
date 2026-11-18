import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {collectJobOutputs,jobOutputDir,outputInstruction} from '../lib/output-artifacts.mjs';
import {PcAgent} from '../client/pc-agent-core.mjs';

test('only the per-job output directory is published',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-artifact-'));
 const jobId=randomUUID(),dir=jobOutputDir(workspace,jobId);
 try{
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(workspace,'private.csv'),'NOT FOR CLOUD');
  await fs.writeFile(path.join(dir,'result.csv'),'name,total\nA,5\n');
  const files=await collectJobOutputs(workspace,jobId);
  assert.deepEqual(files.map(f=>f.name),['result.csv']);
  assert.equal(files[0].bytes.toString(),'name,total\nA,5\n');
  assert.match(files[0].sha256,/^[a-f0-9]{64}$/);
  assert.match(outputInstruction(dir),/finished deliverable/);
  assert.equal((await collectJobOutputs(workspace,randomUUID())).length,0);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});

test('refuses symlink outputs and unsupported file types',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-artifact-'));
 const jobId=randomUUID(),dir=jobOutputDir(workspace,jobId);
 try{
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'evil.exe'),'MZ');
  await assert.rejects(collectJobOutputs(workspace,jobId),/OUTPUT_FILENAME_INVALID/);
  await fs.rm(path.join(dir,'evil.exe'));
  const original=path.join(workspace,'private.txt');
  await fs.writeFile(original,'not an output');
  await fs.symlink(original,path.join(dir,'link.txt'));
  await assert.rejects(collectJobOutputs(workspace,jobId),/OUTPUT_FILE_INVALID/);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});

test('completed artifacts retry without re-running the AI Job',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-artifact-'));
 const jobId=randomUUID(),dir=jobOutputDir(workspace,jobId);
 try{
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'finished.csv'),'a,b\n1,2\n');
  let state={artifactPending:true,leaseGeneration:1,finished:true,artifactAttempts:0},calls=0,execCount=0;
  const pc=Object.create(PcAgent.prototype);
  pc.delivery=async()=>structuredClone(state);
  pc.saveDelivery=async(_jobId,value)=>{state=structuredClone(value)};
  pc.runner={getJob:()=>({jobId,workspace,state:'completed'}),runJob:()=>{execCount++;throw Error('SHOULD_NOT_EXECUTE')}};
  pc.transport={uploadArtifact:async(_jobId,file)=>{calls++;if(calls===1)throw Error('TRANSIENT_R2_FAILURE');return {artifact:{id:randomUUID(),name:file.name,size:file.size}}}};
  await pc.publishJobArtifacts(jobId);
  assert.equal(state.artifactPending,true);
  assert.equal(state.artifactAttempts,1);
  state.nextArtifactRetryAt=0;
  await pc.publishJobArtifacts(jobId);
  assert.equal(state.artifactPending,false);
  assert.equal(calls,2);
  assert.equal(execCount,0);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});

test('pending file is retried on local scheduler while WebSocket remains connected',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-artifact-retry-'));
 const jobId=randomUUID(),dir=jobOutputDir(workspace,jobId);
 try{
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'sales.csv'),'month,revenue\nJan,42\n');
  let delivery={artifactPending:true,leaseGeneration:1,finished:true,artifactAttempts:0};
  let attempts=0,aiRuns=0;
  const pc=Object.create(PcAgent.prototype);
  pc.delivery=async()=>structuredClone(delivery);
  pc.saveDelivery=async(_id,value)=>{delivery=structuredClone(value)};
  pc.runner={
   listJobs:()=>[{jobId}],getJob:()=>({jobId,workspace,state:'completed'}),
   runJob:()=>{aiRuns++;throw Error('AI_MUST_NOT_RERUN')}
  };
  pc.transport={liveSocket:{readyState:1},uploadArtifact:async(_id,file)=>{
   attempts++;
   if(attempts===1)throw Error('fetch failed');
   return {artifact:{id:randomUUID(),name:file.name,size:file.size}};
  }};
  await pc.publishJobArtifacts(jobId);
  assert.equal(delivery.artifactPending,true);
  assert.equal(delivery.artifactAttempts,1);
  const scheduledAt=delivery.nextArtifactRetryAt;
  await pc.retryPendingArtifacts();
  assert.equal(attempts,1,'must respect backoff and avoid busy retry');
  delivery.nextArtifactRetryAt=0;
  await pc.retryPendingArtifacts();
  assert.equal(attempts,2);
  assert.equal(delivery.artifactPending,false);
  assert.equal(aiRuns,0);
  assert.ok(scheduledAt>Date.now()-1000);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});
test('one job upload cannot be started twice in parallel',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-artifact-lock-'));
 const jobId=randomUUID(),dir=jobOutputDir(workspace,jobId);
 try{
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'report.txt'),'finished result');
  let state={artifactPending:true,leaseGeneration:1,finished:true},uploads=0;
  let release;const gate=new Promise(resolve=>{release=resolve});
  const pc=Object.create(PcAgent.prototype);
  pc.delivery=async()=>structuredClone(state);
  pc.saveDelivery=async(_id,value)=>{state=structuredClone(value)};
  pc.runner={getJob:()=>({workspace,state:'completed'})};
  pc.transport={uploadArtifact:async(_id,file)=>{
   uploads++;await gate;return {artifact:{id:randomUUID(),name:file.name,size:file.size}};
  }};
  const a=pc.publishJobArtifacts(jobId);
  // Once the first attempt holds the lock, no second upload may start.
  const b=pc.publishJobArtifacts(jobId);
  release();
  await Promise.all([a,b]);
  assert.equal(uploads,1);
  assert.equal(state.artifactPending,false);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});

test('Q&A without outputs has no pending artifact to deliver',async()=>{
 const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-no-output-'));
 const jobId=randomUUID();
 try{
  let uploaded=0;
  const pc=Object.create(PcAgent.prototype);
  pc.runner={getJob:()=>({jobId,workspace,state:'completed'})};
  pc.delivery=async()=>({finished:true,leaseGeneration:1});
  pc.transport={uploadArtifact:async()=>{uploaded++;throw Error('UNEXPECTED_UPLOAD')}};
  assert.deepEqual(await collectJobOutputs(workspace,jobId),[]);
  await pc.publishJobArtifacts(jobId);
  assert.equal(uploaded,0);
 }finally{await fs.rm(workspace,{recursive:true,force:true})}
});
