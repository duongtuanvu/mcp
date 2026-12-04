import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGradeBank} from '../scripts/studytv-generator.snapshot.mjs';
const levels=['medium','hard','very-hard'];
const banks=[];
for(let grade=1;grade<=5;grade++)for(const level of levels)banks.push(generateGradeBank(grade,level));

test('StudyTV snapshot: 30,000 questions across grades, levels and subjects',()=>{
 let total=0;
 for(const bank of banks){
   assert.equal(bank.questions.length,2000);
   assert.deepEqual(bank.counts,[500,500,500,500]);
   const seen=new Set();
   for(const question of bank.questions){
     assert.equal(question.options.length,4);
     assert.equal(new Set(question.options).size,4);
     assert.ok(question.correct>=0&&question.correct<4);
     assert.ok(question.options[question.correct]?.length>0);
     assert.ok(question.explanation?.length>0);
     // The scene label (context) is shown separately from the sentence the child reads.
     const key=question.subject+'|'+(question.context||'')+'|'+question.text;
     assert.ok(!seen.has(key),'Duplicate question: '+key);
     seen.add(key);
   }
   total+=bank.questions.length;
 }
 assert.equal(total,30000);
});

test('The correct answer is spread evenly over A/B/C/D in every subject of every bank',()=>{
 for(const bank of banks)for(let subject=0;subject<4;subject++){
   const positions=[0,0,0,0];
   for(const q of bank.questions)if(q.subject===subject)positions[q.correct]++;
   // 500 questions → 125 expected per letter. A fixed letter (the old bug) would be 500/0/0/0.
   for(const n of positions)assert.ok(n>=85&&n<=165,
     `grade ${bank.grade} ${bank.level} subject ${subject}: skewed answer positions ${positions.join('/')}`);
 }
});

test('Numeric answers cannot be found by picking the smallest or the largest option',()=>{
 for(const bank of banks)for(const subject of [0,2]){
   let smallest=0,largest=0,count=0;
   for(const q of bank.questions){
     if(q.subject!==subject)continue;
     const values=q.options.map(Number);
     assert.ok(values.every(v=>Number.isInteger(v)&&v>=0),'numeric options expected: '+q.options);
     count++;
     if(Math.min(...values)===values[q.correct])smallest++;
     if(Math.max(...values)===values[q.correct])largest++;
   }
   assert.equal(count,500);
   assert.ok(smallest<count*0.45,`grade ${bank.grade} ${bank.level} subject ${subject}: answer is the smallest ${smallest}/500 times`);
   assert.ok(largest<count*0.45,`grade ${bank.grade} ${bank.level} subject ${subject}: answer is the largest ${largest}/500 times`);
 }
});

test('Every question has a stable id within its subject, and generation is deterministic',()=>{
 const again=generateGradeBank(3,'hard');
 const first=banks.find(b=>b.grade===3&&b.level==='hard');
 assert.deepEqual(again.questions,first.questions,'two builds must produce identical banks');
 for(let subject=0;subject<4;subject++){
   const ids=first.questions.filter(q=>q.subject===subject).map(q=>q.id);
   assert.deepEqual(ids,Array.from({length:500},(_,i)=>i));
 }
});

test('Question sentences no longer carry the filler "lesson" prefix',()=>{
 for(const bank of banks)for(const q of bank.questions){
   assert.ok(!/^During a \w+ lesson/.test(q.text),q.text);
   assert.ok(!q.text.startsWith('Trong buổi học ở'),q.text);
 }
});

import {generatePriorityPreviewBank} from '../scripts/curriculum-generator.mjs';
import {validateBank,bankVersionForSubject,bankUrl,questionContentKey} from '../src/game/rules.mjs';
test('Mixed v8/v3 build validates every generated bank',()=>{
 let total=0;
 for(let grade=1;grade<=5;grade++)for(const level of levels)for(const subject of [0,1,2,3]){
  const bank=subject===3?{grade,level,subject,version:3,questions:generateGradeBank(grade,level).questions.filter(q=>q.subject===3)}:generatePriorityPreviewBank(grade,level,subject);
  assert.equal(validateBank(bank,grade,level,subject).length,bank.questions.length);
  assert.equal(bank.version,bankVersionForSubject(subject));assert.ok(bankUrl(grade,level,subject).endsWith('?v='+bank.version));
  if(subject!==3)assert.equal(new Set(bank.questions.map(questionContentKey)).size,bank.questions.length);
  total+=bank.questions.length;
 }
 assert.equal(total,62412);
});
