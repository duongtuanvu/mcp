import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {generatePriorityPreviewBank,generateTopic,LEVELS} from '../scripts/curriculum-generator.mjs';
import {renderDiagram} from '../scripts/curriculum-diagrams.mjs';
import {bankUrl,BANK_VERSION,validateBank,cleanBankIdMap} from '../src/game/rules.mjs';

const speechCode=ts.transpileModule(fs.readFileSync(new URL('../src/game/speech.ts',import.meta.url),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},
}).outputText;
const {spokenQuestionText,speakQuestion,stopSpeaking}=await import('data:text/javascript;base64,'+Buffer.from(speechCode).toString('base64'));

test('reported grade 3 questions preserve the answer and explain the actual situation',()=>{
  const bank=generatePriorityPreviewBank(3,'very-hard',0);
  validateBank(bank,3,'very-hard',0);
  const card=bank.questions.find(q=>q.id===375583507702);
  assert.ok(card);
  assert.match(card.text,/118 tấm thẻ/);
  assert.match(card.text,/cho bạn một số tấm thẻ/);
  assert.match(card.text,/còn lại 63 tấm thẻ/);
  assert.match(card.text,/bao nhiêu tấm thẻ\?/);
  assert.equal(card.options[card.correct],'55');
  assert.match(card.explanation,/118 - 63/);
  const water=bank.questions.find(q=>q.id===183205385222);
  assert.ok(water);
  assert.match(water.text,/Bình A chứa 6413 ml nước/);
  assert.match(water.text,/Bình B chứa 6 lít nước/);
  assert.equal(water.options[water.correct],'413');
  assert.match(water.explanation,/6 × 1000 = 6000 ml/);
  assert.match(water.explanation,/6413 - 6000 = 413 ml/);
  const segment=bank.questions.find(q=>q.id===299711947909);
  assert.ok(segment);
  assert.equal(segment.options[segment.correct],'37');
  assert.match(segment.text,/M nằm giữa/);
  assert.match(segment.explanation,/81 - 44 = 37 cm/);
  assert.doesNotMatch(segment.explanation,/trung điểm|bằng nhau/);
  assert.ok(segment.visual);
});

test('segment diagrams show only given measurements and preserve point order across levels and seeds',()=>{
  for(const seed of ['gdpt2018-kntt-2026','language-geometry-review'])for(const subject of [0,2])for(const level of LEVELS){
    const topicId=subject===0?'math-g3-midpoint3':'math-en-g3-midpoint3';
    for(const q of generateTopic({subject,grade:3,topicId,level,seed})){
      const svg=renderDiagram(q.visual);
      assert.match(svg,/<svg/);
      assert.equal(q.visual.usage,'practice');
      const labels=q.visual.primitives.filter(p=>p.type==='text');
      const points=labels.filter(p=>/^[A-Z]$/.test(p.value));
      assert.ok(points.every((p,i)=>i===0||p.x>points[i-1].x));
      for(const measurement of labels.filter(p=>/\d+ cm$/.test(p.value)))assert.ok(q.text.includes(measurement.value),q.text);
      if(q.audit.task==='midpoint3-2-1'){
        assert.deepEqual(points.map(p=>p.value),['A','M','B']);
        assert.ok(points[1].x>(points[0].x+points[2].x)/2,'M must not be drawn as the midpoint in the unequal-segment task');
        assert.doesNotMatch(q.explanation,/trung điểm|midpoint|equal lengths/);
      }else if(q.audit.task==='midpoint3-2-0'){
        assert.deepEqual(points.map(p=>p.value),['A','M','N','B']);
        assert.match(q.explanation,/NB = MB - MN|NB = \d+ - \d+/);
      }
    }
  }
});

test('optional segment illustrations render in worksheets but stay out of the game question component',async()=>{
  const source=fs.readFileSync(new URL('../src/components/QuestionVisual.tsx',import.meta.url),'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
    .replace('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')))
    .replace("'../game/question-visual.mjs'",JSON.stringify(new URL('../src/game/question-visual.mjs',import.meta.url).href));
  const {QuestionVisual}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const q=generateTopic({subject:0,grade:3,topicId:'math-g3-midpoint3',level:'very-hard'})[0];
  assert.match(renderDiagram(q.visual),/<svg/);
  assert.equal(renderToStaticMarkup(createElement(QuestionVisual,{visual:q.visual,compact:true})), '');
  const required={...q.visual};delete required.usage;
  assert.match(renderToStaticMarkup(createElement(QuestionVisual,{visual:required,compact:true})),/<img/);
});

test('old compressed story and measurement phrases do not return in Vietnamese math banks',()=>{
  for(let grade=1;grade<=5;grade++)for(const level of LEVELS){
    const bank=generatePriorityPreviewBank(grade,level,0);
    for(const q of bank.questions){
      assert.doesNotMatch(q.text,/lúc đầu và.*lúc sau|Số mới là \d|thẳng hàng theo thứ tự đó|Một số đo có số đo/,q.text);
      if(q.audit.task==='unknown-change-story'){
        assert.match(q.text,/Ban đầu, An có/);
        assert.match(q.text,/Sau khi/);
        assert.match(q.text,/Hỏi An đã/);
      }
      if(q.audit.task==='compare-gap'){
        assert.match(q.text,/ A /);
        assert.match(q.text,/ B /);
        assert.match(q.explanation,/Hai số đo đã cùng đơn vị/);
      }
    }
  }
});

test('speech expands units, geometric labels and operators without corrupting prose or clock times',()=>{
  const cases=[
    ['6 413 mL và 6 l','6413 mi-li-lít và 6 lít'],
    ['AB = 81 cm','a bê bằng 81 xăng-ti-mét'],
    ['3,5 m²','3 phẩy 5 mét vuông'],
    ['2 dm³','2 đề-xi-mét khối'],
    ['? + 5 = 8','số cần tìm cộng 5 bằng 8'],
    ['12 : 4 = ?','12 chia 4 bằng số cần tìm'],
    ['1/4 + 2/4 = ?','1 phần 4 cộng 2 phần 4 bằng số cần tìm'],
    ['8:30','8 giờ 30 phút'],
    ['(2 + 3) × 4 = ?','mở ngoặc 2 cộng 3 đóng ngoặc nhân 4 bằng số cần tìm'],
    ['Hỏi An có bao nhiêu tấm thẻ?','Hỏi An có bao nhiêu tấm thẻ?'],
    ['25%','25 phần trăm'],
  ];
  for(const [input,expected] of cases)assert.equal(spokenQuestionText(input),expected,input);
  assert.equal(spokenQuestionText('6 mL and 2 cm²','en-US'),'6 millilitres and 2 square centimetres');
  assert.equal(spokenQuestionText('How many books?','en-US'),'How many books?');
});

test('the actual TTS queue uses expanded notation for the question and shuffled answer text',()=>{
  const oldWindow=globalThis.window,oldUtterance=globalThis.SpeechSynthesisUtterance,heard=[],results=[];
  try{
    globalThis.window={speechSynthesis:{getVoices:()=>[{lang:'vi-VN'}],speak:u=>heard.push(u),cancel:()=>{}}};
    globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    speakQuestion('AB = 81 cm',['37 cm','44 cm'],'vi-VN',result=>results.push(result));
    heard[0].onend();heard[1].onend();heard[2].onend();
    assert.deepEqual(heard.map(u=>u.text),['a bê bằng 81 xăng-ti-mét','A. 37 xăng-ti-mét','B. 44 xăng-ti-mét']);
    assert.deepEqual(results,['ended']);
  }finally{stopSpeaking();globalThis.window=oldWindow;globalThis.SpeechSynthesisUtterance=oldUtterance;}
});

test('new content has a new bank URL and old review IDs cannot select a different revised question',()=>{
  assert.equal(BANK_VERSION,9);
  assert.ok(bankUrl(3,'very-hard',0).endsWith('?v=9'));
  assert.deepEqual(cleanBankIdMap({'3-hard-0-v6':[0],'3-hard-0-v7':[1],'3-hard-0-v8':[2],'3-hard-0-v9':[4],'3-hard-3':[3]},30),{'3-hard-0-v9':[4],'3-hard-3':[3]});
});
