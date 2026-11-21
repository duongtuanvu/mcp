import fs from 'node:fs/promises';
import path from 'node:path';
import { generateGradeBank } from './studytv-generator.snapshot.mjs';
const outDir = path.join(process.cwd(), 'public', 'banks');
await fs.mkdir(outDir, {recursive:true});
let files=0,questions=0;
for(let grade=1;grade<=5;grade++){
  for(const level of ['medium','hard','very-hard']){
    const bank=generateGradeBank(grade,level);
    if(bank.questions.length!==2000)throw Error('Invalid StudyTV bank length');
    for(let subject=0;subject<4;subject++){
      const subset=bank.questions.filter(q=>q.subject===subject);
      if(subset.length!==500)throw Error('Invalid subject count');
      for(const q of subset){
        if(q.options.length!==4||new Set(q.options).size!==4||q.correct<0||q.correct>3||!q.text||!q.explanation)throw Error('Invalid question');
      }
      await fs.writeFile(path.join(outDir,'grade-'+grade+'-'+level+'-subject-'+subject+'.json'),
        JSON.stringify({grade,level,subject,version:bank.version,questions:subset}));
      files++;questions+=subset.length;
    }
  }
}
console.log('Validated StudyTV snapshot:',files,'JSON banks,',questions,'questions');
