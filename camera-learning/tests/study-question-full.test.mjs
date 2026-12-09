import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {validateQuestionFile} from '../src/game/question-bank-source.mjs';
import {GRADES,SUBJECTS,LEVELS} from '../src/game/rules.mjs';
import {createWorksheet,distinctQuestions} from '../src/practice-core.mjs';
import {createAssessment} from '../src/assessment/core.mjs';
const dir=new URL('../public/question-banks/',import.meta.url);
test('all 60 study banks are present, valid, and usable',()=>{
 assert.equal(readdirSync(dir).filter(x=>x.endsWith('.json')).length,60);
 let count=0;
 for(const grade of GRADES)for(const {id:subject} of SUBJECTS)for(const {id:level} of LEVELS){
  const key=grade+'_'+subject+'_'+level;
  const raw=JSON.parse(readFileSync(new URL(key+'.json',dir),'utf8'));
  const {questions}=validateQuestionFile(raw,grade,subject,level);
  assert.equal(distinctQuestions(questions).length,questions.length,key);
  assert.equal(createWorksheet(questions,{count:20}).length,20,key);
  assert.equal(createAssessment(questions).length,20,key);
  if(subject===1&&grade<=2)assert.ok(questions.every(q=>q.speech?.segments?.length),key);
  count+=questions.length;
 }
 assert.equal(count,53964); // 57,924 - 4,160 legacy questions + 200 independently authored questions.
});
