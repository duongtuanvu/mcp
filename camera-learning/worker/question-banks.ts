import { questionFileKey, validateQuestionFile } from '../src/game/question-bank-source.mjs';

export function isStudyBankKey(key:string){
 const parts=key.split('_');
 if(parts.length!==3)return false;
 const [grade,subject,level]=parts;
 try{return questionFileKey(Number(grade),Number(subject),level)===key;}catch{return false;}
}
export async function studySource(DB:D1Database){
 const [settings,files]=await DB.batch([
  DB.prepare('SELECT enabled,updated_at FROM study_question_source WHERE id=1'),
  DB.prepare('SELECT key,question_count,updated_at FROM study_question_files ORDER BY key')
 ]);
 const config=settings.results[0];
 return {enabled:config?.enabled===1,updatedAt:config?.updated_at??null,files:files.results};
}
export async function setStudySource(DB:D1Database,enabled:boolean){
 // Enable atomically only after there is a valid uploaded bank.
 const result=await DB.prepare('UPDATE study_question_source SET enabled=?,updated_at=? WHERE id=1 AND (?=0 OR EXISTS(SELECT 1 FROM study_question_files))')
  .bind(Number(enabled),Date.now(),Number(enabled)).run();
 return result.meta.changes===1;
}
export async function saveStudyFile(DB:D1Database,key:string,file:unknown){
 const [grade,subject,level]=key.split('_');
 const bank=validateQuestionFile(file,Number(grade),Number(subject),level);
 return DB.prepare('INSERT INTO study_question_files(key,payload,question_count,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload,question_count=excluded.question_count,updated_at=excluded.updated_at')
  .bind(key,JSON.stringify(bank),bank.questions.length,Date.now()).run();
}
export async function publicStudyBank(DB:D1Database,key:string){
 const row=await DB.prepare('SELECT s.enabled, f.payload FROM study_question_source s LEFT JOIN study_question_files f ON s.enabled=1 AND f.key=? WHERE s.id=1').bind(key)
  .first<{enabled:number;payload:string|null}>().catch((error:unknown)=>{
   // Before migration, only the legacy source is possible. Other DB failures are not a fallback.
   if(error instanceof Error&&/no such table: (?:main\.)?study_question_(?:source|files)/i.test(error.message))return null;
   throw error;
  });
 if(row?.enabled!==1)return {source:'generated'} as const;
 if(!row.payload)return null;
 return {source:'json',bank:JSON.parse(row.payload)} as const;
}
