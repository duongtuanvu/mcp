import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPose, createGestureEngine } from '../src/vision/gesture-engine.mjs';

const point = (x, y, visibility = 1) => ({ x, y, visibility });

/** Upright child facing the camera. Index 11/13/15 = the child's LEFT shoulder/elbow/wrist. */
function pose(left = 'down', right = 'down') {
  const p = Array.from({ length: 33 }, () => point(0.5, 0.5));
  p[11] = point(0.6, 0.4);
  p[12] = point(0.4, 0.4);
  p[13] = point(0.65, 0.54);
  p[14] = point(0.35, 0.54);
  p[15] = left === 'up' ? point(0.65, 0.16) : left === 'cross' ? point(0.35, 0.5) : point(0.62, 0.72);
  p[16] = right === 'up' ? point(0.35, 0.16) : right === 'cross' ? point(0.65, 0.5) : point(0.38, 0.72);
  return p;
}

function wheel(leftY, rightY) {
  const p = pose();
  p[15] = point(0.62, leftY);
  p[16] = point(0.38, rightY);
  return p;
}

test('A raised arm still counts when the hand has left the top of the frame', () => {
  const p = pose();
  // Wrist above the image (low visibility), elbow clearly above the shoulder.
  p[13] = point(0.66, 0.2);
  p[15] = point(0.67, -0.08, 0.1);
  const one = classifyPose(p);
  assert.equal(one.tracking, true);
  assert.equal(one.answer, 'ANSWER_A');

  p[14] = point(0.34, 0.2);
  p[16] = point(0.33, -0.08, 0.1);
  const both = classifyPose(p);
  assert.equal(both.open, true, 'both arms up must still open the treasure chest');
  assert.equal(both.answer, 'ANSWER_C');
});

test('Tracking needs both shoulders, not every arm joint', () => {
  const hiddenWrist = pose();
  hiddenWrist[16] = point(0.38, 0.72, 0.1);
  assert.equal(classifyPose(hiddenWrist).tracking, true);

  const hiddenShoulder = pose();
  hiddenShoulder[12] = point(0.4, 0.4, 0.2);
  assert.equal(classifyPose(hiddenShoulder).tracking, false);
});

test('Body answers: a pose held across a new question must be released first', () => {
  const events = [];
  let t = 0;
  const engine = createGestureEngine((e) => events.push(e.type), { now: () => t, holdMs: 400 });
  for (t = 0; t <= 500; t += 66) engine.update(pose('up', 'down'), 'question');
  assert.deepEqual(events, ['ANSWER_A']);

  engine.reset(true); // next question, arm still up
  let info;
  for (; t <= 2000; t += 66) info = engine.update(pose('up', 'down'), 'question');
  assert.deepEqual(events, ['ANSWER_A'], 'must not answer the new question with the old pose');
  assert.equal(info.waitingRelease, true);

  for (; t <= 2300; t += 66) engine.update(pose(), 'question');
  for (; t <= 3000; t += 66) engine.update(pose('down', 'up'), 'question');
  assert.deepEqual(events, ['ANSWER_A', 'ANSWER_B']);
});

test('Driving: gripping an imaginary wheel accelerates, tilting it steers, dropping hands stops', () => {
  const level = classifyPose(wheel(0.5, 0.5));
  assert.equal(level.throttle, 1);
  assert.equal(level.steer, 0);

  // Child's left hand lower than the right = wheel turned anticlockwise = turn LEFT (positive).
  const left = classifyPose(wheel(0.58, 0.42));
  assert.ok(left.steer > 0.3, 'expected a left turn, got ' + left.steer);
  const right = classifyPose(wheel(0.42, 0.58));
  assert.ok(right.steer < -0.3, 'expected a right turn, got ' + right.steer);
  assert.ok(Math.abs(left.steer + right.steer) < 1e-9, 'steering must be symmetric');

  const resting = classifyPose(pose());
  assert.equal(resting.throttle, 0, 'arms hanging down must not drive the car');

  const engine = createGestureEngine(() => {}, { now: () => 0 });
  let info;
  for (let i = 0; i < 12; i++) info = engine.update(wheel(0.58, 0.42), 'drive');
  assert.ok(info.throttle > 0.9 && info.steer > 0.3);
  info = engine.update([], 'drive');
  assert.equal(info.throttle, 0, 'losing sight of the child stops the car');
  assert.equal(info.steer, 0);
});

test('Dance: only finished poses are reported, punches are still recognised', () => {
  const events = [];
  let t = 0;
  const engine = createGestureEngine((e) => events.push(e.type), { now: () => t });
  for (t = 0; t <= 600; t += 66) engine.update(pose('up', 'up'), 'dance');
  assert.deepEqual(events, ['HANDS_UP']);
});
