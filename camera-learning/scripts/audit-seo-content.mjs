import {readdir,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {validateBank} from '../src/game/rules.mjs';
const folder=fileURLToPath(new URL('../public/banks/',import.meta.url));
const files=(await readdir(folder)).filter(f=>/^grade-[1-5]-(medium|hard|very-hard)-subject-[0-3]\.json$/.test(f)).sort();
if(files.length!==60) throw new Error('SEO_BANK_COUNT: expected 60, got '+files.length+'; run npm run bank:build');
const report={banks:0,questions:0,invalidBanks:[],manualReviewRequired:true,findings:{missingExplanation:0,explicitNeedsReview:0,suspectWording:0},examples:[]};
for(const file of files){
  const data=JSON.parse(await readFile(resolve(folder,file),'utf8'));
  try{validateBank(data,data.grade,data.level,data.subject);}catch(e){report.invalidBanks.push({file,error:e.message});continue;}
  report.banks++;report.questions+=data.questions.length;
  for(const q of data.questions){
    const flags=[];
    if(typeof q.explanation!=='string'||!q.explanation.trim()) flags.push('missingExplanation');
    if(q.needsReview===true) flags.push('explicitNeedsReview');
    if(/có 1 hộp,\s*mỗi hộp|trước tiên,\s*hãy tìm số.+trong 1 hộp/iu.test(q.text??'')) flags.push('suspectWording');
    for(const flag of flags)report.findings[flag]++;
    if(flags.length&&report.examples.length<30)report.examples.push({file,id:q.id,flags});
  }
}
console.log(JSON.stringify(report,null,2));
// This is triage, never a teacher review or authorization to publish.
if(report.invalidBanks.length||report.findings.missingExplanation)process.exitCode=1;
