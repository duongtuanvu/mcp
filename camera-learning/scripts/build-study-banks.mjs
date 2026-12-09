import { readdir,readFile,mkdir,writeFile,rm,rename,lstat,realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { questionFileKey,validateQuestionFile } from '../src/game/question-bank-source.mjs';
const source=path.resolve('public/question-banks'),images=path.resolve('public/question-images'),output=path.resolve('public/question-bank-assets'),tmp=output+'.tmp';
const entries=[],imageFiles=new Map(),digest=b=>createHash('sha256').update(b).digest('hex');
async function prepareImage(q,key){
 if(q.visual?.format!=='image-v1')return q;
 const src=q.visual.src,match=/^\/question-images\/([^/]+)\/(\d+)\.(png|jpe?g|webp)$/.exec(src);
 if(!match||match[1]!==key||match[2]!==String(q.id))throw Error('MM_STUDY_IMAGE_PATH: '+q.id);
 const file=path.join(images,key,match[2]+'.'+match[3]),st=await lstat(file);
 if(!st.isFile()||st.size<12||st.size>2*1024*1024)throw Error('MM_STUDY_IMAGE_SIZE: '+file);
 const root=await realpath(images),resolved=await realpath(file);
 if(!resolved.startsWith(root+path.sep))throw Error('MM_STUDY_IMAGE_PATH: '+file);
 const bytes=await readFile(file),ext=match[3],ascii=(i,n)=>bytes.subarray(i,i+n).toString('ascii');
 const ok=ext==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):ext==='webp'?ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!ok)throw Error('MM_STUDY_IMAGE_FORMAT: '+file);
 const name=digest(bytes)+'.'+(ext==='jpeg'?'jpg':ext);imageFiles.set(name,bytes);
 return {...q,visual:{format:'image-v1',src:'/question-bank-assets/images/'+name,alt:q.visual.alt}};
}
for(const name of (await readdir(source)).sort()){
 if(!name.endsWith('.json'))continue;
 const key=name.slice(0,-5),[g,s,l]=key.split('_');
 if(questionFileKey(Number(g),Number(s),l)!==key)throw Error('MM_STUDY_FILENAME: '+name);
 try{
  const raw=JSON.parse(await readFile(path.join(source,name),'utf8'));
  const bank=validateQuestionFile(raw,Number(g),Number(s),l);
  for(let i=0;i<bank.questions.length;i++)if(bank.questions[i].visual?.format==='image-v1')bank.questions[i]=await prepareImage(bank.questions[i],key);
  const data=JSON.stringify(bank);
  if(Buffer.byteLength(data)>25*1024*1024)throw Error('MM_STUDY_ASSET_TOO_LARGE');
  const hash=digest(data);
  entries.push({key,question_count:bank.questions.length,hash,data});
 }catch(e){throw Error('MM_STUDY_BUILD: '+name+': '+e.message);}
}
await rm(tmp,{recursive:true,force:true});
await mkdir(path.join(tmp,'banks'),{recursive:true});
await mkdir(path.join(tmp,'images'),{recursive:true});
for(const [name,data] of imageFiles)await writeFile(path.join(tmp,'images',name),data);
for(const {key,hash,data} of entries)await writeFile(path.join(tmp,'banks',key+'.'+hash+'.json'),data);
await writeFile(path.join(tmp,'manifest.json'),JSON.stringify({schemaVersion:1,files:entries.map(({data,...entry})=>entry)}));
await rm(output,{recursive:true,force:true});
await rename(tmp,output);
console.log('Validated static study banks: '+entries.length+'/60; images: '+imageFiles.size);
