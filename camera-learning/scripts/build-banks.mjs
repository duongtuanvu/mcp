import fs from 'node:fs/promises';
import path from 'node:path';
import {generateGradeBank as legacyBank} from './studytv-generator.snapshot.mjs';
import {curriculum,generatePriorityPreviewBank,LEVELS,QUESTIONS_PER_TOPIC} from './curriculum-generator.mjs';
import {validateBank} from '../src/game/rules.mjs';
import {CURRICULUM_VERSION,TOPIC_CATALOG} from '../src/game/curriculum-index.mjs';
if(curriculum.curriculumVersion!==CURRICULUM_VERSION)throw Error('BANK_CURRICULUM_INDEX_STALE');
const dir=path.join(process.cwd(),'public','banks'),pending=[];let total=0,expectedTotal=0;
for(let grade=1;grade<=5;grade++)for(const level of LEVELS){
 const old=legacyBank(grade,level);
 for(const subject of [0,1,2,3]){
  const bank=subject===3?{grade,level,subject,version:old.version,questions:old.questions.filter(q=>q.subject===3)}:generatePriorityPreviewBank(grade,level,subject);
  expectedTotal+=subject===3?500:Object.keys(curriculum.subjects[String(subject)].grades[String(grade)].topics).length*QUESTIONS_PER_TOPIC;
  if(subject===3)bank.questions=bank.questions.map(q=>({...q,effort:'mental'}));
  if(subject!==3){
   const actual=Object.values(curriculum.subjects[String(subject)].grades[String(grade)].topics).map(t=>({id:t.id,name:t.name,semester:t.semester}));
   if(JSON.stringify(actual)!==JSON.stringify(TOPIC_CATALOG[grade+'-'+subject]))throw Error('BANK_CURRICULUM_INDEX_STALE');
   bank.questions=bank.questions.map(({audit,...q})=>q);
  }
  validateBank(bank,grade,level,subject);
  pending.push([path.join(dir,'grade-'+grade+'-'+level+'-subject-'+subject+'.json'),JSON.stringify(bank)]);total+=bank.questions.length;
 }
}
if(pending.length!==60||total!==expectedTotal)throw Error('BANK_TOTAL_MISMATCH: '+total);
await fs.mkdir(dir,{recursive:true});
for(const [file,json] of pending){await fs.writeFile(file+'.tmp',json);await fs.rename(file+'.tmp',file);}
console.log('Validated mixed curriculum banks:',pending.length,'JSON banks,',total,'questions');
