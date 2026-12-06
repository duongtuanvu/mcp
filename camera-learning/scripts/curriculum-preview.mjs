import { writeFileSync } from 'node:fs';
import { coverageReport, generateTopic, LEVELS, questionContentKey } from './curriculum-generator.mjs';
const rows=[];
for(const row of coverageReport())for(const level of LEVELS){
 const questions=row.status==='implemented'?generateTopic({...row,topicId:row.topic,level}):[];
 const counts=[0,0,0,0];for(const q of questions)counts[q.correct]++;
 rows.push({...row,level,questions:questions.length,unique:new Set(questions.map(questionContentKey)).size,A:counts[0],B:counts[1],C:counts[2],D:counts[3],forms:new Set(questions.map(q=>q.audit.form??q.audit.task)).size});
}
const keys=Object.keys(rows[0]);
const out=[keys.join(','),...rows.map(row=>keys.map(k=>row[k]).join(','))].join('\n')+'\n';
// Preview report only; does not read or write public/banks.
if(process.argv[2])writeFileSync(process.argv[2],out,'utf8');
const summary={};for(const row of rows){const key=`${row.subject}/${row.grade}`;const s=summary[key]??={questions:0,unique:0,implemented:0,missing:0,unmapped:0};s.questions+=row.questions;s.unique+=row.unique;s[row.status]++;}
console.table(summary);
console.log('Totals:',rows.reduce((s,r)=>(s.questions+=r.questions,s.unique+=r.unique,s[r.status]++,s),{questions:0,unique:0,implemented:0,missing:0,unmapped:0}));
