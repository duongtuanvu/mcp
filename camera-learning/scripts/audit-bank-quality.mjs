import {generatePriorityPreviewBank,LEVELS} from './curriculum-generator.mjs';
import {computationForAudit} from './distractor-quality.mjs';
const ratio=(n,d)=>d?Math.round(n/d*10000)/100:null;
const report=[];
for(const grade of [1,2,3,4,5])for(const subject of [0,2])for(const level of LEVELS){
 const qs=generatePriorityPreviewBank(grade,level,subject).questions;
 const sums=[0,0,0,0],den=[0,0,0,0];let audited=0,numeric=0,adjacent=0,wrongDigits=0,mental=0,paper=0,singleDigitExact=0;
 function score(i,pool,correct){if(!pool.length)return;den[i]++;if(pool.includes(correct))sums[i]+=1/pool.length;}
 for(const q of qs){
  if(q.effort==='mental')mental++;else paper++;
  if(q.audit.distractorReasons?.length===3)audited++;
  if(!q.options.every(v=>/^\d+$/.test(v)))continue;
  numeric++;const opts=q.options.map(Number),answer=opts[q.correct],sorted=[...opts].sort((a,b)=>a-b),wrong=opts.filter((_,i)=>i!==q.correct);
  score(0,sorted.slice(1,3),answer);
  const prompt=new Set((q.text.match(/\d+/g)||[]).map(Number)),notPrompt=opts.filter(x=>!prompt.has(x));
  score(1,notPrompt.length?notPrompt:opts,answer);
  const operation=computationForAudit(q.audit);
  if(operation&&answer<10&&['+','-','×'].includes(operation[0]))singleDigitExact++;
  if(operation&&answer>=10&&['+','-','×'].includes(operation[0])){
   const [op,a,b]=operation,last=((op==='+'?a+b:op==='-'?a-b:a*b)%10+10)%10;
   score(2,opts.filter(x=>x%10===last),answer);
  }
  const noAdjacent=opts.filter(x=>!opts.some(y=>Math.abs(x-y)===1));
  score(3,noAdjacent.length?noAdjacent:opts,answer);
  if(wrong.filter(v=>Math.abs(v-answer)===1).length>1)adjacent++;
  if(wrong.some(v=>String(v).length!==String(answer).length))wrongDigits++;
 }
 report.push({grade,subject,level,mental,paper,total:qs.length,audited,numeric,adjacent,wrongDigits,singleDigitExact,guess:sums.map((v,i)=>ratio(v,den[i])),samples:den});
}
for(const r of report)console.log(JSON.stringify(r));
const failed=report.filter(r=>r.guess.some(x=>x!==null&&x>35));
console.log('BANK_GUESS_OVER_35',failed.length,'of',report.length);
