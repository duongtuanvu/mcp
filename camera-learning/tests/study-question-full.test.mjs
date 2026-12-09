import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {validateQuestionFile} from '../src/game/question-bank-source.mjs';
import {GRADES,SUBJECTS,LEVELS} from '../src/game/rules.mjs';
import {createWorksheet,distinctQuestions,listTopics} from '../src/practice-core.mjs';
import {createAssessment} from '../src/assessment/core.mjs';
const dir=new URL('../public/question-banks/',import.meta.url);
test('all 60 study banks are present, valid, and usable',()=>{
 assert.equal(readdirSync(dir).filter(x=>x.endsWith('.json')).length,60);
 let count=0;
 const ids=new Set();
 const answerFixtures=Object.assign({},...['authored-all-math-answers','authored-all-english-answers','authored-vi-early-answers','authored-vi-upper-answers'].map(name=>JSON.parse(readFileSync(new URL('../docs/'+name+'.json',import.meta.url),'utf8'))));
 for(const grade of GRADES)for(const {id:subject} of SUBJECTS)for(const {id:level} of LEVELS){
  const key=grade+'_'+subject+'_'+level;
  const raw=JSON.parse(readFileSync(new URL(key+'.json',dir),'utf8'));
  const {questions}=validateQuestionFile(raw,grade,subject,level);
  assert.equal(distinctQuestions(questions).length,questions.length,key);
  const approved=grade===3&&subject===0;
  assert.equal(questions.length,approved?100:50,'MM_STUDY_BANK_COUNT '+key);
  const answers=new Map(questions.map(q=>[q.id,q.options[q.correct]]));
  if(!approved)assert.deepEqual(questions.map(q=>q.options[q.correct]),answerFixtures[key],'MM_STUDY_ANSWER_FIXTURE '+key);
  for(const q of questions){assert.ok(!ids.has(q.id),'MM_STUDY_DUPLICATE_ID '+q.id);ids.add(q.id);}
  const topics=listTopics(questions);
  assert.equal(topics.length,approved?10:5,'MM_STUDY_TOPIC_COUNT '+key);
  for(const topic of topics){
   assert.equal(topic.count,10,'MM_STUDY_TOPIC_SIZE '+key+' '+topic.key);
   assert.equal(createWorksheet(questions,{topic:topic.key,count:10}).length,10);
   if(subject===3)assert.doesNotMatch(topic.label,/^vi g\d /,'MM_STUDY_TOPIC_LABEL '+topic.key);
  }
  const verify=(set,n)=>{assert.equal(set.length,n,key);assert.equal(new Set(set.map(q=>q.id)).size,n,key);for(const q of set)assert.equal(q.options[q.correct],answers.get(q.id),'MM_STUDY_SHUFFLE '+q.id);};
  for(const n of [5,10,15,20,30,40,50])verify(createWorksheet(questions,{count:n}),n);
  verify(createAssessment(questions),20);
  if(subject===1&&grade<=2)assert.ok(questions.every(q=>q.speech?.segments?.length),key);
  count+=questions.length;
 }
 assert.equal(count,3150); // 57 banks of 50 questions plus the 3 approved grade-3 math banks of 100.
});
