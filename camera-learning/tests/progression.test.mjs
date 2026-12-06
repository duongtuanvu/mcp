import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptLevel, effectiveLevel } from '../src/game/rules.mjs';
import {
  applyMoves,
  dayKey,
  emptyMovement,
  movementToday,
  normalizeMovement,
  previousDay,
  GOAL_BONUS_COINS,
  STICKERS,
} from '../src/progression/goals.mjs';

test('Auto level: two strong battles move up, two weak battles move down, one disaster moves down at once', () => {
  let r = adaptLevel(undefined, 'medium', 5, 5);
  assert.deepEqual(r, { state: { base: 'medium', level: 'medium', recent: [1] }, change: null });
  r = adaptLevel(r.state, 'medium', 4, 5);
  assert.equal(r.change, 'up');
  assert.deepEqual(r.state, { base: 'medium', level: 'hard', recent: [] });

  // One good battle after a level change is not enough to move again.
  r = adaptLevel(r.state, 'medium', 5, 5);
  assert.equal(r.change, null);
  r = adaptLevel(r.state, 'medium', 3, 5);
  assert.equal(r.change, null, '80% then 60% stays');
  r = adaptLevel(r.state, 'medium', 2, 5);
  assert.equal(r.change, null, '60% then 40% stays');
  r = adaptLevel(r.state, 'medium', 2, 5);
  assert.equal(r.change, 'down', 'two battles at 40% move down');
  assert.equal(r.state.level, 'medium');

  r = adaptLevel({ base: 'hard', level: 'very-hard', recent: [] }, 'hard', 1, 5);
  assert.equal(r.change, 'down', 'a 20% battle moves down immediately');
  assert.equal(r.state.level, 'hard');
});

test('Auto level never leaves the three levels and restarts when the parent changes the base', () => {
  let r = adaptLevel({ base: 'medium', level: 'medium', recent: [0.2] }, 'medium', 0, 5);
  assert.equal(r.change, null);
  assert.equal(r.state.level, 'medium');
  r = adaptLevel({ base: 'medium', level: 'very-hard', recent: [1] }, 'medium', 5, 5);
  assert.equal(r.change, null);
  assert.equal(r.state.level, 'very-hard');

  r = adaptLevel({ base: 'medium', level: 'very-hard', recent: [1] }, 'hard', 3, 5);
  assert.deepEqual(r.state, { base: 'hard', level: 'hard', recent: [0.6] });
  assert.deepEqual(adaptLevel(undefined, 'hard', 0, 0), {
    state: { base: 'hard', level: 'hard', recent: [] },
    change: null,
  });
});

test('Effective level respects the auto-level switch and a changed base level', () => {
  const levels = { 0: { base: 'medium', level: 'hard', recent: [] } };
  assert.equal(effectiveLevel({ autoLevel: true, difficulty: 'medium' }, levels, 0), 'hard');
  assert.equal(effectiveLevel({ autoLevel: false, difficulty: 'medium' }, levels, 0), 'medium');
  assert.equal(effectiveLevel({ autoLevel: true, difficulty: 'very-hard' }, levels, 0), 'very-hard');
  assert.equal(effectiveLevel({ autoLevel: true, difficulty: 'medium' }, levels, 3), 'medium');
  assert.equal(effectiveLevel({ autoLevel: true, difficulty: 'medium' }, undefined, 0), 'medium');
});

test('Daily goal: reached once per day, pays the bonus once, counts totals', () => {
  let { movement, events } = applyMoves(emptyMovement(), 25, '2026-12-01', 40);
  assert.equal(movement.moves, 25);
  assert.equal(events.goalReached, false);
  assert.deepEqual(events.newStickers, []);

  ({ movement, events } = applyMoves(movement, 20, '2026-12-01', 40));
  assert.equal(events.goalReached, true);
  assert.equal(events.bonusCoins, GOAL_BONUS_COINS);
  assert.equal(movement.streak, 1);
  assert.deepEqual(events.newStickers.map((s) => s.id), ['streak-1']);

  ({ movement, events } = applyMoves(movement, 30, '2026-12-01', 40));
  assert.equal(events.goalReached, false, 'the goal is celebrated once a day');
  assert.equal(events.bonusCoins, 0);
  assert.equal(movement.moves, 75);
  assert.equal(movement.totalMoves, 75);
});

test('Streak grows on consecutive days, survives until the next day ends, then resets', () => {
  let movement = emptyMovement();
  let events;
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    ({ movement, events } = applyMoves(movement, 40, day, 40));
    assert.equal(events.goalReached, true);
  }
  assert.equal(movement.streak, 3);
  assert.equal(movement.bestStreak, 3);
  assert.ok(movement.stickers.includes('streak-3'));
  assert.ok(movement.stickers.includes('moves-100'), '120 moves in total unlock the 100-move sticker');

  // Next morning: nothing done yet, but the streak is still alive and today's counter is fresh.
  const morning = movementToday(movement, '2026-12-04');
  assert.equal(morning.streak, 3);
  assert.equal(morning.moves, 0);
  assert.equal(morning.goalMet, false);

  // A missed day breaks it.
  assert.equal(movementToday(movement, '2026-12-05').streak, 0);
  ({ movement } = applyMoves(movement, 40, '2026-12-06', 40));
  assert.equal(movement.streak, 1);
  assert.equal(movement.bestStreak, 3, 'the best streak is remembered');
});

test('Day arithmetic crosses month and year boundaries', () => {
  assert.equal(previousDay('2026-03-01'), '2026-02-28');
  assert.equal(previousDay('2027-01-01'), '2026-12-31');
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('Stored movement data is sanitised and unknown stickers are dropped', () => {
  const m = normalizeMovement({ moves: -5, streak: 'x', stickers: ['streak-1', 'hacked', 'streak-1'], totalMoves: 12.7 });
  assert.deepEqual(m, { ...emptyMovement(), totalMoves: 12, stickers: ['streak-1'] });
  assert.deepEqual(normalizeMovement(null), emptyMovement());
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, STICKERS.length);
});
