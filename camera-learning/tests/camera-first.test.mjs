import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandGestureEngine } from '../src/vision/hand-gesture.mjs';
import { classifyPose, createGestureEngine } from '../src/vision/gesture-engine.mjs';
import {
  generateBuilderMissions,
  generateDrivingMissions,
  generateDanceQuiz,
} from '../src/learning/learningEngine.mjs';

const p = (x, y) => ({ x, y, visibility: 1 });

function hand(n = 0) {
  const a = Array.from({ length: 21 }, () => p(0.5, 0.75));
  a[0] = p(0.5, 0.95);
  for (let f = 0; f < 4; f++) {
    const m = [5, 9, 13, 17][f],
      x = [0.35, 0.46, 0.57, 0.68][f],
      y = [0.62, 0.58, 0.6, 0.65][f];
    a[m] = p(x, y);
    a[m + 1] = p(x, y - 0.12);
    a[m + 2] = p(x + 0.01, y - 0.18);
    a[m + 3] = f < n ? p(x + 0.01, y - 0.3) : p(x + 0.08, y - 0.1);
  }
  return a;
}

function bodyPose(kind) {
  const pts = Array.from({ length: 33 }, () => p(0.5, 0.5));
  pts[11] = p(0.6, 0.4); // left shoulder
  pts[12] = p(0.4, 0.4); // right shoulder
  pts[13] = p(0.65, 0.54);
  pts[14] = p(0.35, 0.54);
  pts[15] = p(0.62, 0.58); // left wrist
  pts[16] = p(0.38, 0.58); // right wrist

  if (kind === 'LEFT_ARM_UP') pts[15] = p(0.64, 0.15);
  else if (kind === 'RIGHT_ARM_UP') pts[16] = p(0.36, 0.15);
  else if (kind === 'HANDS_UP') {
    pts[15] = p(0.64, 0.15);
    pts[16] = p(0.36, 0.15);
  } else if (kind === 'CLAP') {
    pts[15] = p(0.51, 0.45);
    pts[16] = p(0.49, 0.45);
  } else if (kind === 'LEAN_LEFT') {
    pts[11] = p(0.6, 0.48);
    pts[12] = p(0.4, 0.38);
  } else if (kind === 'LEAN_RIGHT') {
    pts[11] = p(0.6, 0.38);
    pts[12] = p(0.4, 0.48);
  }
  return pts;
}

test('Hand gesture engine tracks holdProgress and prevents accidental answer after reset(true)', () => {
  const events = [];
  let clock = 0;
  const engine = createHandGestureEngine((e) => events.push(e.type), {
    holdMs: 550,
    cooldownMs: 700,
    now: () => clock,
  });

  let info = engine.update(hand(2), 'question');
  assert.equal(info.holdProgress, 0);
  clock = 275;
  info = engine.update(hand(2), 'question');
  assert.equal(info.holdProgress, 0.5);
  clock = 560;
  info = engine.update(hand(2), 'question');
  assert.equal(info.holdProgress, 1);
  assert.deepEqual(events, ['ANSWER_B']);

  // Simulate advancing to next question while child still holds 2 fingers up:
  engine.reset(true);
  clock = 1500;
  info = engine.update(hand(2), 'question');
  assert.equal(info.waitingRelease, true);
  assert.equal(events.length, 1, 'Must NOT fire immediately on new question before hand lowers');

  // Child briefly closes hand (0 fingers) then raises 3 fingers:
  clock = 1600;
  engine.update(hand(0), 'question');
  clock = 1650;
  engine.update(hand(3), 'question');
  clock = 2220;
  engine.update(hand(3), 'question');
  assert.deepEqual(events, ['ANSWER_B', 'ANSWER_C']);
});

test('Body pose engine recognizes real Dance Studio poses with hold confirmation', () => {
  for (const kind of ['LEFT_ARM_UP', 'RIGHT_ARM_UP', 'HANDS_UP', 'CLAP', 'LEAN_LEFT', 'LEAN_RIGHT']) {
    const res = classifyPose(bodyPose(kind));
    assert.equal(res.tracking, true);
    assert.equal(res.danceAction, kind);
  }

  const events = [];
  let clock = 0;
  const poseEngine = createGestureEngine((e) => events.push(e.type), {
    danceHoldMs: 400,
    now: () => clock,
  });

  poseEngine.update(bodyPose('CLAP'), 'dance');
  clock = 200;
  const mid = poseEngine.update(bodyPose('CLAP'), 'dance');
  assert.equal(mid.holdProgress, 0.5);
  assert.deepEqual(events, []);
  clock = 420;
  poseEngine.update(bodyPose('CLAP'), 'dance');
  assert.deepEqual(events, ['CLAP']);
});

test('Simulated Camera Answer pipeline completes all 5 Builder World stages without clicks', () => {
  const missions = generateBuilderMissions(3, 'medium');
  let stage = 0;
  let clock = 0;
  const GESTURE_TO_IDX = { ANSWER_A: 0, ANSWER_B: 1, ANSWER_C: 2, ANSWER_D: 3 };

  const engine = createHandGestureEngine(
    ({ type }) => {
      const idx = GESTURE_TO_IDX[type];
      if (idx === missions[stage].correct) {
        stage += 1;
        engine.reset(true);
      }
    },
    { holdMs: 550, cooldownMs: 700, now: () => clock }
  );

  for (let i = 0; i < missions.length; i++) {
    const fingers = missions[i].correct + 1;
    engine.update(hand(0), 'question');
    clock += 100;
    engine.update(hand(fingers), 'question');
    clock += 600;
    engine.update(hand(fingers), 'question');
    clock += 800;
  }
  assert.equal(stage, 5, 'All 5 Builder construction stages completed via Camera Answer');
});

test('Simulated Camera Answer pipeline ignores gestures while Driving and answers at all 3 stops', () => {
  const missions = generateDrivingMissions(4, 'medium');
  let stop = 0;
  let clock = 0;
  const GESTURE_TO_IDX = { ANSWER_A: 0, ANSWER_B: 1, ANSWER_C: 2, ANSWER_D: 3 };

  const engine = createHandGestureEngine(
    ({ type }) => {
      if (GESTURE_TO_IDX[type] === missions[stop].correct) {
        stop += 1;
        engine.reset(true);
      }
    },
    { holdMs: 550, cooldownMs: 700, now: () => clock }
  );

  // While driving ('idle' phase), holding fingers must do nothing
  engine.update(hand(1), 'idle');
  clock += 700;
  engine.update(hand(1), 'idle');
  assert.equal(stop, 0);

  // At each delivery stop ('question' phase), holding correct finger count completes delivery
  for (let i = 0; i < missions.length; i++) {
    const fingers = missions[i].correct + 1;
    engine.update(hand(0), 'question');
    clock += 100;
    engine.update(hand(fingers), 'question');
    clock += 600;
    engine.update(hand(fingers), 'question');
    clock += 800;
  }
  assert.equal(stop, 3, 'All 3 Driving City delivery missions completed via Camera Answer');

  // Verify mid-dance quiz validity
  const quiz = generateDanceQuiz(3);
  assert.equal(quiz.options.length, 4);
  assert.ok(quiz.correct >= 0 && quiz.correct < 4);
});
