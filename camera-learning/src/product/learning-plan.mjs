import { bankVersionForSubject, GRADES, SUBJECTS, LEVELS } from '../game/rules.mjs';
import { sanitizeAssessmentHistory, practiceHref } from '../assessment/core.mjs';
export function buildLearningPlan(profile,history,days=1,now=Date.now()){
 if(![1,7].includes(days)||!GRADES.includes(profile.grade)||!SUBJECTS.some(s=>s.id===profile.subject)||!LEVELS.some(l=>l.id===profile.difficulty))throw Error('Invalid plan settings');
 // Use only comparable evidence. A topic needs at least 4 questions in the most recent matching assessment.
 const record=sanitizeAssessmentHistory(history).find(r=>r.grade===profile.grade&&r.subject===profile.subject&&r.level===profile.difficulty&&r.bankVersion===bankVersionForSubject(profile.subject)&&r.createdAt<=now&&now-r.createdAt<=30*86400000);
 const topics=(record?.topics||[]).filter(t=>t.total>=4&&t.key!=='other').sort((a,b)=>a.correct/a.total-b.correct/b.total||a.key.localeCompare(b.key));
 const review=topics.filter(t=>t.correct/t.total<.8);
 const tasks=[];
 let reviewIndex=0;
 const base={grade:profile.grade,subject:profile.subject,level:profile.difficulty};
 for(let i=0;i<days;i++){
  const day=i+1;
  if(day===3||day===6){tasks.push({day,kind:'rest',minutes:0,topic:null,href:null});continue;}
  if(day===7){tasks.push({day,kind:'reassess',minutes:10,topic:null,href:'/danh-gia-nang-luc/'});continue;}
  if(!record&&day===1){tasks.push({day,kind:'assess',minutes:10,topic:null,href:'/danh-gia-nang-luc/'});continue;}
  const t=day===5?undefined:review[reviewIndex++%Math.max(review.length,1)];
  tasks.push({day,kind:'practice',minutes:10,topic:t?.key||null,href:practiceHref(base,t?.key),...(t?{correct:t.correct,total:t.total}:{})});
 }
 return {grade:base.grade,subject:base.subject,level:base.level,evidenceAt:record?.createdAt??null,tasks};
}
