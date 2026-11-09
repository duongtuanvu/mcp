import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {PcAgent} from '../client/pc-agent-core.mjs';

test('PC materializes multiple signed attachments in isolated workspace with stable paths',async()=>{
 const workspace=await mkdtemp(join(tmpdir(),'linsumi-attach-'));
 const bytes=[Buffer.from('name,total\nA,20\n'),Buffer.from([0x25,0x50,0x44,0x46,0x2d,0x31])];
 let calls=0;
 const pc=Object.create(PcAgent.prototype);
 pc.transport={downloadAttachment:async(_jobId,file)=>{calls++;return bytes[file.index]}};
 const jobId=randomUUID();
 const attachments=bytes.map((value,index)=>({id:randomUUID(),name:index?'brief.pdf':'sales.csv',
  size:value.length,sha256:createHash('sha256').update(value).digest('hex'),index}));
 try{
  const out=await pc.stageAttachments({jobId,attachments},workspace);
  assert.equal(out.length,2);
  assert.equal(calls,2);
  for(let i=0;i<out.length;i++){
   assert.ok(out[i].path.startsWith(join(workspace,'attachments',jobId)));
   assert.deepEqual(await readFile(out[i].path),bytes[i]);
   assert.equal(out[i].name,attachments[i].name);
  }
  await pc.stageAttachments({jobId,attachments},workspace);
  assert.equal(calls,2,'already verified files must not be downloaded again');
 }finally{await rm(workspace,{force:true,recursive:true})}
});
test('PC refuses traversal and excess attachment sizes',async()=>{
 const workspace=await mkdtemp(join(tmpdir(),'linsumi-attach-'));
 const pc=Object.create(PcAgent.prototype);
 pc.transport={downloadAttachment:async()=>Buffer.from('data')};
 const id=randomUUID(),hash=createHash('sha256').update('data').digest('hex');
 try{
  await assert.rejects(
   pc.stageAttachments({jobId:randomUUID(),attachments:[{id,name:'../evil.txt',size:4,sha256:hash}]},workspace),
   /ATTACHMENT_METADATA_INVALID/);
  await assert.rejects(
   pc.stageAttachments({jobId:randomUUID(),attachments:[{id,name:'large.pdf',size:9000000,sha256:hash}]},workspace),
   /ATTACHMENT_METADATA_INVALID|ATTACHMENTS_TOO_LARGE/);
  assert.ok(true);
 }finally{await rm(workspace,{force:true,recursive:true})}
});
