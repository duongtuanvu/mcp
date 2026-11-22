import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateBuilderMissions,
  generateDanceRoutine,
  generateDrivingMissions,
  recordLearningAttempt,
  getWeakestTopic,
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
