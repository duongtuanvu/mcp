import { readdir,readFile,mkdir,writeFile,rm,rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { questionFileKey,validateQuestionFile } from '../src/game/question-bank-source.mjs';
const source=path.resolve('public/question-banks'),output=path.resolve('public/question-bank-assets'),tmp=output+'.tmp';
const entries=[];
for(const name of (await readdir(source)).sort()){
 if(!name.endsWith('.json'))continue;
 const key=name.slice(0,-5),[g,s,l]=key.split('_');
 if(questionFileKey(Number(g),Number(s),l)!==key)throw Error('MM_STUDY_FILENAME: '+name);
 try{
  const raw=JSON.parse(await readFile(path.join(source,name),'utf8'));
  const data=JSON.stringify(validateQuestionFile(raw,Number(g),Number(s),l));
  if(Buffer.byteLength(data)>25*1024*1024)throw Error('MM_STUDY_ASSET_TOO_LARGE');
  const hash=createHash('sha256').update(data).digest('hex');
  entries.push({key,question_count:raw.questions.length,hash,data});
 }catch(e){throw Error('MM_STUDY_BUILD: '+name+': '+e.message);}
}
await rm(tmp,{recursive:true,force:true});
await mkdir(path.join(tmp,'banks'),{recursive:true});
for(const {key,hash,data} of entries)await writeFile(path.join(tmp,'banks',key+'.'+hash+'.json'),data);
await writeFile(path.join(tmp,'manifest.json'),JSON.stringify({schemaVersion:1,files:entries.map(({data,...entry})=>entry)}));
await rm(output,{recursive:true,force:true});
await rename(tmp,output);
console.log('Validated static study banks: '+entries.length+'/60');
