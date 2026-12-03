import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateBuilderMissions,
  generateDanceQuiz,
  generateDanceRoutine,
  generateDrivingMissions,
  recordLearningAttempt,
  getWeakestTopic,
  rankTopics,
} from '../src/learning/learningEngine.mjs';

test('Builder missions generate 5 valid construction stages for grades 1-5', () => {
  for (let grade = 1; grade <= 5; grade++) {
    for (const diff of ['medium', 'hard', 'very-hard']) {
      const stages = generateBuilderMissions(grade, diff);
      assert.equal(stages.length, 5);
      assert.deepEqual(
        stages.map((s) => s.id),
        ['foundation', 'walls', 'doors', 'roof', 'garden']
      );
      for (const s of stages) {
        assert.equal(s.options.length, 4);
        assert.equal(new Set(s.options).size, 4, 'Options must be distinct');
        assert.ok(s.correct >= 0 && s.correct < 4);
        assert.ok(s.explanation.length > 5);
      }
    }
  }
});

test('Dance routine generates valid real MediaPipe body pose moves and scales with difficulty', () => {
  const med = generateDanceRoutine(2, 'medium');
  const vh = generateDanceRoutine(5, 'very-hard');
  assert.equal(med.steps.length, 6);
  assert.equal(vh.steps.length, 8);
  assert.ok(vh.tempoBpm > med.tempoBpm);
  for (const step of vh.steps) {
    assert.ok(step.english.length > 3);
    assert.ok(
      ['LEFT_ARM_UP', 'RIGHT_ARM_UP', 'HANDS_UP', 'CLAP', 'LEAN_LEFT', 'LEAN_RIGHT', 'PUNCH'].includes(
        step.poseKey
      )
    );
  }
});

test('Driving missions generate 3 city delivery stops with valid math and road safety answers', () => {
  for (let grade = 1; grade <= 5; grade++) {
    const missions = generateDrivingMissions(grade, 'medium');
    assert.equal(missions.length, 3);
    for (const m of missions) {
      assert.equal(m.options.length, 4);
      assert.equal(new Set(m.options).size, 4);
      assert.ok(m.correct >= 0 && m.correct < 4);
      assert.ok(Number.isFinite(m.targetPos.x) && Number.isFinite(m.targetPos.z));
    }
  }
});

test('Adaptive learning tracker records accuracy and finds weakest topic', () => {
  let stats = {};
  stats = recordLearningAttempt(stats, 'geometry', false);
  stats = recordLearningAttempt(stats, 'geometry', true);
  stats = recordLearningAttempt(stats, 'arithmetic', true);
  stats = recordLearningAttempt(stats, 'arithmetic', true);
  const weak = getWeakestTopic(stats);
  assert.deepEqual(weak, { topic: 'geometry', accuracy: 50, total: 2 });
});

/** mulberry32: well mixed even for consecutive seeds. */
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Mode content changes from game to game but is reproducible with a seed', () => {
  const prompts = (list) => list.map((m) => m.prompt + '|' + m.options.join(',')).join('\n');
  for (const make of [generateBuilderMissions, generateDrivingMissions]) {
    assert.equal(prompts(make(4, 'hard', seeded(7))), prompts(make(4, 'hard', seeded(7))));
    const variants = new Set();
    for (let seed = 1; seed <= 25; seed++) variants.add(prompts(make(4, 'hard', seeded(seed))));
    assert.ok(variants.size >= 20, 'expected fresh numbers nearly every game, got ' + variants.size);
  }
  const quizzes = new Set();
  for (let seed = 1; seed <= 60; seed++) quizzes.add(generateDanceQuiz(3, seeded(seed)).prompt);
  assert.ok(quizzes.size >= 8, 'the dance quiz must rotate through its question bank');
});

test('Generated answers are always correct for the numbers shown', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const grade = 1 + (seed % 5);
    for (const m of [
      ...generateBuilderMissions(grade, 'very-hard', seeded(seed)),
      ...generateDrivingMissions(grade, 'very-hard', seeded(seed)),
    ]) {
      assert.equal(new Set(m.options).size, 4);
      // The explanation ends its calculation with "= <answer>"; the keyed option must match it.
      const stated = m.explanation.match(/=\s*(\d+)[^=]*$/);
      if (stated) assert.equal(parseInt(m.options[m.correct], 10), Number(stated[1]), m.prompt);
      assert.ok(!/NaN|undefined/.test(m.prompt + m.options.join(' ') + m.explanation));
    }
  }
});

test('Dance routines never repeat a pose back to back and give every move a time budget', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const routine = generateDanceRoutine(1 + (seed % 5), 'hard', seeded(seed));
    assert.ok(routine.moveSeconds >= 4);
    for (let i = 1; i < routine.steps.length; i++)
      assert.notEqual(routine.steps[i].id, routine.steps[i - 1].id);
  }
  // Grades 1-2 only get the four simplest arm poses.
  for (const step of generateDanceRoutine(1, 'very-hard', seeded(5)).steps)
    assert.ok(['LEFT_ARM_UP', 'RIGHT_ARM_UP', 'HANDS_UP', 'CLAP'].includes(step.poseKey));
});

test('Topic ranking lists the weakest topics first and ignores topics with too little data', () => {
  let stats = {};
  for (const [topic, results] of [
    ['geometry', [false, false, true]],
    ['arithmetic', [true, true, true, true]],
    ['logic', [false]],
  ])
    for (const ok of results) stats = recordLearningAttempt(stats, topic, ok);
  assert.deepEqual(
    rankTopics(stats, 3).map((t) => t.topic),
    ['geometry', 'arithmetic']
  );
});

test('Focused math keeps Builder stages, Driving road safety and Dance subject',()=>{
 const pool=Array.from({length:10},(_,id)=>({id,subject:0,topic:'math-g3-test',effort:'mental',text:'Focus '+id,options:['4','5','6','7'],correct:0,explanation:'Four',sourceBankKey:'3-medium-0-v7'}));
 const b=generateBuilderMissions(3,'medium',seeded(12),pool);
 assert.equal(b.length,5);assert.ok(b.every(q=>q.topic==='math-g3-test'&&q.sourceBankKey==='3-medium-0-v7'));assert.equal(new Set(b.map(q=>q.prompt)).size,5);
 const d=generateDrivingMissions(3,'medium',seeded(12),pool);assert.equal(d[1].topic,'road_safety');assert.ok([d[0],d[2]].every(q=>q.topic==='math-g3-test'));
 assert.equal(generateDanceQuiz(3,seeded(4),pool).subject,0);assert.equal(generateDanceQuiz(3,seeded(4),[]).subject,1);
});
