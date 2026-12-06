import {generatePriorityPreviewBank} from '../scripts/curriculum-generator.mjs';
import {questionContentKey} from '../src/game/rules.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGradeBank } from '../scripts/studytv-generator.snapshot.mjs';
import { createAssessment, summarizeAssessment, sanitizeAssessmentHistory, topicBand, practiceHref, ASSESSMENT_COUNT } from '../src/assessment/core.mjs';
const meta={id:'fixture-1',createdAt:Date.now(),grade:3,subject:0,level:'medium'};
test('Assessment samples distinct prompts across all grade/level/subject banks with correct option mapping',()=>{
 for(let grade=1;grade<=5;grade++)for(const level of ['medium','hard','very-hard']){
  const bank=generateGradeBank(grade,level);
  for(let subject=0;subject<4;subject++){
   const original=subject===3?bank.questions.filter(q=>q.subject===subject):generatePriorityPreviewBank(grade,level,subject).questions;
   const selected=createAssessment(original);
   assert.equal(selected.length,ASSESSMENT_COUNT);
   assert.equal(new Set(selected.map(questionContentKey)).size,ASSESSMENT_COUNT);
   for(const q of selected)assert.equal(q.options[q.correct],original.find(o=>o.id===q.id).options[original.find(o=>o.id===q.id).correct]);
   const topics=new Set(original.map(q=>q.category));
   assert.equal(new Set(selected.map(q=>q.category)).size,subject===3?topics.size:5);
   const result=summarizeAssessment(selected,selected.map(q=>q.correct),{...meta,grade,level,subject});
   assert.equal(result.correct,20);assert.equal(result.topics.reduce((n,t)=>n+t.total,0),20);
   assert.ok(!('answers' in result));
  }
 }
});
test('Assessment rejects unfinished answers and does not classify small samples',()=>{
 const items=createAssessment(generateGradeBank(3,'medium').questions.filter(q=>q.subject===0));
 assert.throws(()=>summarizeAssessment(items,Array(20).fill(null),meta));
 assert.equal(topicBand({correct:3,total:3}),'insufficient');
 assert.equal(topicBand({correct:4,total:5}),'strong');
 assert.equal(topicBand({correct:2,total:4}),'review');
 assert.equal(topicBand({correct:3,total:4}),'developing');
});
test('History rejects inconsistent totals, strips unexpected properties, deduplicates and bounds records',()=>{
 const items=createAssessment(generateGradeBank(3,'medium').questions.filter(q=>q.subject===0));
 const record=summarizeAssessment(items,items.map(q=>q.correct),meta);
 assert.deepEqual(sanitizeAssessmentHistory([{...record,correct:19}]),[]);
 assert.deepEqual(sanitizeAssessmentHistory([{...record,topics:[{key:'__proto__',correct:20,total:20}]}]),[]);
 assert.equal(sanitizeAssessmentHistory([record,{...record,answers:[1],name:'Test'}]).length,1);
 const clean=sanitizeAssessmentHistory([{...record,name:'Test',answers:[1]}])[0];
 assert.ok(!('name' in clean));assert.ok(!('answers' in clean));
 assert.equal(sanitizeAssessmentHistory(Array.from({length:12},(_,i)=>({...record,id:'r-'+i,createdAt:record.createdAt-i}))).length,8);
 const u=new URL(practiceHref(record,'geometry'),'https://example.test');
 assert.equal(u.pathname,'/tao-de-thi/');assert.equal(u.searchParams.get('topic'),'geometry');assert.equal(u.searchParams.get('grade'),'3');
 assert.equal(new URL(practiceHref(record),'https://example.test').searchParams.has('topic'),false);
});
