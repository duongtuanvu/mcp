import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBank,chooseQuestions,calculateRewards,shuffleOptions} from '../src/game/rules.mjs';
import {hintFor,wrongFeedback} from '../src/learning/hints.mjs';

/** Small deterministic PRNG so the tests are reproducible. */
function seeded(seed=1){
 return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
}
const makeBank=()=>Array.from({length:500},(_,id)=>({id,subject:0,text:'Question '+id,options:['1','2','3','4'],correct:0,explanation:'Math'}));

test('Question loader rejects wrong grade, difficulty and answers',()=>{
 const questions=makeBank();
 const bank={grade:3,level:'medium',subject:0,questions};
 assert.equal(validateBank(bank,3,'medium',0).length,500);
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
 assert.deepEqual(calculateRewards(5,5,0),{coins:100,stars:3});
 assert.deepEqual(calculateRewards(3,5,2),{coins:80,stars:2});
 assert.deepEqual(calculateRewards(0,5,5),{coins:50,stars:1});
});
test('Speed and combo bonuses shown in the HUD are part of the payout',()=>{
 // 5 first-try answers (100) + 5 fast answers (25) + 4 combo steps (20) = 145, as the HUD adds up.
 assert.deepEqual(calculateRewards(5,5,0,45),{coins:145,stars:3});
 assert.deepEqual(calculateRewards(5,5,0,-10),{coins:100,stars:3});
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
