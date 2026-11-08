import fs from 'node:fs/promises';
import { createReadStream, constants as fileFlags } from 'node:fs';
import { createHash } from 'node:crypto';

export const RELEASE_DOWNLOAD_POLICY=Object.freeze({
  totalTimeoutMs:30*60*1000,
  connectTimeoutMs:20*1000,
  idleTimeoutMs:60*1000,
  maxRetries:5,
  retryBaseMs:1000,
});

function failure(code){
  const error=new Error(code);
  error.code=code;
  return error;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const transientStatus=new Set([408,425,429,500,502,503,504]);
const networkError=e=>[
  'DOWNLOAD_CONNECT_TIMEOUT','DOWNLOAD_IDLE_TIMEOUT','DOWNLOAD_NETWORK_INTERRUPTED',
  'DOWNLOAD_INCOMPLETE',
].includes(e?.code)||/^DOWNLOAD_HTTP_(408|425|429|500|502|503|504)$/.test(e?.code||'');

async function regularSize(file){
  const stat=await fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(!stat)return 0;
  if(!stat.isFile()||stat.isSymbolicLink())throw failure('DOWNLOAD_FILE_UNSAFE');
  return stat.size;
}
async function fileDigest(file){
  const hash=createHash('sha256');
  for await(const block of createReadStream(file))hash.update(block);
  return hash.digest('hex');
}
async function appendToPart(file,reader,initialSize,expectedSize,{signal,onBytes}){
  // O_NOFOLLOW guards against a symlink swap after the lstat check on systems
  // that expose it; the pre-check also works on Windows.
  const flags=fileFlags.O_CREAT|fileFlags.O_APPEND|fileFlags.O_WRONLY|(fileFlags.O_NOFOLLOW||0);
  await regularSize(file);
  const handle=await fs.open(file,flags,0o600);
  let size=initialSize;
  try{
    const current=(await handle.stat()).size;
    if(current!==initialSize)throw failure('DOWNLOAD_PART_CHANGED');
    while(true){
      if(signal.aborted)throw signal.reason||failure('DOWNLOAD_NETWORK_INTERRUPTED');
      const {done,value}=await reader.read();
      if(done)break;
      if(!value?.byteLength)continue;
      if(size+value.byteLength>expectedSize)throw failure('ARTIFACT_SIZE_MISMATCH');
      const block=Buffer.from(value);
      let written=0;
      while(written<block.length){
        const result=await handle.write(block,written,block.length-written);
        if(!result.bytesWritten)throw failure('DOWNLOAD_WRITE_FAILED');
        written+=result.bytesWritten;
      }
      size+=block.length;
      onBytes(size);
    }
  }finally{
    await handle.close();
  }
  return size;
}
async function finishPart(part,dest,expectedSize,expectedSha256){
  const size=await regularSize(part);
  if(size!==expectedSize)throw failure('ARTIFACT_SIZE_MISMATCH');
  if(await fileDigest(part)!==expectedSha256){
    await fs.rm(part,{force:true});
    throw failure('ARTIFACT_HASH_MISMATCH');
  }
  const destStat=await fs.lstat(dest).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(destStat&&(!destStat.isFile()||destStat.isSymbolicLink()))
    throw failure('DOWNLOAD_FILE_UNSAFE');
  if(destStat)await fs.rm(dest);
  await fs.rename(part,dest);
}
async function discardBody(res){
  try{await res.body?.cancel();}catch{}
}

/**
 * Download an immutable signed-release artifact to a private .part file.
 * An updater must verify the release manifest before calling this function.
 * A full-file SHA-256 check is mandatory before the finished ZIP is exposed.
 * Retry budget and both timeouts are bounded by a 30-minute total deadline.
 */
export async function downloadRelease({
  fetchFn=fetch,url,part,dest,expectedSize,expectedSha256,
  onProgress=async()=>{},policy=RELEASE_DOWNLOAD_POLICY,waitFn=wait,
}){
  if(!Number.isSafeInteger(expectedSize)||expectedSize<1||
     !/^[a-f0-9]{64}$/i.test(expectedSha256||''))throw failure('DOWNLOAD_MANIFEST_INVALID');
  const p={...RELEASE_DOWNLOAD_POLICY,...policy};
  if(!Number.isSafeInteger(p.totalTimeoutMs)||p.totalTimeoutMs<1||
     !Number.isSafeInteger(p.connectTimeoutMs)||p.connectTimeoutMs<1||
     !Number.isSafeInteger(p.idleTimeoutMs)||p.idleTimeoutMs<1||
     !Number.isSafeInteger(p.maxRetries)||p.maxRetries<0||p.maxRetries>20)
    throw failure('DOWNLOAD_POLICY_INVALID');
  let reported=0,reportWanted=null,reporting=false,reportPromise=Promise.resolve();
  let reportedAt=Date.now();
  function queueProgress(bytes){
    if(bytes===reported&&reportWanted===null)return;
    reportWanted=bytes;
    if(reporting)return;
    reporting=true;
    reportPromise=(async()=>{
      while(reportWanted!==null){
        const value=reportWanted;reportWanted=null;
        try{await onProgress(value);}catch{} // Telemetry must not interrupt download.
        reported=value;
      }
    })().finally(()=>{reporting=false;});
  }
  const deadline=Date.now()+p.totalTimeoutMs;
  let totalExpired=false;
  const totalTimer=setTimeout(()=>{totalExpired=true;},p.totalTimeoutMs);
  try{
    for(let attempt=0;attempt<=p.maxRetries;attempt++){
      if(totalExpired||Date.now()>=deadline)throw failure('DOWNLOAD_TOTAL_TIMEOUT');
      let offset=await regularSize(part);
      if(offset>expectedSize){
        await fs.rm(part);
        offset=0;
      }
      queueProgress(offset);
      if(offset===expectedSize){
        await finishPart(part,dest,expectedSize,expectedSha256);
        queueProgress(expectedSize);
        await reportPromise;
        return dest;
      }
      let res,reader,connectTimer,idleTimer,abortReason=null;
      const controller=new AbortController();
      const stop=(code)=>{abortReason??=code;controller.abort(failure(abortReason));};
      let remaining=()=>Math.max(1,deadline-Date.now());
      try{
        const headers=offset?{'range':'bytes='+offset+'-'}:{};
        connectTimer=setTimeout(()=>stop('DOWNLOAD_CONNECT_TIMEOUT'),
          Math.min(p.connectTimeoutMs,remaining()));
        // This deadline also covers stalled response bodies, not only the handshake.
        const deadlineTimer=setTimeout(()=>stop('DOWNLOAD_TOTAL_TIMEOUT'),remaining());
        try{
          res=await fetchFn(url,{headers,cache:'no-store',redirect:'error',signal:controller.signal});
          clearTimeout(connectTimer);connectTimer=null;
          if(offset>0&&(res.status===200||res.status===416)){
            await discardBody(res);
            await fs.rm(part,{force:true});
            queueProgress(0);
            if(res.status===416&&attempt===p.maxRetries)throw failure('DOWNLOAD_RANGE_UNSUPPORTED');
            continue; // Existing Worker does not support ranges: restart safely.
          }
          if(offset>0&&res.status!==206)
            throw failure('DOWNLOAD_HTTP_'+res.status);
          if(!offset&&res.status!==200)
            throw failure('DOWNLOAD_HTTP_'+res.status);
          if((res.headers.get('content-encoding')||'identity').toLowerCase()!=='identity')
            throw failure('DOWNLOAD_ENCODING_INVALID');
          const contentLength=res.headers.get('content-length');
          if(contentLength!==null&&Number(contentLength)!==expectedSize-offset)
            throw failure('ARTIFACT_SIZE_MISMATCH');
          if(offset){
            const range=res.headers.get('content-range');
            const expected='bytes '+offset+'-'+(expectedSize-1)+'/'+expectedSize;
            if(range!==expected)throw failure('DOWNLOAD_RANGE_INVALID');
          }
          if(!res.body)throw failure('DOWNLOAD_BODY_MISSING');
          reader=res.body.getReader();
          const armIdle=()=>{
            clearTimeout(idleTimer);
            idleTimer=setTimeout(()=>stop('DOWNLOAD_IDLE_TIMEOUT'),
              Math.min(p.idleTimeoutMs,remaining()));
          };
          armIdle();
          const size=await appendToPart(part,reader,offset,expectedSize,{
            signal:controller.signal,onBytes:bytes=>{
              armIdle();
              if(bytes===expectedSize||Date.now()-reportedAt>=2000){
                queueProgress(bytes);
                reportedAt=Date.now();
              }
            },
          });
          clearTimeout(idleTimer);idleTimer=null;
          if(size!==expectedSize)throw failure('DOWNLOAD_INCOMPLETE');
          await finishPart(part,dest,expectedSize,expectedSha256);
          queueProgress(expectedSize);
          await reportPromise;
          return dest;
        }finally{clearTimeout(deadlineTimer);}
      }catch(error){
        if(totalExpired||Date.now()>=deadline||abortReason==='DOWNLOAD_TOTAL_TIMEOUT')
          throw failure('DOWNLOAD_TOTAL_TIMEOUT');
        const code=abortReason||
          (typeof error?.code==='string'&&/^(?:DOWNLOAD_[A-Z0-9_]+|ARTIFACT_[A-Z0-9_]+)$/.test(error.code)
            ?error.code:'DOWNLOAD_NETWORK_INTERRUPTED');
        const retriable=networkError({code})||
          error?.name==='AbortError'||error?.name==='TimeoutError'||
          error instanceof TypeError;
        if(!retriable||attempt===p.maxRetries)
          throw code==='DOWNLOAD_NETWORK_INTERRUPTED'?failure('DOWNLOAD_NETWORK_INTERRUPTED'):failure(code);
        const delay=Math.min(p.retryBaseMs*2**attempt,15000,Math.max(0,deadline-Date.now()));
        if(delay>0)await waitFn(delay);
      }finally{
        clearTimeout(connectTimer);
        clearTimeout(idleTimer);
        if(reader){try{await reader.cancel();}catch{}}
        controller.abort();
      }
    }
    throw failure('DOWNLOAD_RETRIES_EXHAUSTED');
  }finally{
    clearTimeout(totalTimer);
    await reportPromise;
  }
}
