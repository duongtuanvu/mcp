import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGradeBank} from '../scripts/studytv-generator.snapshot.mjs';
const levels=['medium','hard','very-hard'];
test('StudyTV snapshot: 30,000 questions across grades, levels and subjects',()=>{
 let total=0;
 for(let grade=1;grade<=5;grade++)for(const level of levels){
   const bank=generateGradeBank(grade,level);
   assert.equal(bank.questions.length,2000);
   assert.deepEqual(bank.counts,[500,500,500,500]);
   const seen=new Set();
   for(const question of bank.questions){
     assert.equal(question.options.length,4);
     assert.equal(new Set(question.options).size,4);
     assert.ok(question.correct>=0&&question.correct<4);
     assert.ok(question.options[question.correct]?.length>0);
     assert.ok(question.explanation?.length>0);
     const key=question.subject+'|'+question.text;
     assert.ok(!seen.has(key),'Duplicate question: '+key);
     seen.add(key);
   }
   total+=bank.questions.length;
 }
 assert.equal(total,30000);
});
