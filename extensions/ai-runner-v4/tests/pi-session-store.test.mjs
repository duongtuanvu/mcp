import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { initPiSessionStore, savePiBinding, loadPiResumeBinding } from '../lib/pi-session-store.mjs';

const make=async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pi-store-'));
 const workspace=path.join(root,'work'),dataDir=path.join(root,'agent','runner');
 await fs.mkdir(workspace,{recursive:true});
 const ctx={...(await initPiSessionStore({installRoot:path.join(root,'install'),workspace,dataDir})),workspace,aiProvider:'openai',model:'gpt-6-sol'};
 return {root,ctx};
};
const legacySession=async(ctx,id,overrides={})=>{
 await fs.mkdir(path.join(ctx.legacyHome,'bindings'),{recursive:true});
 await fs.mkdir(ctx.legacySessionsDir,{recursive:true});
 const file=path.join(ctx.legacySessionsDir,'2026-11-13T00-00-00-000Z_'+id+'.jsonl');
 await fs.writeFile(file,JSON.stringify({type:'session',id})+'\n');
 await savePiBinding(ctx.legacyHome,id,{provider:ctx.aiProvider,model:ctx.model,workspace:ctx.workspace,sessionFile:file,unsafe:false,...overrides});
 return file;
};
test('agent-owned storage for new Pi runs, no Program Files writes', async()=>{
 const {root,ctx}=await make();try{
  assert.ok(ctx.home.startsWith(path.join(root,'agent','runner')));
  assert.equal(ctx.sessionsDir,path.join(root,'agent','runner','pi-home','sessions'));
  assert.notEqual(ctx.home,ctx.legacyHome);
  await assert.rejects(fs.stat(ctx.legacyHome),{code:'ENOENT'});
  const id=randomUUID(),file=path.join(ctx.sessionsDir,id+'.jsonl');
  await fs.writeFile(file,'hello');
  await savePiBinding(ctx.home,id,{provider:ctx.aiProvider,model:ctx.model,workspace:ctx.workspace,sessionFile:file,unsafe:false});
  assert.equal((await loadPiResumeBinding(ctx,id)).sessionFile,file);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('lazy legacy migration copies safe session and preserves the old files',async()=>{
 const {root,ctx}=await make();try{
  const id=randomUUID(),file=await legacySession(ctx,id);
  const before=await fs.readFile(file,'utf8');
  const binding=await loadPiResumeBinding(ctx,id);
  assert.equal(binding.unsafe,false);
  assert.ok(binding.sessionFile.startsWith(ctx.sessionsDir));
  assert.equal(await fs.readFile(binding.sessionFile,'utf8'),before);
  assert.equal(await fs.readFile(file,'utf8'),before);
  assert.equal((await loadPiResumeBinding(ctx,id)).sessionFile,binding.sessionFile);
  await fs.writeFile(binding.sessionFile,'new turn');
  assert.equal(await fs.readFile(file,'utf8'),before);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('interrupted copy is retriable if contents identical',async()=>{
 const {root,ctx}=await make();try{
  const id=randomUUID(),file=await legacySession(ctx,id);
  await fs.copyFile(file,path.join(ctx.sessionsDir,path.basename(file)));
  const binding=await loadPiResumeBinding(ctx,id);
  assert.ok(binding.sessionFile.startsWith(ctx.sessionsDir));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('unsafe, workspace mismatch, forged path and conflicting import must fail closed',async()=>{
 const {root,ctx}=await make();try{
  for(const overrides of [{unsafe:true},{workspace:'other'},{sessionFile:path.join(root,'secret.txt')}]){
   const id=randomUUID();await legacySession(ctx,id,overrides);
   await assert.rejects(()=>loadPiResumeBinding(ctx,id),/PI_RESUME_UNSAFE/);
  }
  const id=randomUUID(),file=await legacySession(ctx,id);
  await fs.writeFile(path.join(ctx.sessionsDir,path.basename(file)),'different content');
  await assert.rejects(()=>loadPiResumeBinding(ctx,id),/PI_RESUME_UNSAFE/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('new local binding cannot point to a legacy or foreign transcript',async()=>{
 const {root,ctx}=await make();try{
  const id=randomUUID();await savePiBinding(ctx.home,id,{provider:ctx.aiProvider,model:ctx.model,workspace:ctx.workspace,sessionFile:path.join(ctx.legacySessionsDir,id+'.jsonl'),unsafe:false});
  await assert.rejects(()=>loadPiResumeBinding(ctx,id),/PI_RESUME_UNSAFE/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
