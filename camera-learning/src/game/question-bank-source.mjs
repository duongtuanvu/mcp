import { listeningContentKey } from './question-content.mjs';
import { diagramDataUrl } from './question-visual.mjs';
import { GRADES, LEVELS, SUBJECTS, bankUrl, validateBank } from './rules.mjs';

export const QUESTION_FILE_SCHEMA = 1;
export const MAX_STUDY_QUESTIONS = 4000;
export const STUDY_MANIFEST_URL = '/question-bank-assets/manifest.json';
export const STUDY_SOURCE_URL = '/api/study/question-source';
const BANK_CACHE_LIMIT = 4;
const bankCache = new Map();
const slug = /^[\p{L}\p{N}_-]{1,80}$/u;
const reserved = new Set(['__proto__', 'constructor', 'prototype']);

export function questionFileKey(grade, subject, level) {
 if (!GRADES.includes(grade) || !SUBJECTS.some(s=>s.id===subject) || !LEVELS.some(l=>l.id===level)) {
  throw Error('Lớp, môn hoặc độ khó không hợp lệ.');
 }
 return `${grade}_${subject}_${level}`;
}

function normalizeSpeech(s,originalOptions,options){
 if(!s||typeof s!=='object'||typeof s.readOptions!=='boolean')throw Error('MM_STUDY_SPEECH_INVALID');
 const text=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('MM_STUDY_SPEECH_TEXT');return v.normalize('NFC').trim();};
 const segments=v=>{
  if(!Array.isArray(v)||!v.length||v.length>32)throw Error('MM_STUDY_SPEECH_SEGMENTS');
  return v.map(x=>{if(!x||!['vi-VN','en-US'].includes(x.lang))throw Error('MM_STUDY_SPEECH_LANG');return {lang:x.lang,text:text(x.text,2000)};});
 };
 const out={segments:segments(s.segments),readOptions:s.readOptions};
 if(s.mode!==undefined){out.mode=text(s.mode,80);out.fallbackText=text(s.fallbackText,2000);}
 if(s.optionLabels!==undefined){if(!s.optionLabels||typeof s.optionLabels!=='object')throw Error('MM_STUDY_SPEECH_LABELS');out.optionLabels=Object.fromEntries(options.map((o,i)=>[o,text(s.optionLabels[originalOptions[i]],250)]));}
 if(s.optionSegments!==undefined){if(!s.optionSegments||typeof s.optionSegments!=='object')throw Error('MM_STUDY_SPEECH_OPTIONS');out.optionSegments=Object.fromEntries(options.map((o,i)=>[o,segments(s.optionSegments[originalOptions[i]])]));}
 if(out.mode&&!out.optionLabels)throw Error('MM_STUDY_SPEECH_LABELS');
 return out;
}

export function validateQuestionFile(data, grade, subject, level) {
 questionFileKey(grade, subject, level);
 if (!data || data.schemaVersion !== QUESTION_FILE_SCHEMA || data.grade !== grade ||
     data.subject !== subject || data.level !== level || !Array.isArray(data.questions)) {
  throw Error('File JSON không đúng schemaVersion, lớp, môn hoặc độ khó.');
 }
 if (data.questions.length < 20 || data.questions.length > MAX_STUDY_QUESTIONS) {
  throw Error('Một bộ cần có từ 20 đến 4.000 câu hỏi.');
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
   const speech=q.speech===undefined?undefined:normalizeSpeech(q.speech,q.options,options);
   if(q.visual!==undefined){
    diagramDataUrl(q.visual);
    if(q.visual.format==='image-v1'&&q.visual.src.startsWith('/question-images/')){
     const prefix='/question-images/'+questionFileKey(grade,subject,level)+'/'+q.id+'.';
     if(!q.visual.src.startsWith(prefix))throw Error('MM_STUDY_IMAGE_ID_MISMATCH');
    }
   }
   const prompt=identity(text)+(q.visual?'|'+JSON.stringify(q.visual):'')+listeningContentKey({speech,options});
   if(prompts.has(prompt))throw Error('Nội dung câu hỏi bị trùng.');
   ids.add(q.id);prompts.add(prompt);topics.set(topic,(topics.get(topic)||0)+1);
   return {id:q.id,text,subject,topic,category:topic,options,correct:q.correct,explanation,...(context?{context}:{}),...(q.visual?{visual:q.visual}:{}),...(speech?{speech}:{}),...(Number.isInteger(q.semester)&&[1,2].includes(q.semester)?{semester:q.semester}:{}),...(typeof q.topicName==='string'&&q.topicName.trim()?{topicName:clean(q.topicName,200,'Tên chủ đề')}:{}),...(['mental','paper'].includes(q.effort)?{effort:q.effort}:{})};
  }catch(error){throw Error(`Câu ${i+1}: ${error.message}`);}
 });
 if([...topics.values()].filter(count=>count>=4).length<5) {
  throw Error('Đánh giá năng lực cần ít nhất 5 chủ đề, mỗi chủ đề có ít nhất 4 câu khác nhau.');
 }
 return {schemaVersion:QUESTION_FILE_SCHEMA,grade,subject,level,questions};
}

export function validateStudyManifest(value) {
 if (!value || value.schemaVersion!==1 || !Array.isArray(value.files) || value.files.length>60) throw Error('MM_STUDY_MANIFEST_INVALID');
 const keys=new Set();
 for(const f of value.files){
  if(!f||typeof f.key!=='string')throw Error('MM_STUDY_MANIFEST_KEY');
  const [g,s,l]=f.key.split('_');
  if(questionFileKey(Number(g),Number(s),l)!==f.key||keys.has(f.key)||!Number.isInteger(f.question_count)||f.question_count<20||f.question_count>MAX_STUDY_QUESTIONS||typeof f.hash!=='string'||! /^[a-f0-9]{64}$/.test(f.hash))throw Error('MM_STUDY_MANIFEST_ENTRY: '+f.key);
  keys.add(f.key);
 }
 return value.files;
}
export function studyAssetUrl(entry){return '/question-bank-assets/banks/'+entry.key+'.'+entry.hash+'.json';}
async function readJson(fetcher,url,options,code){
 const res=await fetcher(url,options);
 if(!res.ok)throw Error(code+': HTTP '+res.status);
 try{return await res.json();}catch{throw Error(code+': JSON không hợp lệ');}
}
async function loadBank(url,fetcher,options,validate){
 // Test fetchers never share production cache. Abort signals remain caller-specific.
 const cacheable=fetcher===globalThis.fetch;
 if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(cacheable&&bankCache.has(url)){
  const hit=bankCache.get(url);bankCache.delete(url);bankCache.set(url,hit);return hit;
 }
 const data=validate(await readJson(fetcher,url,options,'MM_STUDY_BANK_LOAD'));
 if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(cacheable){bankCache.set(url,data);while(bankCache.size>BANK_CACHE_LIMIT)bankCache.delete(bankCache.keys().next().value);}
 return data;
}
/** Only the three study pages use this. Standalone Vite defaults to generated banks.
 * @param {number} grade
 * @param {string} level
 * @param {number} subject
 * @param {{signal?: AbortSignal, fetcher?: typeof fetch, staticOnly?: boolean}} [options]
 */
export async function loadStudyQuestions(grade,level,subject,{signal,fetcher=fetch,staticOnly=!!import.meta.env?.DEV}={}){
 const key=questionFileKey(grade,subject,level),options={signal,credentials:'omit'};
 if(!staticOnly){
  const config=await readJson(fetcher,STUDY_SOURCE_URL,options,'MM_STUDY_SOURCE_LOAD');
  if(typeof config.enabled!=='boolean')throw Error('MM_STUDY_SOURCE_INVALID');
  if(config.enabled){
   const entries=validateStudyManifest(await readJson(fetcher,STUDY_MANIFEST_URL,{...options,cache:'no-cache'},'MM_STUDY_MANIFEST_LOAD'));
   const entry=entries.find(f=>f.key===key);
   if(entry){
    const questions=await loadBank(studyAssetUrl(entry),fetcher,options,data=>validateQuestionFile(data,grade,subject,level).questions);
    if(questions.length!==entry.question_count)throw Error('MM_STUDY_BANK_COUNT_MISMATCH');
    return {source:'json',questions};
   }
  }
 }
 const questions=await loadBank(bankUrl(grade,level,subject),fetcher,options,data=>validateBank(data,grade,level,subject));
 return {source:'generated',questions};
}
