import {verifyAiAgentBody,verifySessionToken} from './ai-agent-protocol.mjs';
import {UUID} from './monitor-security.mjs';
export const MAX_FILE_BYTES=8*1024*1024;
export const MAX_FILES=5;
export const MAX_JOB_BYTES=20*1024*1024;
const TYPES={
 '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif',
 '.pdf':'application/pdf','.txt':'text/plain','.md':'text/markdown','.csv':'text/csv','.json':'application/json',
 '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
export function fileExtension(name){return /(\.[a-z0-9]+)$/i.exec(name||'')?.[1]?.toLowerCase()||''}
export function cleanFilename(raw){
 const name=String(raw||'').normalize('NFC').replace(/[/\\\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'_').slice(0,120);
 return name&&name!=='.'&&name!=='..'&&TYPES[fileExtension(name)]?name:null;
}
export function validateFileBytes(bytes,ext){
 const b=new Uint8Array(bytes);
 if(!b.length||b.length>MAX_FILE_BYTES)return false;
 const sig=(...a)=>a.every((v,i)=>b[i]===v);
 if(sig(77,90)||sig(127,69,76,70))return false;
 if(ext==='.png')return sig(137,80,78,71,13,10,26,10);
 if(ext==='.jpg'||ext==='.jpeg')return sig(255,216,255);
 if(ext==='.webp')return sig(82,73,70,70)&&sig(...b.slice(0,4))&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80;
 if(ext==='.gif')return sig(71,73,70,56)&&[55,57].includes(b[4])&&b[5]===97;
 if(ext==='.pdf')return sig(37,80,68,70,45);
 if(['.xlsx','.docx','.pptx'].includes(ext))return sig(80,75,3,4);
 if(b.includes(0))return false;
 try{new TextDecoder('utf-8',{fatal:true}).decode(b);return true}catch{return false}
}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const sha256=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('');
export async function routeUploads({request,env,path,getSession,now}){
 const method=request.method,t=now(),parts=path.split('/').filter(Boolean);
 if(parts.slice(0,3).join('/')==='api/ai/uploads'){
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  if(!env.AI_UPLOADS)return json({error:'uploads_unconfigured'},503);
  if(parts.length===3&&method==='POST'){
   let name;try{name=cleanFilename(decodeURIComponent(request.headers.get('x-file-name')||''))}catch{}
   if(!name)return json({error:'unsupported_file_type'},415);
   // Safari and HTTP/2 are permitted to omit Content-Length. Apply a hard
   // streaming limit instead of relying on headers or buffering an unbounded body.
   const declared=request.headers.get('content-length');
   const len=declared===null?null:Number(declared);
   if(len!==null&&(!Number.isSafeInteger(len)||len<=0||len>MAX_FILE_BYTES))
    return json({error:'file_too_large'},413);
   const reader=request.body?.getReader();
   if(!reader)return json({error:'invalid_file_content'},415);
   const chunks=[];let total=0;
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>MAX_FILE_BYTES){
     await reader.cancel().catch(()=>{});
     return json({error:'file_too_large'},413);
    }
    chunks.push(value);
   }
   const bytes=new Uint8Array(total);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   if(!total||(len!==null&&total!==len)||!validateFileBytes(bytes,fileExtension(name)))
    return json({error:'invalid_file_content'},415);
   const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_uploads WHERE owner_user_id=? AND job_id IS NULL AND expires_at>?').bind(user.id,t).first();
   if(Number(count?.n||0)>=20)return json({error:'too_many_pending_files'},429);
   const id=crypto.randomUUID(),key='uploads/'+user.id+'/'+id,hash=await sha256(bytes),mime=TYPES[fileExtension(name)];
   await env.AI_UPLOADS.put(key,bytes,{httpMetadata:{contentType:'application/octet-stream'}});
   try{await env.DB.prepare('INSERT INTO ai_uploads(id,owner_user_id,object_key,file_name,mime,byte_size,sha256,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(id,user.id,key,name,mime,bytes.byteLength,hash,t,t+3600).run()}
   catch(e){await env.AI_UPLOADS.delete(key);throw e}
   return json({id,name,mime,size:bytes.byteLength},201);
  }
  if(parts.length===4&&UUID.test(parts[3])&&method==='GET'){
   const row=await env.DB.prepare('SELECT object_key,file_name,mime,byte_size FROM ai_uploads WHERE id=? AND owner_user_id=? AND expires_at>?').bind(parts[3],user.id,t).first();
   if(!row)return json({error:'upload_not_found'},404);
   const item=await env.AI_UPLOADS.get(row.object_key);
   if(!item)return json({error:'upload_not_found'},404);
   const isImage=/^image\/(png|jpeg|webp|gif)$/i.test(row.mime||'');
   return new Response(item.body,{status:200,headers:{
    'content-type':isImage?row.mime:'application/octet-stream',
    'content-length':String(row.byte_size),
    'cache-control':'private, max-age=3600',
    'content-disposition':(isImage?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(row.file_name||'file'),
    'x-content-type-options':'nosniff'
   }});
  }
  if(parts.length===4&&UUID.test(parts[3])&&method==='DELETE'){
   const row=await env.DB.prepare('SELECT object_key FROM ai_uploads WHERE id=? AND owner_user_id=? AND job_id IS NULL').bind(parts[3],user.id).first();
   if(!row)return json({error:'upload_not_found'},404);
   await env.DB.prepare('DELETE FROM ai_uploads WHERE id=? AND owner_user_id=? AND job_id IS NULL').bind(parts[3],user.id).run();
   await env.AI_UPLOADS.delete(row.object_key);return json({ok:true});
  }
  return json({error:'not_found'},404);
 }
 const match=/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/attachments\/([0-9a-f-]{36})$/i.exec(path);
 if(!match)return null;
 if(method!=='POST')return json({error:'method_not_allowed'},405);
 if(!env.AI_UPLOADS)return json({error:'uploads_unconfigured'},503);
 let body;try{body=await request.json()}catch{return json({error:'invalid_json'},400)}
 const [,jobId,uploadId]=match;body.jobId=jobId;
 const verified=await verifyAiAgentBody(env,body,'download-attachment',t,{requireJobId:true});
 if(!verified)return json({error:'device_auth_failed'},403);
 const session=await verifySessionToken(env,body,t);
 if(!session||session.device_id!==verified.device.id)return json({error:'invalid_session'},403);
 const row=await env.DB.prepare('SELECT u.object_key,u.byte_size,u.sha256,j.status,j.lease_expires_at FROM ai_uploads u '
  +'JOIN ai_jobs j ON j.id=u.job_id AND j.owner_user_id=u.owner_user_id '
  +'WHERE u.id=? AND u.job_id=? AND j.device_id=? AND j.provision_device_id=?')
  .bind(uploadId,jobId,verified.device.id,verified.device.provision_device_id).first();
 if(!row||!['claimed','running'].includes(row.status)||row.lease_expires_at<t)return json({error:'attachment_not_authorized'},403);
 const item=await env.AI_UPLOADS.get(row.object_key);
 if(!item)return json({error:'attachment_missing'},404);
 return new Response(item.body,{status:200,headers:{'content-type':'application/octet-stream','cache-control':'no-store',
  'x-upload-bytes':String(row.byte_size),'x-upload-sha256':row.sha256,'x-content-type-options':'nosniff'}});
}
export async function pruneUploads(env,t){
 if(!env.AI_UPLOADS)return;
 const rows=await env.DB.prepare('SELECT id,object_key FROM ai_uploads WHERE expires_at<? LIMIT 100').bind(t).all();
 for(const row of rows.results||[])try{
  await env.AI_UPLOADS.delete(row.object_key);
  await env.DB.prepare('DELETE FROM ai_uploads WHERE id=? AND expires_at<?').bind(row.id,t).run();
 }catch{/* Retry daily. */}
}
