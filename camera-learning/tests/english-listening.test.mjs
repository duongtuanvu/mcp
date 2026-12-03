import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {generatePriorityPreviewBank,LEVELS} from '../scripts/curriculum-generator.mjs';
import {shuffleOptions,questionContentKey,validateBank} from '../src/game/rules.mjs';
import {containsVietnamese,accessibleQuestionText} from '../src/game/question-content.mjs';
test('English listening metadata survives shuffle and includes a usable written prompt',()=>{
 for(const grade of [1,2,3,4,5])for(const level of LEVELS){
  const bank=generatePriorityPreviewBank(grade,level,1);validateBank(bank,grade,level,1);
  for(const q of bank.questions){
   if(grade<=2){assert.ok(q.speech);assert.doesNotMatch(q.text,/_/);assert.notEqual(accessibleQuestionText(q),q.text);
    assert.ok(q.options.every(o=>!(/^[a-z]\s*\/\s*[a-z]$/i.test(o))));
    if(!q.speech.readOptions){assert.equal(new Set(q.options).size,4);assert.ok(q.options.every(o=>q.speech.optionLabels[o]));}
    const shuffled=shuffleOptions(q,()=>0.1);assert.equal(shuffled.options[shuffled.correct],q.options[q.correct]);assert.equal(questionContentKey(shuffled),questionContentKey(q));
   }
   if([q.text,...q.options].some(containsVietnamese)){
    assert.ok(q.speech,q.text);
    for(const s of q.speech.segments)if(containsVietnamese(s.text))assert.equal(s.lang,'vi-VN');
    for(const parts of Object.values(q.speech.optionSegments??{}))for(const s of parts)if(containsVietnamese(s.text))assert.equal(s.lang,'vi-VN');
   }
  }
 }
});
test('TTS switches language, skips image options, and settles on end or cancel',async()=>{
 const code=ts.transpileModule(fs.readFileSync(new URL('../src/game/speech.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const heard=[],results=[];
 const oldWindow=globalThis.window,oldUtterance=globalThis.SpeechSynthesisUtterance;
 try{
  globalThis.window={speechSynthesis:{getVoices:()=>[{lang:'vi-VN'},{lang:'en-US'}],speak:u=>heard.push(u),cancel:()=>{}}};
  globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  const {speakQuestion,stopSpeaking}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const spec={segments:[{lang:'vi-VN',text:'Nghe và chọn hình đúng.'},{lang:'en-US',text:'frog'}],readOptions:false};
  speakQuestion('hidden',['🐸','🐕','🐈','🐟'],'en-US',r=>results.push(r),spec);
  assert.deepEqual(heard.map(u=>[u.lang,u.text]),[['vi-VN','Nghe và chọn hình đúng.']]);
  heard[0].onend();assert.deepEqual(heard.map(u=>[u.lang,u.text]),[['vi-VN','Nghe và chọn hình đúng.'],['en-US','frog']]);
  heard[1].onend();assert.deepEqual(results,['ended']);
  speakQuestion('test',['cat','dog','fish','bird'],'en-US',r=>results.push(r),{segments:[{lang:'vi-VN',text:'Nghe từ.'}],readOptions:true});
  heard[2].onend();assert.equal(heard[3].text,'A. cat');assert.equal(heard[3].lang,'en-US');
  stopSpeaking();heard[3].onend();assert.deepEqual(results,['ended','interrupted']);assert.equal(heard.length,4);
  speakQuestion('old',['one'],'en-US',r=>results.push(r));heard[4].onend();heard[5].onend();assert.equal(results.at(-1),'ended');
 }finally{globalThis.window=oldWindow;globalThis.SpeechSynthesisUtterance=oldUtterance;}
});
