import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVENTURE_IDS,ALL_GAME_MODES } from '../src/game/adventure/adventureCatalog.mjs';
import { generateAdventureRounds,initialAdventureState,answerAdventure,releaseAdventureAdvance } from '../src/game/adventure/adventureRules.mjs';
import { applyLearningSession,badgeProgress } from '../src/progression/journey.mjs';
test('six unique new maps, ten total',()=>{assert.equal(ADVENTURE_IDS.length,6);assert.equal(new Set(ALL_GAME_MODES).size,10)});
test('all maps across grades and difficulty produce valid unique choices',()=>{
 for(const mode of ADVENTURE_IDS)for(let grade=1;grade<=5;grade++)for(const level of ['medium','hard','very-hard'])for(let run=0;run<8;run++){
  const rounds=generateAdventureRounds(mode,grade,level);
  assert.equal(rounds.length,5);
  for(const q of rounds){assert.equal(q.options.length,4);assert.equal(new Set(q.options).size,4);assert.ok(q.correct>=0&&q.correct<4);assert.equal(q.subject,0);}
 }
});
test('wrong choice, repeated choice, first-try count and single completed session',()=>{
 for(const mode of ADVENTURE_IDS){
  const rounds=generateAdventureRounds(mode,3);let s=initialAdventureState();
  const wrong=(rounds[0].correct+1)%4;
  s=answerAdventure(s,rounds,wrong,true);assert.equal(s.index,0);assert.equal(s.mistakes,1);
  assert.equal(answerAdventure(s,rounds,wrong,true),s);
  for(const q of rounds){
   s=answerAdventure(s,rounds,q.correct,true);
   assert.equal(s.advanceLocked,true);
   s=releaseAdventureAdvance(s);
  }
  assert.equal(s.index,5);assert.equal(s.correct,4);assert.equal(s.coins,90);assert.equal(s.moves,6);assert.equal(answerAdventure(s,rounds,0),s);
  const journey=applyLearningSession(null,mode,{mode,asked:5,correct:4},'2026-12-03');
  assert.equal(journey.sessions,1);assert.equal(journey.modes[mode],1);
 }
});
test('old explorer badge retained only for legacy four maps',()=>{
 let s=null;for(const mode of ['arena','builder','dance','driving'])s=applyLearningSession(s,mode,{mode,asked:5,correct:5},'2026-12-03');
 assert.equal(badgeProgress(s,0).find(b=>b.id==='explorer').owned,true);
 for(const mode of ADVENTURE_IDS)s=applyLearningSession(s,mode,{mode,asked:5,correct:5},'2026-12-03');
 assert.equal(badgeProgress(s,0).find(b=>b.id==='explorer-ten').owned,true);
});
test('focus uses mental question and invalid mode fails explicitly',()=>{
 const q={subject:0,text:'2 + 3?',options:['5','6','7','8'],correct:0,topic:'arithmetic',effort:'mental',explanation:'5'};
 assert.ok(generateAdventureRounds('farm',3,'medium',Math.random,[q]).some(r=>r.text===q.text&&r.scene.kind==='focus'));
 assert.throws(()=>generateAdventureRounds('bad'),/ADVENTURE_MODE_INVALID/);
});


test('adventure uses text-only camera questions and does not reveal the answer on a miss',()=>{
  const visual={subject:0,text:'Hình này có bao nhiêu cạnh?',options:['3','4','5','6'],correct:0,effort:'mental',visual:{format:'diagram-v1'}};
  const rounds=generateAdventureRounds('football',3,'medium',Math.random,[visual]);
  assert.ok(rounds.every(q=>!q.visual));
  const q=rounds[0];let s=initialAdventureState();
  s=answerAdventure(s,rounds,(q.correct+1)%4);
  assert.ok(!s.feedback.includes(q.explanation));
  s=answerAdventure(s,rounds,(q.correct+2)%4);
  s=answerAdventure(s,rounds,q.correct);
  assert.equal(s.coins,0);
  assert.equal(s.index,1);
});

test('a correct answer locks the next-round transition and clears stale feedback on release',()=>{
  const rounds=generateAdventureRounds('market',3,'medium');
  let state=initialAdventureState();
  state=answerAdventure(state,rounds,rounds[0].correct,true);
  assert.equal(state.index,1);
  assert.equal(state.advanceLocked,true);
  assert.match(state.feedback,/^Tuyệt vời!/);

  const duplicate=answerAdventure(state,rounds,rounds[1].correct,true);
  assert.equal(duplicate,state);
  assert.equal(duplicate.index,1);

  state=releaseAdventureAdvance(state);
  assert.equal(state.advanceLocked,false);
  assert.equal(state.feedback,'');
  assert.equal(state.index,1);

  state=answerAdventure(state,rounds,rounds[1].correct,true);
  assert.equal(state.index,2);
  assert.equal(state.advanceLocked,true);
});


test('advance lock preserves the accepted answer and rewards until explicit release',()=>{
 for(const mode of ADVENTURE_IDS){
  const rounds=generateAdventureRounds(mode,3);
  let s=initialAdventureState();
  for(let i=0;i<rounds.length;i++){
   const q=rounds[i];
   s=answerAdventure(s,rounds,q.correct,true);
   assert.equal(s.index,i+1);
   assert.equal(s.advanceLocked,true);
   assert.match(s.feedback,/^Tuyệt vời!/);
   for(let j=0;j<4;j++)assert.equal(answerAdventure(s,rounds,j,true),s);
   s=releaseAdventureAdvance(s);
   assert.equal(s.feedback,'');
   assert.equal(releaseAdventureAdvance(s),s);
  }
  assert.equal(s.coins,100);
  assert.equal(s.moves,5);
  assert.equal(s.correct,5);
 }
});
