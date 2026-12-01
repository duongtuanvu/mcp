/**
 * Daily movement goal, day streak and sticker album. Pure functions so the rules can be tested
 * without a browser; the store persists the returned state.
 *
 * A "move" is a real body movement recognised by the camera: a punch, raised arms, a dance pose,
 * a whole-body answer or a turn of the imaginary steering wheel. Finger counting does not count.
 */
export const DEFAULT_DAILY_GOAL = 40;
export const DAILY_GOAL_CHOICES = [20, 40, 60, 80];
export const GOAL_BONUS_COINS = 30;

export const STICKERS = Object.freeze([
  { id: 'streak-1', emoji: '🌱', name: 'Khởi động', hint: 'Đạt mục tiêu vận động 1 ngày', streak: 1 },
  { id: 'streak-2', emoji: '🔥', name: 'Lửa nhỏ', hint: 'Đạt mục tiêu 2 ngày liền', streak: 2 },
  { id: 'streak-3', emoji: '⚡', name: 'Tia chớp', hint: 'Đạt mục tiêu 3 ngày liền', streak: 3 },
  { id: 'streak-5', emoji: '🚀', name: 'Tên lửa', hint: 'Đạt mục tiêu 5 ngày liền', streak: 5 },
  { id: 'streak-7', emoji: '🏅', name: 'Một tuần siêu khoẻ', hint: 'Đạt mục tiêu 7 ngày liền', streak: 7 },
  { id: 'streak-14', emoji: '🦸', name: 'Siêu anh hùng', hint: 'Đạt mục tiêu 14 ngày liền', streak: 14 },
  { id: 'streak-30', emoji: '👑', name: 'Vua vận động', hint: 'Đạt mục tiêu 30 ngày liền', streak: 30 },
  { id: 'moves-100', emoji: '🤸', name: '100 động tác', hint: 'Tổng cộng 100 động tác', total: 100 },
  { id: 'moves-500', emoji: '💪', name: '500 động tác', hint: 'Tổng cộng 500 động tác', total: 500 },
  { id: 'moves-1000', emoji: '🏆', name: '1.000 động tác', hint: 'Tổng cộng 1.000 động tác', total: 1000 },
  { id: 'moves-2500', emoji: '🌟', name: '2.500 động tác', hint: 'Tổng cộng 2.500 động tác', total: 2500 },
  { id: 'moves-5000', emoji: '🐉', name: 'Rồng thần', hint: 'Tổng cộng 5.000 động tác', total: 5000 },
]);

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date = new Date()) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

export function previousDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  // Noon avoids daylight-saving edge cases when stepping back one day.
  const date = new Date(y, m - 1, d, 12);
  date.setDate(date.getDate() - 1);
  return dayKey(date);
}

export function emptyMovement() {
  return {
    day: '',
    moves: 0,
    goalMet: false,
    streak: 0,
    lastGoalDay: '',
    bestStreak: 0,
    totalMoves: 0,
    stickers: [],
  };
}

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normalizeMovement(input) {
  const base = emptyMovement();
  if (!input || typeof input !== 'object') return base;
  const known = new Set(STICKERS.map((s) => s.id));
  return {
    day: typeof input.day === 'string' ? input.day : '',
    moves: count(input.moves),
    goalMet: Boolean(input.goalMet),
    streak: count(input.streak),
    lastGoalDay: typeof input.lastGoalDay === 'string' ? input.lastGoalDay : '',
    bestStreak: count(input.bestStreak),
    totalMoves: count(input.totalMoves),
    stickers: Array.isArray(input.stickers)
      ? [...new Set(input.stickers.filter((id) => known.has(id)))]
      : [],
  };
}

/** Today's view of the stored record: yesterday's counter is not today's progress. */
export function movementToday(movement, today = dayKey()) {
  const m = normalizeMovement(movement);
  const sameDay = m.day === today;
  const alive = m.lastGoalDay === today || m.lastGoalDay === previousDay(today);
  return {
    ...m,
    day: today,
    moves: sameDay ? m.moves : 0,
    goalMet: sameDay ? m.goalMet : false,
    // A streak survives until the end of the day after the last completed goal.
    streak: alive ? m.streak : 0,
  };
}

/**
 * Add `moves` performed today. Returns the new record plus what just happened, so the UI can
 * celebrate exactly once: reaching the goal, the coin bonus, and any stickers that were unlocked.
 */
export function applyMoves(movement, moves, today = dayKey(), goal = DEFAULT_DAILY_GOAL) {
  const next = movementToday(movement, today);
  const added = count(moves);
  next.moves += added;
  next.totalMoves += added;

  const events = { goalReached: false, bonusCoins: 0, newStickers: [] };
  if (!next.goalMet && goal > 0 && next.moves >= goal) {
    next.goalMet = true;
    next.streak = next.lastGoalDay === previousDay(today) ? next.streak + 1 : 1;
    next.lastGoalDay = today;
    next.bestStreak = Math.max(next.bestStreak, next.streak);
    events.goalReached = true;
    events.bonusCoins = GOAL_BONUS_COINS;
  }
  for (const sticker of STICKERS) {
    if (next.stickers.includes(sticker.id)) continue;
    const earned = sticker.streak
      ? next.goalMet && next.streak >= sticker.streak
      : next.totalMoves >= sticker.total;
    if (earned) {
      next.stickers = [...next.stickers, sticker.id];
      events.newStickers.push(sticker);
    }
  }
  return { movement: next, events };
}
