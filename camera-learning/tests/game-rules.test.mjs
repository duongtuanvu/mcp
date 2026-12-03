import {generatePriorityPreviewBank} from '../scripts/curriculum-generator.mjs';
import {questionIdentity,bankKey,cleanBankIdMap} from '../src/game/rules.mjs';
import {availableTopics,sanitizeFocusTopics,groupQuestionResults,loadFocusedBattle} from '../src/game/focus.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBank,chooseQuestions,calculateRewards,shuffleOptions,answerCoins,isFastAnswer,danceSessionCoins,correctAnswerFeedback} from '../src/game/rules.mjs';
import {hintFor,wrongFeedback} from '../src/learning/hints.mjs';

/** Small deterministic PRNG so the tests are reproducible. */
function seeded(seed=1){
 return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
}
const makeBank=()=>Array.from({length:500},(_,id)=>({id,subject:0,text:'Question '+id,options:['1','2','3','4'],correct:0,explanation:'Math'}));

test('Question loader rejects wrong grade, difficulty and answers',()=>{
 const bank=generatePriorityPreviewBank(3,'medium',0),questions=bank.questions;
 assert.equal(validateBank(bank,3,'medium',0).length,questions.length);
 assert.throws(()=>validateBank({...bank,version:3},3,'medium',0));
 assert.throws(()=>validateBank(bank,2,'medium',0));
 assert.throws(()=>validateBank(bank,3,'hard',0));
 assert.throws(()=>validateBank(bank,3,'medium',1));
 assert.throws(()=>validateBank({...bank,questions:[]},3,'medium',0));
 assert.throws(()=>validateBank({...bank,questions:questions.map((q,i)=>i===0?{...q,options:['1','1','3','4']}:q)},3,'medium',0));
});
test('Question selection unique and rewards bounded',()=>{
 const input=Array.from({length:500},(_,id)=>({id}));
 const chosen=chooseQuestions(input,5,()=>0);
 assert.equal(chosen.length,5);
 assert.equal(new Set(chosen.map(x=>x.id)).size,5);
 assert.equal(input.length,500);
 assert.deepEqual(calculateRewards(5,0,0),{coins:100,stars:3});
 assert.deepEqual(calculateRewards(3,2,2),{coins:80,stars:2});
 assert.deepEqual(calculateRewards(0,5,5),{coins:50,stars:1});
 assert.deepEqual(calculateRewards(3,0,4),{coins:60,stars:1});
 assert.deepEqual(calculateRewards(0,0,15),{coins:0,stars:1});
});
test('Speed and combo bonuses shown in the HUD are part of the payout',()=>{
 // 5 first-try answers (100) + 5 fast answers (25) + 4 combo steps (20) = 145, as the HUD adds up.
 assert.deepEqual(calculateRewards(5,0,0,45),{coins:145,stars:3});
 assert.deepEqual(calculateRewards(5,0,0,-10),{coins:100,stars:3});
 // HUD increments: first (20+5), second (10), third/fourth (0), first (20).
 assert.equal(calculateRewards(2,1,6,5).coins,[0,1,2,3,0].reduce((n,m)=>n+answerCoins(m),5));
});
test('Correct answers reward only the first two attempts in every quiz',()=>{
 assert.deepEqual([0,1,2,3].map(m=>answerCoins(m)),[20,10,0,0]);
 assert.deepEqual([0,1,2,3].map(m=>answerCoins(m,25)),[25,10,0,0]);
 assert.ok(correctAnswerFeedback(1).includes('Lần sau'));
 assert.equal(correctAnswerFeedback(2),correctAnswerFeedback(3));
 assert.deepEqual([0,1,2,3].map(m=>danceSessionCoins(0,answerCoins(m))),[40,30,20,20]);
 assert.deepEqual([0,1,2,3].map(m=>danceSessionCoins(3,answerCoins(m))),[56,46,36,36]);
});
test('Speed bonus: grades 3–5, first try only, inclusive 12-second boundary',()=>{
 for(const grade of [1,2]) assert.equal(isFastAnswer(grade,0,0),false);
 for(const grade of [3,4,5]){
   assert.equal(isFastAnswer(grade,0,0),true);
   assert.equal(isFastAnswer(grade,0,12000),true);
   assert.equal(isFastAnswer(grade,0,12001),false);
   assert.equal(isFastAnswer(grade,1,0),false);
   assert.equal(isFastAnswer(grade,2,0),false);
   assert.equal(isFastAnswer(grade,0,Infinity),false);
 }
});
test('Missed questions come back for review, recently asked ones are avoided',()=>{
 const bank=makeBank();
 const recent=Array.from({length:60},(_,i)=>i+100);
 for(let seed=1;seed<=30;seed++){
   const chosen=chooseQuestions(bank,5,seeded(seed),{reviewIds:[7,42,99],avoidIds:recent});
   const ids=chosen.map(q=>q.id);
   assert.equal(new Set(ids).size,5);
   assert.ok(ids.includes(7)&&ids.includes(42),'the two oldest review items must be asked again');
   assert.ok(ids.every(id=>!recent.includes(id)),'recently asked questions must be skipped');
 }
});
test('Review questions are not always asked first',()=>{
 const bank=makeBank();
 const firstIsReview=new Set();
 for(let seed=1;seed<=40;seed++){
   const chosen=chooseQuestions(bank,5,seeded(seed),{reviewIds:[7,42]});
   firstIsReview.add([7,42].includes(chosen[0].id));
 }
 assert.equal(firstIsReview.size,2);
});
test('Two questions with the same sentence never share a session',()=>{
 const bank=makeBank().map((q,i)=>({...q,text:'Same sentence '+(i%3)}));
 const chosen=chooseQuestions(bank,5,seeded(3));
 assert.equal(chosen.length,3);
 assert.equal(new Set(chosen.map(q=>q.text)).size,3);
});
test('When almost everything was asked recently the session is still filled',()=>{
 const bank=makeBank();
 const chosen=chooseQuestions(bank,5,seeded(9),{avoidIds:bank.slice(0,498).map(q=>q.id)});
 assert.equal(chosen.length,5);
});
test('Options are reshuffled per play and still point at the same correct text',()=>{
 const question={id:1,subject:0,text:'2 + 2 = ?',options:['4','5','6','7'],correct:0,explanation:'2 + 2 = 4.'};
 const seen=new Set();
 for(let seed=1;seed<=60;seed++){
   const shuffled=shuffleOptions(question,seeded(seed));
   assert.equal(shuffled.options[shuffled.correct],'4');
   assert.deepEqual([...shuffled.options].sort(),['4','5','6','7']);
   seen.add(shuffled.correct);
 }
 assert.equal(seen.size,4,'the correct answer must be able to land on every letter');
 assert.deepEqual(question.options,['4','5','6','7'],'the bank entry itself is not mutated');
});
test('First miss gives a strategy hint, the worked answer only after the second miss',()=>{
 const question={subject:0,category:'word-problem',text:'An có 3 quả táo, thêm 4 quả. Hỏi có mấy quả?',options:['7','6','8','5'],correct:0,explanation:'3 + 4 = 7.'};
 const first=wrongFeedback(question,1);
 assert.ok(!first.includes('3 + 4 = 7'),'the first hint must not reveal the solution');
 assert.ok(first.includes(hintFor(question)));
 assert.ok(!hintFor(question).includes('7'));
 assert.ok(wrongFeedback(question,2).includes('3 + 4 = 7.'));
 // Unknown categories still get a usable hint instead of "undefined".
 assert.ok(hintFor({subject:1,category:'no-such-category'}).length>10);
 assert.ok(hintFor({topic:'road_safety'}).includes('An toàn'));
});

test('Focused battles average 70 percent, avoid recent prompts and review the source difficulty',()=>{
 const bank=Array.from({length:60},(_,id)=>({id,subject:0,text:'Q'+id,topic:id<30?'a':id<45?'b':'c',sourceBankKey:'3-hard-0-v6'}));
 const old={...bank[2],text:'Old easy question',sourceBankKey:'3-medium-0-v6',topic:'b'};
 let total=0;
 for(let i=1;i<=200;i++){
  const result=chooseQuestions(bank,5,seeded(i*7919),{topics:['a'],reviewQuestions:[old],avoidIds:[0,1,2],weakTopicStats:{b:{correct:1,total:8},c:{correct:6,total:8}}});
  const n=result.filter(q=>q.topic==='a').length;assert.ok(n===3||n===4);total+=n;assert.equal(result.length,5);assert.ok(result.includes(old));
  assert.equal(new Set(result.map(questionIdentity)).size,5);assert.ok(result.every(q=>q===old||![0,1,2].includes(q.id)));
  if(n===3)assert.ok(result.filter(q=>q.topic==='b').length>=2);
 }
 assert.ok(total>=650&&total<=750,'focused share '+total/1000);
});
test('Three selected topics rotate; shortfall and duplicate prompts are handled',()=>{
 const bank=Array.from({length:30},(_,id)=>({id,text:'Q'+id,topic:['a','b','c','d'][id%4]}));
 const result=chooseQuestions(bank,5,()=>.2,{topics:['a','b','c']});
 assert.ok(['a','b','c'].every(t=>result.some(q=>q.topic===t)));
 assert.equal(chooseQuestions(bank,5,seeded(8),{topics:['missing']}).length,5);
 assert.equal(chooseQuestions(bank.slice(0,6).map(q=>({...q,text:'same'})),5,seeded(3),{topics:['a']}).length,1);
});
test('Persisted topics are grade and subject scoped; stale v3 IDs are removed',()=>{
 const ids=availableTopics(3,0).slice(0,4).map(t=>t.id);
 assert.deepEqual(sanitizeFocusTopics({'3-0':ids,'4-0':[ids[0]],'3-1':[ids[0]],invalid:ids}),{'3-0':ids.slice(0,3)});
 assert.deepEqual(cleanBankIdMap({'3-medium-0':[1],'3-medium-3':[1],'3-hard-0-v6':[2,2,-1]},30),{'3-medium-3':[1],'3-hard-0-v6':[2]});
});
test('Cross-level review loads original bank and masters the correct source ID',async()=>{
 const grade=3,subject=0,level='hard',oldLevel='medium';
 const hard=generatePriorityPreviewBank(grade,level,subject),medium=generatePriorityPreviewBank(grade,oldLevel,subject);
 const old=medium.questions[0],oldKey=bankKey(grade,oldLevel,subject),calls=[];
 const t=hard.questions.find(q=>q.topic!==old.topic).topic;
 const fetcher=async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('-medium-')?medium:hard};};
 const result=await loadFocusedBattle({grade,level,subject,data:{focusTopics:{'3-0':[t]},reviewQueue:{[oldKey]:[old.id]}},fetcher,rand:seeded(931)});
 assert.equal(calls.length,2);const picked=result.questions.find(q=>q.sourceBankKey===oldKey&&q.id===old.id);assert.ok(picked);
 assert.deepEqual(groupQuestionResults(result.questions,new Set(),result.reviewKeys).find(r=>r.key===oldKey).mastered,[old.id]);
 const missed=groupQuestionResults(result.questions,new Set([questionIdentity(picked)]),result.reviewKeys).find(r=>r.key===oldKey);
 assert.deepEqual(missed.missed,[old.id]);assert.deepEqual(missed.mastered,[]);
});

test('Camera selection excludes paper questions including queued review and fallback',()=>{
  const mental=Array.from({length:5},(_,id)=>({id,subject:0,topic:'a',text:'Mental '+id,effort:'mental'}));
  const paper={id:100,subject:0,topic:'a',text:'Paper',effort:'paper'};
  const pool=[paper,...mental];
  assert.equal(chooseQuestions(pool,6,()=>0).length,6);
  const selected=chooseQuestions(pool,5,()=>0,{mentalOnly:true,topics:['a'],reviewQuestions:[paper],reviewIds:[100]});
  assert.equal(selected.length,5);
  assert.ok(selected.every(q=>q.effort==='mental'));
  assert.deepEqual(chooseQuestions([paper],1,()=>0,{mentalOnly:true}),[]);
});
