import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBank,chooseQuestions,calculateRewards} from '../src/game/rules.mjs';
test('Question loader rejects wrong grade, difficulty and answers',()=>{
 const questions=Array.from({length:500},(_,i)=>({subject:0,text:'Question '+i,options:['1','2','3','4'],correct:0,explanation:'Math'}));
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
