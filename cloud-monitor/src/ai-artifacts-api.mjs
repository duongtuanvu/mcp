// Private job output artifacts: signed PC upload, account-scoped download,
// and a hard 72-hour retention deadline. Uses the existing AI_UPLOADS R2 bucket.
import {verifyAiAgentBody,verifySessionToken} from './ai-agent-protocol.mjs';
import {sha,UUID} from './monitor-security.mjs';
import {hubNotify} from './ai-websocket-api.mjs';
import {cleanFilename,fileExtension} from './ai-upload-api.mjs';

export const ARTIFACT_TTL_SECONDS=3*24*60*60;
export const MAX_ARTIFACT_BYTES=20*1024*1024;
export const MAX_ARTIFACTS=5;
export const MAX_ARTIFACT_JOB_BYTES=50*1024*1024;
const mime={
 '.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 '.csv':'text/csv','.txt':'text/plain','.md':'text/markdown','.json':'application/json',
 '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif',
};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
// Output files have their own 20 MB limit; the input-upload validator
// deliberately caps input at 8 MB and must not be reused here.
export function validateArtifactBytes(bytes,ext){
 const b=new Uint8Array(bytes);
 if(b.length<1||b.length>MAX_ARTIFACT_BYTES||!mime[ext])return false;
 const sig=(...values)=>values.every((v,i)=>b[i]===v);
 if(sig(77,90)||sig(127,69,76,70))return false;
 if(ext==='.png')return sig(137,80,78,71,13,10,26,10);
 if(ext==='.jpg'||ext==='.jpeg')return sig(255,216,255);
 if(ext==='.gif')return sig(71,73,70,56)&&[55,57].includes(b[4])&&b[5]===97;
 if(ext==='.webp')return sig(82,73,70,70)&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80;
 if(ext==='.pdf')return sig(37,80,68,70,45);
 if(['.docx','.xlsx','.pptx'].includes(ext))return sig(80,75,3,4);
 if(b.includes(0))return false;
 try{new TextDecoder('utf-8',{fatal:true}).decode(b);return true}catch{return false}
}
const info=r=>({id:r.id,jobId:r.job_id,name:r.file_name,size:r.byte_size,mime:r.mime,createdAt:r.created_at,expiresAt:r.expires_at});
async function readLimited(request,length){
 const reader=request.body?.getReader();
 if(!reader)return null;
 const chunks=[];let total=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   total+=value.byteLength;
   if(total>MAX_ARTIFACT_BYTES){await reader.cancel().catch(()=>{});return null;}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 if(!total||total!==length)return null;
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return bytes;
}
export async function routeArtifacts({request,env,path,getSession,now}){
 const t=now(),method=request.method;
 // Signed output upload. Metadata is included in the ECDSA payload hash;
 // the streamed bytes are checked against its signed SHA256.
 const upload=/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/artifacts$/i.exec(path);
 if(upload){
  if(method!=='POST')return json({error:'method_not_allowed'},405);
  if(!env.AI_UPLOADS)return json({error:'uploads_unconfigured'},503);
  let packet;
  try{packet=JSON.parse(decodeURIComponent(request.headers.get('x-linsumi-artifact')||''));}
  catch{return json({error:'invalid_metadata'},400);}
  const jobId=upload[1];
  const {name,size,sha256,leaseGeneration}=packet?.meta||{};
  if(!packet||packet.jobId!==jobId||typeof name!=='string'||cleanFilename(name)!==name
   ||!mime[fileExtension(name)]||!Number.isSafeInteger(size)||size<1||size>MAX_ARTIFACT_BYTES
   ||!Number.isSafeInteger(leaseGeneration)||leaseGeneration<1
   ||!/^[a-f0-9]{64}$/.test(sha256||''))return json({error:'invalid_artifact'},400);
  const metadata={name,size,sha256,leaseGeneration,
    ...(packet.meta.provisional===true?{provisional:true}:{})};
  if(typeof packet.payloadHash!=='string'||packet.payloadHash!==await sha(JSON.stringify(metadata)))
   return json({error:'invalid_artifact_proof'},403);
  const signed=await verifyAiAgentBody(env,packet,'upload-artifact',t,{requireJobId:true});
  if(!signed)return json({error:'device_auth_failed'},403);
  const session=await verifySessionToken(env,packet,t);
  if(!session||session.device_id!==signed.device.id)return json({error:'invalid_session'},403);
  const job=await env.DB.prepare(
   'SELECT id,owner_user_id,device_id,lease_generation,status,ai_runtime,error_code,cancel_requested_at,finished_at FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=?'
  ).bind(jobId,signed.device.id,signed.device.provision_device_id).first();
  // Allow a signed provisional upload only for Pi Excel results whose semantic
  // verification was inconclusive. Job status stays needs_review in Cloud.
  const provisional=packet.meta.provisional===true;
  const reviewable=job?.status==='needs_review'&&job?.ai_runtime==='pi'
    &&job?.error_code==='EXCEL_VERIFY_UNKNOWN'&&provisional;
  if(!job||job.owner_user_id!==signed.device.owner_user_id
    ||!((job.status==='completed'&&!provisional)||reviewable)
    ||job.cancel_requested_at||job.lease_generation!==leaseGeneration)
    return json({error:'artifact_job_unavailable'},409);
  if(!Number.isSafeInteger(job.finished_at)||job.finished_at+ARTIFACT_TTL_SECONDS<=t)return json({error:'artifact_expired'},410);
  const existing=await env.DB.prepare(
   'SELECT id,job_id,file_name,mime,byte_size,sha256,created_at,expires_at FROM ai_job_artifacts WHERE job_id=? AND file_name=?'
  ).bind(jobId,name).first();
  if(existing){
   if(existing.expires_at<=t)return json({error:'artifact_expired'},410);
   if(existing.sha256!==sha256||existing.byte_size!==size)return json({error:'artifact_name_conflict'},409);
   return json({artifact:info(existing),idempotent:true});
  }
  const aggregate=await env.DB.prepare('SELECT COUNT(*) AS n,COALESCE(SUM(byte_size),0) AS bytes FROM ai_job_artifacts WHERE job_id=?').bind(jobId).first();
  if(Number(aggregate?.n||0)>=MAX_ARTIFACTS||Number(aggregate?.bytes||0)+size>MAX_ARTIFACT_JOB_BYTES)
   return json({error:'artifact_quota_exceeded'},413);
  const bytes=await readLimited(request,size);
  if(!bytes||!validateArtifactBytes(bytes,fileExtension(name))
   ||await digest(bytes)!==sha256)return json({error:'invalid_artifact_bytes'},415);
  const fileId=crypto.randomUUID();
  const key='outputs/'+job.owner_user_id+'/'+jobId+'/'+(await sha(name+':'+sha256));
  await env.AI_UPLOADS.put(key,bytes,{httpMetadata:{contentType:'application/octet-stream'}});
  try{
   await env.DB.prepare(
    'INSERT OR IGNORE INTO ai_job_artifacts(id,job_id,owner_user_id,object_key,file_name,mime,byte_size,sha256,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)'
   ).bind(fileId,jobId,job.owner_user_id,key,name,mime[fileExtension(name)],size,sha256,t,job.finished_at+ARTIFACT_TTL_SECONDS).run();
  }catch(error){await env.AI_UPLOADS.delete(key).catch(()=>{});throw error;}
  const saved=await env.DB.prepare('SELECT id,job_id,file_name,mime,byte_size,sha256,created_at,expires_at FROM ai_job_artifacts WHERE job_id=? AND file_name=?').bind(jobId,name).first();
  if(!saved)return json({error:'artifact_persistence_failed'},500);
  if(saved.expires_at<=t)return json({error:'artifact_expired'},410);
  if(saved.sha256!==sha256){await env.AI_UPLOADS.delete(key).catch(()=>{});return json({error:'artifact_name_conflict'},409);}
  await hubNotify(env,job.device_id,{type:'job.artifact',jobId}).catch(()=>{});
  return json({artifact:info(saved)},201);
 }
 const list=/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/artifacts$/i.exec(path);
 if(list){
  if(method!=='GET')return json({error:'method_not_allowed'},405);
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  const job=await env.DB.prepare('SELECT id FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(list[1],user.id).first();
  if(!job)return json({error:'not_found'},404);
  const rows=await env.DB.prepare('SELECT id,job_id,file_name,mime,byte_size,created_at,expires_at FROM ai_job_artifacts WHERE job_id=? AND owner_user_id=? AND expires_at>? ORDER BY created_at ASC,id ASC').bind(job.id,user.id,t).all();
  return json({artifacts:(rows.results||[]).map(info)});
 }
 const download=/^\/api\/ai\/artifacts\/([0-9a-f-]{36})\/download$/i.exec(path);
 if(download){
  if(method!=='GET')return json({error:'method_not_allowed'},405);
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  if(!env.AI_UPLOADS)return json({error:'uploads_unconfigured'},503);
  const row=await env.DB.prepare(
   'SELECT a.object_key,a.file_name,a.byte_size FROM ai_job_artifacts a JOIN ai_jobs j ON j.id=a.job_id AND j.owner_user_id=a.owner_user_id WHERE a.id=? AND a.owner_user_id=? AND a.expires_at>?'
  ).bind(download[1],user.id,t).first();
  if(!row)return json({error:'artifact_not_found_or_expired'},404);
  const item=await env.AI_UPLOADS.get(row.object_key);
  if(!item)return json({error:'artifact_missing'},404);
  const safeFallback=row.file_name.replace(/[^a-zA-Z0-9_.-]/g,'_');
  return new Response(item.body,{headers:{
   'content-type':'application/octet-stream',
   'content-disposition':"attachment; filename=\""+safeFallback+"\"; filename*=UTF-8''"+encodeURIComponent(row.file_name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()),
   'cache-control':'private, no-store','x-content-type-options':'nosniff',
   'content-length':String(row.byte_size),
  }});
 }
 return null;
}
export async function pruneArtifacts(env,t){
 if(!env.AI_UPLOADS)return;
 const rows=await env.DB.prepare('SELECT id,object_key FROM ai_job_artifacts WHERE expires_at<=? LIMIT 100').bind(t).all();
 for(const row of rows.results||[]){
  try{
   await env.AI_UPLOADS.delete(row.object_key);
   await env.DB.prepare('DELETE FROM ai_job_artifacts WHERE id=? AND expires_at<=?').bind(row.id,t).run();
  }catch{/* Retry on next scheduled cleanup. */}
 }
}
