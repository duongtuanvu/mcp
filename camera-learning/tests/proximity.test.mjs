import test from 'node:test';
import assert from 'node:assert/strict';
import { createProximityMonitor, PROXIMITY_LIMITS } from '../src/vision/proximity.mjs';
import { classifyPose } from '../src/vision/gesture-engine.mjs';
import { classifyHand } from '../src/vision/hand-gesture.mjs';

/** Feed one reading every 66 ms (15 fps) from `from` to `to`; returns the last verdict. */
function feed(monitor, kind, size, from, to) {
  let verdict = false;
  for (let t = from; t <= to; t += 66) verdict = monitor.update(kind, size, t);
  return verdict;
}

test('Too-close warning needs a sustained reading and a clear step back to clear', () => {
  const monitor = createProximityMonitor({ enterMs: 2500, exitMs: 1200 });
  assert.equal(feed(monitor, 'body', 0.25, 0, 3000), false, 'normal distance never warns');
  assert.equal(feed(monitor, 'body', 0.5, 3066, 5000), false, 'leaning in for 2 seconds is tolerated');
  assert.equal(feed(monitor, 'body', 0.5, 5066, 6000), true, 'staying close for 2.5 s warns');
  // Backing off only slightly (between the two thresholds) keeps the warning: no flicker.
  assert.equal(feed(monitor, 'body', 0.37, 6066, 9000), true);
  assert.equal(feed(monitor, 'body', 0.25, 9066, 9800), true, 'a short step back is not enough yet');
  assert.equal(feed(monitor, 'body', 0.25, 9866, 10600), false, 'clearly back for 1.2 s clears it');
});

test('A brief dip in a close reading does not restart the countdown from scratch forever', () => {
  const monitor = createProximityMonitor({ enterMs: 1000, exitMs: 500 });
  feed(monitor, 'hand', 0.36, 0, 600);
  monitor.update('hand', 0.1, 666); // one far frame resets the timer…
  assert.equal(feed(monitor, 'hand', 0.36, 732, 1500), false);
  assert.equal(feed(monitor, 'hand', 0.36, 1566, 1900), true, '…but a full second of closeness still warns');
});

test('Losing sight of the child eventually clears the warning', () => {
  const monitor = createProximityMonitor({ enterMs: 500, exitMs: 500 });
  assert.equal(feed(monitor, 'body', 0.6, 0, 700), true);
  assert.equal(feed(monitor, 'body', 0, 766, 1200), true, 'a dropped frame or two keeps it');
  assert.equal(feed(monitor, 'body', 0, 1266, 2000), false);
  assert.equal(monitor.update('unknown', 0.9, 2100), false);
});

test('The engines report the size the monitor needs', () => {
  const p = (x, y) => ({ x, y, visibility: 1 });
  const pose = Array.from({ length: 33 }, () => p(0.5, 0.5));
  pose[11] = p(0.75, 0.4);
  pose[12] = p(0.25, 0.4);
  for (const i of [13, 14, 15, 16]) pose[i] = p(0.5, 0.8);
  const body = classifyPose(pose);
  assert.ok(Math.abs(body.size - 0.5) < 1e-9);
  assert.ok(body.size > PROXIMITY_LIMITS.body.enter, 'shoulders across half the frame count as too close');
  assert.equal(classifyPose([]).size, 0);

  const hand = Array.from({ length: 21 }, () => p(0.5, 0.5));
  hand[0] = p(0.5, 0.9);
  hand[9] = p(0.5, 0.5);
  const info = classifyHand(hand);
  assert.ok(Math.abs(info.size - 0.4) < 1e-9);
  assert.ok(info.size > PROXIMITY_LIMITS.hand.enter);
  assert.equal(classifyHand([]).size, 0);
});
