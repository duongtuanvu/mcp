import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGradeBank } from '../scripts/studytv-generator.snapshot.mjs';
import { distinctQuestions,listTopics,createWorksheet,gradeWorksheet } from '../src/practice-core.mjs';
import { buildImagePdf,wrapWorksheetText } from '../src/practice-pdf.mjs';
test('Reuse all existing banks with valid answer mapping and no duplicate text',()=>{
 for(let g=1;g<=5;g++)for(const level of ['medium','hard','very-hard']){
  const bank=generateGradeBank(g,level);
  for(let subject=0;subject<4;subject++){
   const items=bank.questions.filter(q=>q.subject===subject),selected=createWorksheet(items,{count:20});
   assert.equal(selected.length,20);assert.equal(new Set(selected.map(q=>q.text)).size,20);
   for(const q of selected){const original=items.find(x=>x.id===q.id);assert.equal(q.options[q.correct],original.options[original.correct]);}
   for(const topic of listTopics(items)){const pool=distinctQuestions(items,topic.key);assert.equal(pool.length,topic.count);if(pool.length>=5)assert.ok(createWorksheet(items,{count:5,topic:topic.key}).every(q=>q.category===topic.key));}
  }
 }
});
test('Validate count and grade unanswered without coercing null to zero',()=>{
 const bank=[{id:0,text:'same',options:['1','2','3','4'],correct:1},{id:1,text:' same ',options:['1','2','3','4'],correct:1}];
 assert.equal(distinctQuestions(bank).length,1);assert.throws(()=>createWorksheet(bank,{count:5}));assert.throws(()=>createWorksheet(bank,{count:3}));
 assert.deepEqual(gradeWorksheet(bank,[1,null]),{correct:1,answered:1,total:2,percent:50,items:[{selected:1,correct:1,ok:true},{selected:null,correct:1,ok:false}]});
});
test('A4 PDF encoder creates correct object offsets and page tree',async()=>{
 const jpeg=new Uint8Array([255,216,255,217]); // framing fixture only; not a renderable JPEG
 const blob=buildImagePdf([{data:jpeg,width:1240,height:1754},{data:jpeg,width:1240,height:1754}]);
 const data=new Uint8Array(await blob.arrayBuffer()),text=new TextDecoder('latin1').decode(data);
 assert.equal(blob.type,'application/pdf');assert.match(text,/^%PDF-1\.4/);assert.match(text,/\/Count 2/);
 const xref=Number(/startxref\n(\d+)/.exec(text)[1]);assert.equal(text.slice(xref,xref+4),'xref');
 const entries=text.slice(xref).split('\n').slice(3,11);
 assert.equal(entries.length,8);entries.forEach((entry,i)=>{const offset=Number(entry.slice(0,10));assert.ok(text.slice(offset).startsWith((i+1)+' 0 obj'));});
 assert.throws(()=>buildImagePdf([]));
});

test('PDF keeps data groups on separate lines and still wraps long symbols',()=>{
 const text='Số sách của bốn nhóm:\nA: 12\nB: 8\nC: 6\nD: 10';
 assert.deepEqual(wrapWorksheetText(text,100,s=>s.length),text.split('\n'));
 assert.deepEqual(wrapWorksheetText('A: ■■■■■■■■■',6,s=>s.length),['A:','■■■■■■','■■■']);
 assert.deepEqual(wrapWorksheetText('Hai   nhóm có tổng số sách',12,s=>s.length),['Hai nhóm có','tổng số sách']);
});
