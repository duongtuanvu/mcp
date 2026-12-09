import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { loadStudyQuestions, questionFileKey, validateQuestionFile } from '../src/game/question-bank-source.mjs';
import { createAssessment, summarizeAssessment } from '../src/assessment/core.mjs';
import { createWorksheet, distinctQuestions } from '../src/practice-core.mjs';

const sample=readFileSync(new URL('../docs/3_0_medium.example.json',import.meta.url),'utf8');
const fixture=()=>JSON.parse(sample);
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const hash='a'.repeat(64), manifest={schemaVersion:1,files:[{key:'3_0_medium',hash,question_count:20}]};
const request=(body)=>{const paths=[];return {paths,fetcher:async (path,options)=>{paths.push([path,options]);return body(path);}};};
test('ON uses only the uploaded grade_subject_level bank across library, practice, and assessment',async()=>{
 const {paths,fetcher}=request(path=>path.startsWith('/api/')?json({enabled:true}):path.endsWith('manifest.json')?json(manifest):json(fixture()));
 const {source,questions}=await loadStudyQuestions(3,'medium',0,{fetcher,staticOnly:false});
 assert.equal(source,'json');
 assert.equal(paths.length,3);
 assert.equal(paths[0][0],'/api/study/question-source');
 assert.equal(paths[1][1].cache,'no-cache');
 assert.equal(paths[2][0],'/question-bank-assets/banks/3_0_medium.'+hash+'.json');
 assert.equal(distinctQuestions(questions).length,20);
 assert.equal(createWorksheet(questions,{count:10}).length,10);
 const assessment=createAssessment(questions,()=>.5);
 assert.equal(assessment.length,20);
 assert.equal(new Set(assessment.map(q=>q.topic)).size,5);
 const record=summarizeAssessment(assessment,assessment.map(q=>q.correct),{id:'from-json',createdAt:Date.now(),grade:3,subject:0,level:'medium',questionSource:source});
 assert.equal(record.correct,20);
 assert.equal(record.questionSource,'json');
});
test('OFF uses the original bank URL and validations',async()=>{
 const bank={grade:3,subject:3,level:'medium',version:3,questions:Array.from({length:500},(_,i)=>({
  subject:3,text:String(i),options:['Một','Hai','Ba','Bốn'],correct:0
 }))};
 const {paths,fetcher}=request(path=>path.startsWith('/api/')?json({enabled:false}):json(bank));
 const out=await loadStudyQuestions(3,'medium',3,{fetcher,staticOnly:false});
 assert.equal(out.source,'generated');
 assert.equal(out.questions.length,500);
 assert.equal(paths[1][0],'/banks/grade-3-medium-subject-3.json?v=3');
 await assert.rejects(()=>loadStudyQuestions(3,'medium',3,{staticOnly:false,fetcher:async path=>path.startsWith('/api/')?json({enabled:false}):json({...bank,version:1})}),/METADATA_MISMATCH/);
});
test('ON falls back only for absent manifest entry, not for corrupt listed assets',async()=>{
 const bank={grade:3,subject:3,level:'medium',version:3,questions:Array.from({length:500},(_,i)=>({subject:3,text:String(i),options:['Một','Hai','Ba','Bốn'],correct:0}))};
 const {fetcher,paths}=request(path=>path.startsWith('/api/')?json({enabled:true}):path.endsWith('manifest.json')?json(manifest):json(bank));
 assert.equal((await loadStudyQuestions(3,'medium',3,{fetcher,staticOnly:false})).source,'generated');
 assert.equal(paths.length,3);
 const wrong=request(path=>path.startsWith('/api/')?json({enabled:true}):path.endsWith('manifest.json')?json(manifest):json({...fixture(),grade:1}));
 await assert.rejects(()=>loadStudyQuestions(3,'medium',0,{...wrong,staticOnly:false}),/không đúng schemaVersion/);
 const missing=request(path=>path.startsWith('/api/')?json({enabled:true}):path.endsWith('manifest.json')?json(manifest):json({},404));
 await assert.rejects(()=>loadStudyQuestions(3,'medium',0,{...missing,staticOnly:false}),/MM_STUDY_BANK_LOAD/);
});
test('reject invalid keys, duplicate IDs, answers, wrong subjects and insufficient topic coverage',()=>{
 assert.throws(()=>questionFileKey(6,0,'medium'),/không hợp lệ/);
 for(const mutate of [
  f=>{f.questions[1].id=f.questions[0].id;},
  f=>{f.questions[1].options=['a','A','b','c'];},
  f=>{f.questions[1].correct=4;},
  f=>{f.questions[1].subject=1;},
  f=>{f.questions[1].text=f.questions[0].text+' ';},
  f=>{f.questions[0].topic='constructor';},
  f=>{f.questions[19].topic='phep-cong';},
 ]) {
  const f=fixture();mutate(f);
  assert.throws(()=>validateQuestionFile(f,3,0,'medium'));
 }
});
