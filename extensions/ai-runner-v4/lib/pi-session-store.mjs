// Pi state belongs to the unprivileged PC Agent, never to Program Files.
// Legacy bindings/transcripts are imported lazily, only for a safe resume.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

const SESSION_ID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const reject=(code)=>Object.assign(new Error(code),{code});
const contained=(dir,file)=>{
  const rel=path.relative(path.resolve(dir),path.resolve(file));
  return rel.length>0 && rel!=='..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel);
};
async function checkFile(file){
  const st=await fs.lstat(file);
  if(!st.isFile() || st.isSymbolicLink())throw reject('PI_RESUME_UNSAFE');
  return st;
}
async function readBindingIfPresent(home,id){
  if(!SESSION_ID.test(id))throw reject('PI_RESUME_UNSAFE');
  const file=path.join(home,'bindings',id+'.json');
  try{
    await checkFile(file);
    return JSON.parse(await fs.readFile(file,'utf8'));
  }catch(error){
    if(error?.code==='ENOENT')return null;
    throw reject('PI_RESUME_UNSAFE');
  }
}
function assertBinding(binding,ctx,id,sessionsDir){
  if(!binding || binding.unsafe !== false || binding.provider!==ctx.aiProvider ||
     binding.model!==ctx.model || binding.workspace!==ctx.workspace ||
     typeof binding.sessionFile!=='string' || !contained(sessionsDir,binding.sessionFile))
    throw reject('PI_RESUME_UNSAFE');
  // Pi stores sessions as <timestamp>_<UUID>.jsonl, although tests may use <UUID>.jsonl.
  const basename=path.basename(binding.sessionFile);
  if(basename!==id+'.jsonl' && !basename.endsWith('_'+id+'.jsonl'))
    throw reject('PI_RESUME_UNSAFE');
}
async function digest(file){
  const h=createHash('sha256');
  const handle=await fs.open(file,'r');
  try{
    const chunk=Buffer.alloc(128*1024);
    let bytes;
    while((bytes=(await handle.read(chunk,0,chunk.length,null)).bytesRead)>0)
      h.update(chunk.subarray(0,bytes));
  }finally{await handle.close();}
  return h.digest('hex');
}
async function importSession(source,target){
  await checkFile(source);
  let dst;
  try{
    // Open a NEW user-owned file, rather than copying legacy Program Files ACLs.
    dst=await fs.open(target,'wx',0o600);
  }catch(error){
    if(error?.code!=='EEXIST')throw error;
    // A prior interrupted migration may have copied the transcript already.
    // Never overwrite a different local transcript (it may contain newer work).
    const [a,b]=await Promise.all([checkFile(source),checkFile(target)]);
    if(a.size!==b.size || await digest(source)!==await digest(target))
      throw reject('PI_RESUME_UNSAFE');
  }
  if(dst){
    try{
      const src=await fs.open(source,'r');
      try{
        const chunk=Buffer.alloc(128*1024);
        let n;
        while((n=(await src.read(chunk,0,chunk.length,null)).bytesRead)>0)
          await dst.write(chunk.subarray(0,n));
        await dst.sync();
      }finally{await src.close();}
    }finally{await dst.close();}
  }
  await checkFile(target);
}

export async function initPiSessionStore({installRoot,workspace,dataDir}){
  const legacyHome=path.join(path.resolve(installRoot),'runtime','pi-home');
  const home=dataDir
    ?path.join(path.resolve(dataDir),'pi-home')
    :path.join(path.resolve(workspace),'.linsumi-pi');
  const sessionsDir=path.join(home,'sessions');
  await Promise.all([
    fs.mkdir(path.join(home,'agent'),{recursive:true}),
    fs.mkdir(sessionsDir,{recursive:true}),
    fs.mkdir(path.join(home,'bindings'),{recursive:true}),
  ]);
  return {home,sessionsDir,legacyHome,legacySessionsDir:path.join(legacyHome,'sessions')};
}

export async function savePiBinding(home,id,value){
  if(!SESSION_ID.test(id))throw reject('PI_SESSION_INVALID');
  const dir=path.join(home,'bindings');
  await fs.mkdir(dir,{recursive:true});
  const dest=path.join(dir,id+'.json'),tmp=dest+'.'+randomUUID()+'.tmp';
  try{
    await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});
    await fs.rename(tmp,dest);
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{});}
}

export async function loadPiResumeBinding(ctx,id){
  if(!SESSION_ID.test(id))throw reject('PI_RESUME_UNSAFE');
  let binding=await readBindingIfPresent(ctx.home,id);
  if(!binding){
    if(path.resolve(ctx.home)===path.resolve(ctx.legacyHome))throw reject('PI_RESUME_UNSAFE');
    const old=await readBindingIfPresent(ctx.legacyHome,id);
    if(!old)throw reject('PI_RESUME_UNSAFE');
    assertBinding(old,ctx,id,ctx.legacySessionsDir);
    const oldSession=path.resolve(old.sessionFile);
    const target=path.join(ctx.sessionsDir,path.basename(oldSession));
    try{
      await importSession(oldSession,target);
      binding={...old,sessionFile:target};
      await savePiBinding(ctx.home,id,binding);
    }catch(error){
      if(error?.code==='PI_RESUME_UNSAFE')throw error;
      throw reject('PI_RESUME_UNSAFE');
    }
  }
  assertBinding(binding,ctx,id,ctx.sessionsDir);
  try{await checkFile(binding.sessionFile);}
  catch{throw reject('PI_RESUME_UNSAFE');}
  return binding;
}
