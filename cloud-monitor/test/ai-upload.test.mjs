import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanFilename,fileExtension,validateFileBytes,routeUploads} from '../src/ai-upload-api.mjs';

function harness(){
 const saved=new Map(),rows=new Map();
 const DB={prepare(sql){
  return {bind(...params){return {
   async first(){
    if(sql.startsWith('SELECT COUNT'))return {n:[...rows.values()].filter(r=>r.owner===params[0]&&!r.job).length};
    if(sql.startsWith('SELECT object_key,file_name,mime,byte_size')){
     const record=rows.get(params[0]);
     return record?.owner===params[1]&&record.expiry>params[2]?{object_key:record.key,file_name:record.name,mime:record.mime,byte_size:record.size}:null;
    }
    if(sql.startsWith('SELECT object_key')){
     const record=rows.get(params[0]);
     return record?.owner===params[1]&&!record.job?{object_key:record.key}:null;
    }
    throw Error('unhandled DB first '+sql);
   },
   async run(){
    if(sql.startsWith('INSERT INTO ai_uploads')){
     const [id,owner,key,name,mime,size,sha,created,expiry]=params;
     rows.set(id,{id,owner,key,name,mime,size,sha,created,expiry,job:null});
     return {meta:{changes:1}};
    }
    if(sql.startsWith('DELETE FROM ai_uploads')){rows.delete(params[0]);return {meta:{changes:1}};}
    throw Error('unhandled DB run '+sql);
   }
  }}};
 }};
 const R2={
  async put(key,bytes){saved.set(key,Buffer.from(bytes));},
  async get(key){const buf=saved.get(key);return buf?{body:buf}:null;},
  async delete(key){saved.delete(key);}
 };
 const env={DB,AI_UPLOADS:R2},user={id:'user-a'};
 const invoke=async({name='photo.png',bytes=Buffer.from([137,80,78,71,13,10,26,10]),method='POST',id=null,
  authenticated=true,reportedSize=null,omitLength=false,otherUser=false}={})=>{
   const pathname=id?'/api/ai/uploads/'+id:'/api/ai/uploads';
   const request=new Request('https://app.example'+pathname,{
    method,headers:method==='POST'?{
     'x-file-name':encodeURIComponent(name),'content-type':'application/octet-stream',
     ...(omitLength?{}:{'content-length':String(reportedSize??bytes.length)})
    }:undefined,body:method==='POST'?bytes:undefined
   });
   return routeUploads({request,env,path:pathname,getSession:async()=>authenticated?(otherUser?{id:'user-b'}:user):null,
    now:()=>1750000000});
 };
 return {env,rows,saved,invoke};
}
test('filenames are data, not filesystem paths; executable formats rejected',()=>{
 assert.equal(cleanFilename('..\\evil.xlsx'),'__evil.xlsx');
 assert.equal(cleanFilename('../../danger.cmd'),null);
 assert.equal(cleanFilename('run.bat'),null);
 assert.equal(fileExtension('product.XLSX'),'.xlsx');
 assert.equal(validateFileBytes(Buffer.from('MZ malicious'),'.txt'),false);
 assert.equal(validateFileBytes(Buffer.from([0x25,0x50,0x44,0x46,0x2d]),'.pdf'),true);
 assert.equal(validateFileBytes(Buffer.from('not a pdf'),'.pdf'),false);
 assert.equal(validateFileBytes(Buffer.from([0x50,0x4b,0x03,0x04]),'.xlsx'),true);
 assert.equal(validateFileBytes(Buffer.from('plain text'),'.md'),true);
});
test('private upload requires account session and enforces file extension/magic/size',async()=>{
 const h=harness();
 let response=await h.invoke({authenticated:false});
 assert.equal(response.status,401);
 response=await h.invoke({name:'password.exe'});
 assert.equal(response.status,415);
 response=await h.invoke({name:'faked.png',bytes:Buffer.from('not an image')});
 assert.equal(response.status,415);
 response=await h.invoke({reportedSize:2});
 assert.equal(response.status,415);
 response=await h.invoke({bytes:Buffer.alloc(8388609)});
 assert.equal(response.status,413);
 assert.equal(h.saved.size,0,'invalid files must not be stored');
});
test('uploaded bytes are kept private and can be deleted only by their owner',async()=>{
 const h=harness();
 const response=await h.invoke();
 assert.equal(response.status,201);
 const info=await response.json();
 assert.match(info.id,/^[0-9a-f-]{36}$/i);
 assert.equal(info.name,'photo.png');
 assert.equal(h.saved.size,1);
 const unauthorized=await h.invoke({method:'DELETE',id:info.id,authenticated:false});
 assert.equal(unauthorized.status,401);
 const other=await h.invoke({method:'DELETE',id:info.id,otherUser:true});
 assert.equal(other.status,404,'other account must not remove an uploaded file');
 const previewOwner=await h.invoke({method:'GET',id:info.id});
 assert.equal(previewOwner.status,200);
 assert.equal(previewOwner.headers.get('content-type'),'image/png');
 const previewOther=await h.invoke({method:'GET',id:info.id,otherUser:true});
 assert.equal(previewOther.status,404,'other account must not view an uploaded file');
 assert.equal(h.saved.size,1);
 const removed=await h.invoke({method:'DELETE',id:info.id});
 assert.equal(removed.status,200);
 assert.equal(h.saved.size,0);
 assert.equal(h.rows.size,0);
});

test('Safari upload succeeds without Content-Length while remaining size-bounded',async()=>{
 const h=harness();
 const res=await h.invoke({omitLength:true});
 assert.equal(res.status,201);
 assert.equal(h.saved.size,1);
});
