import { questionFileKey,validateStudyManifest,studyAssetUrl,STUDY_MANIFEST_URL } from '../src/game/question-bank-source.mjs';

export function isStudyBankKey(key:string){
 const parts=key.split('_');if(parts.length!==3)return false;
 const [g,s,l]=parts;
 try{return questionFileKey(Number(g),Number(s),l)===key;}catch{return false;}
}
export async function readStudyConfig(DB:D1Database){
 const row=await DB.prepare('SELECT enabled,updated_at FROM study_question_source WHERE id=1').first<{enabled:number;updated_at:number}>().catch((error:unknown)=>{
  if(error instanceof Error&&/no such table: (?:main\.)?study_question_source/i.test(error.message))return null;
  throw error;
 });
 return {enabled:row?.enabled===1,updatedAt:row?.updated_at??null};
}
async function staticFiles(assets:Fetcher,origin:string){
 const response=await assets.fetch(new Request(new URL(STUDY_MANIFEST_URL,origin)));
 if(!response.ok)throw Error('MM_STUDY_MANIFEST_UNAVAILABLE');
 return validateStudyManifest(await response.json());
}
export async function studySource(DB:D1Database,assets:Fetcher,origin:string){
 const [config,files]=await Promise.all([readStudyConfig(DB),staticFiles(assets,origin)]);
 return {...config,files};
}
export async function setStudySource(DB:D1Database,assets:Fetcher,origin:string,enabled:boolean){
 if(enabled&&!(await staticFiles(assets,origin)).length)return false;
 const result=await DB.prepare('UPDATE study_question_source SET enabled=?,updated_at=? WHERE id=1').bind(Number(enabled),Date.now()).run();
 return result.meta.changes===1;
}
// Temporary compatibility for tabs running the previous frontend. No payload is read from D1.
export async function publicStudyBank(DB:D1Database,assets:Fetcher,origin:string,key:string){
 if(!(await readStudyConfig(DB)).enabled)return {source:'generated'};
 const entry=(await staticFiles(assets,origin)).find((f:{key:string})=>f.key===key);
 if(!entry)return {source:'generated'};
 const response=await assets.fetch(new Request(new URL(studyAssetUrl(entry),origin)));
 if(!response.ok)throw Error('MM_STUDY_BANK_UNAVAILABLE');
 return {source:'json',bank:await response.json()};
}
