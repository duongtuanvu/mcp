import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLearningSession, normalizeJourney, journeyView, rankForXp, badgeProgress, vietnamDay } from '../src/progression/journey.mjs';
const stats = { mode:'arena', asked:5, correct:4 };
test('Vietnam midnight and Monday boundary', () => {
  assert.equal(vietnamDay(new Date('2026-12-06T16:59:59Z')), '2026-12-06');
  assert.equal(vietnamDay(new Date('2026-12-06T17:00:00Z')), '2026-12-07');
  const s=applyLearningSession(null,'a',stats,'2026-12-06');
  const v=journeyView(s,'2026-12-07');
  assert.equal(v.streak,1);
  assert.equal(v.missions.find(m=>m.id==='weekly-play').progress,0);
  assert.equal(v.calendar[0].day,'2026-12-07');
});
test('same-day sessions, duplicate, consecutive and missed days', () => {
  let s=applyLearningSession(null,'a',stats,'2026-12-01');
  s=applyLearningSession(s,'b',stats,'2026-12-01');
  assert.equal(s.streak,1);
  assert.deepEqual(applyLearningSession(s,'b',stats,'2026-12-01'),s);
  s=applyLearningSession(s,'c',stats,'2026-12-02');
  s=applyLearningSession(s,'d',stats,'2026-12-03');
  assert.equal(s.best,3);
  assert.equal(journeyView(s,'2026-12-05').streak,0);
  s=applyLearningSession(s,'e',stats,'2026-12-05');
  assert.equal(s.streak,1);
  assert.equal(s.best,3);
  assert.equal(badgeProgress(s,0).find(b=>b.id==='streak3').owned,true);
  assert.equal(journeyView(s,'2026-12-05').missions.find(m=>m.id==='weekly-days').progress,4);
});
test('legacy, malformed, rank boundaries and zero-question sessions', () => {
  assert.equal(normalizeJourney(null).sessions,0);
  assert.equal(normalizeJourney({days:{'2026-02-31':{sessions:1}}}).days['2026-02-31'],undefined);
  assert.equal(applyLearningSession(null,'a',{...stats,asked:0},'2026-12-03').sessions,0);
  assert.equal(rankForXp(499).current.name,'Mầm non');
  assert.equal(rankForXp(500).current.name,'Tân binh');
  assert.equal(rankForXp(5000).next,undefined);
});
test('all modes and persistence', () => {
  let s=null;
  for(const mode of ['arena','builder','dance','driving']) s=applyLearningSession(s,mode,{mode,asked:3,correct:3},'2026-12-03');
  assert.equal(s.sessions,4);
  assert.equal(s.perfect,4);
  assert.equal(badgeProgress(s,3000).find(b=>b.id==='explorer').owned,true);
  assert.equal(badgeProgress(s,3000).find(b=>b.id==='rank').owned,true);
  assert.deepEqual(normalizeJourney(JSON.parse(JSON.stringify(s))),s);
});
