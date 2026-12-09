import { shuffleOptions, GRADES, SUBJECTS, LEVELS, bankVersionForSubject } from '../game/rules.mjs';
import { distinctQuestions, gradeWorksheet } from '../practice-core.mjs';

export const ASSESSMENT_COUNT=20;
export const MAX_HISTORY=8;
const shuffle=(items,rand)=>{
 const copy=[...items];
 for(let i=copy.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
 return copy;
};
const validTopic=key=>typeof key==='string' && /^[\p{L}\p{N}_-]{1,80}$/u.test(key) && !['__proto__','constructor','prototype'].includes(key);
const topicKey=q=>validTopic(q.category)?q.category:'other';
export function createAssessment(bank,rand=Math.random){
 const pool=distinctQuestions(bank);
 if(pool.length<ASSESSMENT_COUNT)throw Error('Chưa đủ 20 câu khác nhau để đánh giá môn này.');
 const groups=new Map();
 for(const q of pool){const key=topicKey(q);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(q);}
 const allQueues=shuffle([...groups.values()],rand).map(q=>shuffle(q,rand));
 const eligible=allQueues.filter(q=>q.length>=4);
 const queues=pool.some(q=>q.topic&&q.topic===q.category)&&eligible.length>=5?eligible.slice(0,5):allQueues;
 const selected=[];
 while(selected.length<ASSESSMENT_COUNT){
  for(const queue of queues){if(queue.length&&selected.length<ASSESSMENT_COUNT)selected.push(queue.pop());}
 }
 return shuffle(selected,rand).map(q=>shuffleOptions(q,rand));
}
export function topicBand(topic){
 if(topic.total<4)return 'insufficient';
 const ratio=topic.correct/topic.total;
 return ratio>=.8?'strong':ratio<.6?'review':'developing';
}
export function summarizeAssessment(questions,answers,meta){
 const score=gradeWorksheet(questions,answers);
 if(score.total!==ASSESSMENT_COUNT||score.answered!==score.total)throw Error('Cần trả lời đủ 20 câu trước khi nộp.');
 const groups=new Map();
 questions.forEach((q,i)=>{
  const key=topicKey(q),row=groups.get(key)||{key,correct:0,total:0};
  row.total++;if(score.items[i].ok)row.correct++;groups.set(key,row);
 });
 const record={id:meta.id,createdAt:meta.createdAt,grade:meta.grade,subject:meta.subject,level:meta.level,bankVersion:bankVersionForSubject(meta.subject),method:1,...(meta.questionSource==='json'?{questionSource:'json'}:{}),correct:score.correct,total:score.total,topics:[...groups.values()].sort((a,b)=>a.key.localeCompare(b.key))};
 const valid=sanitizeAssessmentHistory([record]);
 if(!valid.length)throw Error('Kết quả đánh giá không hợp lệ.');
 return valid[0];
}
export function sanitizeAssessmentHistory(input){
 if(!Array.isArray(input))return [];
 const records=new Map();
 for(const item of input.slice(0,100)){
  if(!item||typeof item!=='object'||typeof item.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(item.id)||
   !Number.isSafeInteger(item.createdAt)||item.createdAt<=0||item.createdAt>Date.now()+86400000||
   !GRADES.includes(item.grade)||!SUBJECTS.some(s=>s.id===item.subject)||!LEVELS.some(l=>l.id===item.level)||
   item.method!==1||!Number.isInteger(item.bankVersion)||item.bankVersion<1||item.bankVersion>1000||
   item.total!==ASSESSMENT_COUNT||!Number.isInteger(item.correct)||item.correct<0||item.correct>item.total||
   !Array.isArray(item.topics)||!item.topics.length||item.topics.length>ASSESSMENT_COUNT)continue;
  const keys=new Set();let total=0,correct=0;const topics=[];let invalid=false;
  for(const row of item.topics){
   if(!row||!validTopic(row.key)||keys.has(row.key)||!Number.isInteger(row.total)||row.total<1||row.total>ASSESSMENT_COUNT||
    !Number.isInteger(row.correct)||row.correct<0||row.correct>row.total){invalid=true;break;}
   keys.add(row.key);total+=row.total;correct+=row.correct;topics.push({key:row.key,correct:row.correct,total:row.total});
  }
  if(invalid||total!==item.total||correct!==item.correct||records.has(item.id))continue;
  records.set(item.id,{id:item.id,createdAt:item.createdAt,grade:item.grade,subject:item.subject,level:item.level,bankVersion:item.bankVersion,method:1,...(item.questionSource==='json'?{questionSource:'json'}:{}),correct:item.correct,total:item.total,topics});
 }
 return [...records.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,MAX_HISTORY);
}
export function practiceHref(record,key=''){
 const params=new URLSearchParams({grade:String(record.grade),subject:String(record.subject),level:record.level,count:'10'});
 if(validTopic(key)&&key!=='other'&&(record.bankVersion===undefined||record.bankVersion===bankVersionForSubject(record.subject)))params.set('topic',key);
 return '/tao-de-thi/?'+params;
}
