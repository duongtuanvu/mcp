import { GRADES, LEVELS, SUBJECTS, bankUrl, validateBank } from './rules.mjs';

export const QUESTION_FILE_SCHEMA = 1;
export const QUESTION_FILE_MAX_BYTES = 512_000;
const slug = /^[\p{L}\p{N}_-]{1,80}$/u;
const reserved = new Set(['__proto__', 'constructor', 'prototype']);

export function questionFileKey(grade, subject, level) {
 if (!GRADES.includes(grade) || !SUBJECTS.some(s=>s.id===subject) || !LEVELS.some(l=>l.id===level)) {
  throw Error('Lớp, môn hoặc độ khó không hợp lệ.');
 }
 return `${grade}_${subject}_${level}`;
}

export function validateQuestionFile(data, grade, subject, level) {
 questionFileKey(grade, subject, level);
 if (!data || data.schemaVersion !== QUESTION_FILE_SCHEMA || data.grade !== grade ||
     data.subject !== subject || data.level !== level || !Array.isArray(data.questions)) {
  throw Error('File JSON không đúng schemaVersion, lớp, môn hoặc độ khó.');
 }
 if (data.questions.length < 20 || data.questions.length > 1500) {
  throw Error('Một bộ cần có từ 20 đến 1.500 câu hỏi.');
 }
 const clean=(s,max,label)=>{
  if(typeof s!=='string'||!s.trim()||s.length>max)throw Error(label+' không hợp lệ.');
  return s.normalize('NFC').trim();
 };
 const identity=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('vi-VN');
 const ids=new Set(), prompts=new Set(), topics=new Map();
 const questions=data.questions.map((q,i)=>{
  try {
   if(!q||!Number.isSafeInteger(q.id)||q.id<0||ids.has(q.id))throw Error('ID phải là số nguyên duy nhất.');
   const text=clean(q.text,2000,'Câu hỏi'), topic=clean(q.topic,80,'Chủ đề');
   if(!slug.test(topic)||reserved.has(topic))throw Error('Mã chủ đề chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.');
   if(q.subject!==undefined&&q.subject!==subject)throw Error('Câu hỏi không đúng môn.');
   if(!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>=4)throw Error('Cần có bốn lựa chọn và chỉ số đáp án từ 0 đến 3.');
   const options=q.options.map(s=>clean(s,500,'Lựa chọn'));
   if(new Set(options.map(identity)).size!==4)throw Error('Lựa chọn bị trùng.');
   const explanation=clean(q.explanation,3000,'Lời giải');
   const context=q.context===undefined?undefined:clean(q.context,3000,'Ngữ cảnh');
   if(q.visual!==undefined||q.speech!==undefined)throw Error('Bộ JSON v1 chỉ hỗ trợ câu hỏi văn bản, không có hình hoặc kịch bản đọc riêng.');
   const prompt=identity(text);
   if(prompts.has(prompt))throw Error('Nội dung câu hỏi bị trùng.');
   ids.add(q.id);prompts.add(prompt);topics.set(topic,(topics.get(topic)||0)+1);
   return {id:q.id,text,subject,topic,category:topic,options,correct:q.correct,explanation,...(context?{context}:{})};
  }catch(error){throw Error(`Câu ${i+1}: ${error.message}`);}
 });
 if([...topics.values()].filter(count=>count>=4).length<5) {
  throw Error('Đánh giá năng lực cần ít nhất 5 chủ đề, mỗi chủ đề có ít nhất 4 câu khác nhau.');
 }
 return {schemaVersion:QUESTION_FILE_SCHEMA,grade,subject,level,questions};
}

/** Only the three study pages import this. The camera game keeps using the generated bank.
 * @param {number} grade
 * @param {string} level
 * @param {number} subject
 * @param {{signal?: AbortSignal, fetcher?: typeof fetch, staticOnly?: boolean}} [options]
 */
export async function loadStudyQuestions(grade, level, subject, {signal,fetcher=fetch,staticOnly=!!import.meta.env?.DEV}={}) {
 const key=questionFileKey(grade,subject,level);
 const options={signal,credentials:'omit'};
 if(!staticOnly){
  const response=await fetcher('/api/study/question-bank?key='+encodeURIComponent(key),{...options,cache:'no-store'});
  if(!response.ok){
   if(response.status===404)throw Error('Chưa có bộ câu hỏi JSON cho lớp, môn và độ khó này.');
   throw Error('Không kiểm tra được nguồn câu hỏi. Hãy thử lại.');
  }
  const data=await response.json();
  if(data.source==='json')return {source:'json',questions:validateQuestionFile(data.bank,grade,subject,level).questions};
  if(data.source!=='generated')throw Error('Nguồn câu hỏi không hợp lệ.');
 }
 const response=await fetcher(bankUrl(grade,level,subject),options);
 if(!response.ok)throw Error('Không tải được bộ câu hỏi.');
 return {source:'generated',questions:validateBank(await response.json(),grade,level,subject)};
}
