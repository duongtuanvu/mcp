import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateQuestionFile} from '../src/game/question-bank-source.mjs';
import {createWorksheet} from '../src/practice-core.mjs';
import {createAssessment} from '../src/assessment/core.mjs';
const levels=['medium','hard','very-hard'];
const read=level=>JSON.parse(readFileSync(new URL('../public/question-banks/3_0_'+level+'.json',import.meta.url),'utf8'));
test('independently authored grade 3 math banks: coverage and regression checks',()=>{
 const ids=new Set(),texts=new Set();
 for(const level of levels){
  const {questions}=validateQuestionFile(read(level),3,0,level);
  assert.equal(questions.length,100,level);
  const topics=new Map(),correctPositions=[0,0,0,0];
  for(const q of questions){
   assert.ok(!ids.has(q.id),'Duplicate ID '+q.id);ids.add(q.id);
   assert.ok(!texts.has(q.text),'Duplicate prompt '+q.text);texts.add(q.text);
   topics.set(q.topic,(topics.get(q.topic)||0)+1);
   correctPositions[q.correct]++;
   assert.doesNotMatch(q.text,/chiếc lẻ|hộp bằng nhau|một phần \d+ của một nhóm|cắt một dải/iu);
   assert.ok(q.explanation.length>=20);
  }
  assert.equal(topics.size,10);assert.deepEqual(correctPositions,[25,25,25,25]);
  for(const [topic,n] of topics){assert.equal(n,10);assert.equal(createWorksheet(questions,{topic,count:10}).length,10);}
  assert.equal(createWorksheet(questions,{count:50}).length,50);
  assert.equal(createAssessment(questions).length,20);
 }
 const questions=validateQuestionFile(read('very-hard'),3,0,'very-hard').questions;
 const regressions=[['Một phần năm số viên bi','25 viên'],['Nam có 76 viên bi','17 viên'],['Một tấm bìa hình chữ nhật dài 6 cm','20 cm²']];
 for(const [prefix,answer] of regressions){
  const q=questions.find(q=>q.text.startsWith(prefix));assert.ok(q,prefix);assert.equal(q.options[q.correct],answer);
 }
 assert.equal(questions.filter(q=>q.visual).length,4);
});
