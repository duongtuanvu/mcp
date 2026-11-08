import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {downloadRelease} from '../lib/resumable-release-download.mjs';

const bytes=new TextEncoder().encode('LinSuMi signed release ZIP bytes for offline downloader tests.');
const hash=createHash('sha256').update(bytes).digest('hex');
const policy={totalTimeoutMs:1000,connectTimeoutMs:100,idleTimeoutMs:100,maxRetries:2,retryBaseMs:1};
function response(start=0,status=start?206:200){
  return new Response(bytes.slice(start),{status,headers:{
    'content-length':String(bytes.length-start),
    ...(start?{'content-range':'bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length}:{})
  }});
}
async function fixture(fn){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-resume-'));
 try{
  const part=path.join(dir,'signed.zip.part'),dest=path.join(dir,'signed.zip');
  return await fn({part,dest});
 }finally{await fs.rm(dir,{recursive:true,force:true});}
}
function args(files,fetchFn,more={}){
 return {...files,fetchFn,url:'https://ai.example.test/updates/fixture.zip',
  expectedSize:bytes.length,expectedSha256:hash,policy,...more};
}
test('full release download verifies hash and atomically promotes .part',()=>fixture(async files=>{
 const progress=[];
 const result=await downloadRelease(args(files,async()=>response(),{onProgress:async n=>progress.push(n)}));
 assert.equal(result,files.dest);
 assert.deepEqual(new Uint8Array(await fs.readFile(files.dest)),bytes);
 await assert.rejects(fs.stat(files.part),{code:'ENOENT'});
 assert.equal(progress.at(-1),bytes.length);
}));
test('resumes a persisted partial file with exact HTTP Content-Range',()=>fixture(async files=>{
 await fs.writeFile(files.part,bytes.slice(0,13));
 const seen=[];
 await downloadRelease(args(files,async(_url,init)=>{
  seen.push(init.headers.range);
  return response(13);
 }));
 assert.deepEqual(seen,['bytes=13-']);
 assert.deepEqual(new Uint8Array(await fs.readFile(files.dest)),bytes);
}));
test('network interruption retains partial bytes and retries from the saved byte offset',()=>fixture(async files=>{
 const seen=[];
 const fetchFn=async(_url,init)=>{
  seen.push(init.headers.range||'full');
  if(seen.length===1){
   let pulls=0;
   const stream=new ReadableStream({
    pull(ctrl){
     if(pulls++===0)ctrl.enqueue(bytes.slice(0,9));
     else ctrl.error(new TypeError('transport disconnected'));
    },
   });
   return new Response(stream,{status:200});
  }
  return response(9);
 };
 await downloadRelease(args(files,fetchFn));
 assert.deepEqual(seen,['full','bytes=9-']);
 assert.deepEqual(new Uint8Array(await fs.readFile(files.dest)),bytes);
}));
test('legacy server ignoring Range discards partial and fetches full ZIP safely',()=>fixture(async files=>{
 await fs.writeFile(files.part,bytes.slice(0,8));
 const seen=[];
 await downloadRelease(args(files,async(_url,init)=>{
  seen.push(init.headers.range||'full');
  return response();
 }));
 assert.deepEqual(seen,['bytes=8-','full']);
 assert.deepEqual(new Uint8Array(await fs.readFile(files.dest)),bytes);
}));
test('malformed Content-Range cannot be appended to a valid partial file',()=>fixture(async files=>{
 await fs.writeFile(files.part,bytes.slice(0,8));
 const bad=new Response(bytes.slice(8),{status:206,headers:{
   'content-range':'bytes 7-'+(bytes.length-1)+'/'+bytes.length,
 }});
 await assert.rejects(()=>downloadRelease(args(files,async()=>bad)),/DOWNLOAD_RANGE_INVALID/);
 assert.deepEqual(new Uint8Array(await fs.readFile(files.part)),bytes.slice(0,8));
 await assert.rejects(fs.stat(files.dest),{code:'ENOENT'});
}));
test('corrupt ZIP cannot be promoted and deletes the invalid .part',()=>fixture(async files=>{
 const corrupted=new Uint8Array(bytes);corrupted[0]^=255;
 await assert.rejects(()=>downloadRelease(args(files,async()=>new Response(corrupted,{status:200}))),/ARTIFACT_HASH_MISMATCH/);
 await assert.rejects(fs.stat(files.dest),{code:'ENOENT'});
 await assert.rejects(fs.stat(files.part),{code:'ENOENT'});
}));
test('idle timeout interrupts a hanging stream and preserves the downloaded prefix',()=>fixture(async files=>{
 const fetchFn=async(_url,{signal})=>{
  const stream=new ReadableStream({
   start(controller){
    controller.enqueue(bytes.slice(0,5));
    signal.addEventListener('abort',()=>controller.error(signal.reason),{once:true});
   },
  });
  return new Response(stream,{status:200});
 };
 await assert.rejects(()=>downloadRelease(args(files,fetchFn,{
   policy:{...policy,idleTimeoutMs:15,maxRetries:0},
 })),/DOWNLOAD_IDLE_TIMEOUT/);
 assert.equal((await fs.readFile(files.part)).length,5);
}));
test('30 minute total deadline is enforced independently of retry count',()=>fixture(async files=>{
 const fetchFn=async(_url,{signal})=>new Promise((_resolve,reject)=>{
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
 });
 await assert.rejects(()=>downloadRelease(args(files,fetchFn,{
   policy:{...policy,totalTimeoutMs:35,connectTimeoutMs:1000,maxRetries:4},
 })),/DOWNLOAD_TOTAL_TIMEOUT/);
}));
