// Rebuild preview artifacts without touching production banks.
import {writeFileSync} from 'node:fs';
import {coverageReport,generateTopic,LEVELS} from './curriculum-generator.mjs';
const groups=new Map(),samples=[],summary=[];
const norm=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ');
for(const row of coverageReport().filter(r=>r.status==='implemented'))for(const level of LEVELS){
 const questions=generateTopic({...row,topicId:row.topic,level});
 const key=`${row.subject}/${row.grade}/${level}`;
 const g=groups.get(key)??{subject:row.subject,grade:row.grade,level,questions:0,keys:new Set(),duplicates:0};
 for(const q of questions){const k=norm(q.text);g.questions++;if(g.keys.has(k))g.duplicates++;g.keys.add(k);}
 groups.set(key,g);samples.push({...row,level,questions:questions.slice(0,3)});
}
for(const g of groups.values())summary.push({subject:g.subject,grade:g.grade,level:g.level,questions:g.questions,unique:g.keys.size,duplicates:g.duplicates});
const columns=['subject','grade','level','questions','unique','duplicates'];
writeFileSync('docs/preview-bank-summary.csv',[columns.join(','),...summary.map(row=>columns.map(k=>row[k]).join(','))].join('\n')+'\n');
writeFileSync('docs/preview-samples.json',JSON.stringify(samples,null,2)+'\n');
console.log(JSON.stringify(summary.reduce((out,row)=>(out.questions+=row.questions,out.unique+=row.unique,out.duplicates+=row.duplicates,out),{questions:0,unique:0,duplicates:0})));
