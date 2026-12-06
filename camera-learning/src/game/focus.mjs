import {TOPIC_CATALOG,CURRICULUM_LABELS} from './curriculum-index.mjs';
import {bankKey,bankUrl,validateBank,chooseQuestions,shuffleOptions,questionIdentity,LEVELS} from './rules.mjs';
export const availableTopics=(grade,subject)=>TOPIC_CATALOG[grade+'-'+subject]||[];
export function normalizeFocusTopics(input,grade,subject){
 const valid=new Set(availableTopics(grade,subject).map(t=>t.id));
 return [...new Set(Array.isArray(input)?input.filter(t=>typeof t==='string'&&valid.has(t)):[])].slice(0,3);
}
export function sanitizeFocusTopics(input){
 const out={};for(let grade=1;grade<=5;grade++)for(let subject=0;subject<4;subject++){
  const key=grade+'-'+subject,ids=normalizeFocusTopics(input&&typeof input==='object'?input[key]:null,grade,subject);if(ids.length)out[key]=ids;
 }return out;
}
export const selectedTopics=(data,grade,subject)=>normalizeFocusTopics(data?.focusTopics?.[grade+'-'+subject],grade,subject);
export function focusLabel(data,grade,subject){const ids=selectedTopics(data,grade,subject);return ids.length?ids.map(id=>CURRICULUM_LABELS[id]||id).join(' · '):'Ôn tổng hợp';}
export async function loadBank(grade,level,subject,signal,fetcher=fetch){
 const key=bankKey(grade,level,subject),res=await fetcher(bankUrl(grade,level,subject),{signal});
 if(!res.ok)throw Error('BANK_FETCH_FAILED: '+key);
 return validateBank(await res.json(),grade,level,subject).map(q=>({...q,sourceBankKey:key}));
}
export async function loadFocusedBattle({grade,level,subject,count=5,data,signal,fetcher=fetch,rand=Math.random}){
 const key=bankKey(grade,level,subject),topics=selectedTopics(data,grade,subject);
 const current=await loadBank(grade,level,subject,signal,fetcher),queues=data?.reviewQueue||{},recent=data?.recentIds||{};
 const others=LEVELS.map(l=>l.id).filter(l=>l!==level&&queues[bankKey(grade,l,subject)]?.length);
 const loaded=await Promise.allSettled(others.map(l=>loadBank(grade,l,subject,signal,fetcher)));
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const lists=[];
 for(let i=0;i<loaded.length;i++){
  const result=loaded[i],oldKey=bankKey(grade,others[i],subject);
  if(result.status!=='fulfilled'){console.warn('BANK_REVIEW_FETCH_FAILED',oldKey);continue;}
  const byId=new Map(result.value.map(q=>[q.id,q]));
  lists.push((queues[oldKey]||[]).map(id=>byId.get(id)).filter(Boolean));
 }
 const byId=new Map(current.map(q=>[q.id,q]));lists.push((queues[key]||[]).map(id=>byId.get(id)).filter(Boolean));
 const start=Math.floor(rand()*lists.length),ordered=lists.slice(start).concat(lists.slice(0,start)),reviewQuestions=[];
 for(let i=0;i<Math.max(0,...ordered.map(l=>l.length));i++)for(const list of ordered)if(list[i])reviewQuestions.push(list[i]);
 const reviewKeys=new Set(reviewQuestions.map(questionIdentity));
 const questions=chooseQuestions(current,count,rand,{topics,reviewQuestions,avoidIds:recent[key]||[],weakTopicStats:data?.learningStats||{},mentalOnly:true}).map(q=>shuffleOptions(q,rand));
 if(questions.length!==count)throw Error('BANK_SESSION_SHORTAGE: '+key);
 return {questions,reviewKeys,topics};
}
export function groupQuestionResults(questions,missedKeys,reviewKeys){
 const groups=new Map();for(const q of questions){
  const id=questionIdentity(q),key=q.sourceBankKey;if(!id||!key)continue;
  if(!groups.has(key))groups.set(key,{key,asked:[],missed:[],mastered:[]});
  const row=groups.get(key);row.asked.push(q.id);
  if(missedKeys.has(id))row.missed.push(q.id);else if(reviewKeys.has(id))row.mastered.push(q.id);
 }return [...groups.values()];
}
