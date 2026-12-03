export const GRADES = [1, 2, 3, 4, 5];
export const LEVELS = [
  { id: 'medium', name: 'Vừa sức', icon: '🌱' },
  { id: 'hard', name: 'Nâng cao', icon: '🔥' },
  { id: 'very-hard', name: 'Thử thách', icon: '⚡' },
];
export const SUBJECTS = [
  { id: 0, name: 'Toán', icon: '✖', label: 'Toán học' },
  { id: 1, name: 'Tiếng Anh', icon: 'Aa', label: 'English' },
  { id: 2, name: 'Toán tiếng Anh', icon: '∑', label: 'Math in English' },
  { id: 3, name: 'Tiếng Việt', icon: 'V', label: 'Tiếng Việt' },
];
export const MODE_LABELS = {
  arena: { name: 'Đấu trường', icon: '⚔️' },
  builder: { name: 'Xây nhà', icon: '🏗️' },
  dance: { name: 'Nhảy múa', icon: '💃' },
  driving: { name: 'Lái xe', icon: '🚗' },
};

/** Bumped whenever the generated banks change shape; also busts the HTTP/service-worker cache. */
export const BANK_VERSION = 3;

export function bankUrl(grade, level, subject) {
  return '/banks/grade-' + grade + '-' + level + '-subject-' + subject + '.json?v=' + BANK_VERSION;
}

/** Language a question should be read aloud in. */
export function subjectLang(subject) {
  return subject === 1 || subject === 2 ? 'en-US' : 'vi-VN';
}

export function bankKey(grade, level, subject) {
  return grade + '-' + level + '-' + subject;
}

export function validateBank(bank, grade, level, subject) {
  if (
    !bank ||
    bank.grade !== grade ||
    bank.level !== level ||
    bank.subject !== subject ||
    !Array.isArray(bank.questions) ||
    bank.questions.length !== 500
  )
    throw Error('Bộ câu hỏi không đúng lớp / cấp độ');
  if (
    !bank.questions.every(
      (q) =>
        q.subject === subject &&
        typeof q.text === 'string' &&
        q.options?.length === 4 &&
        new Set(q.options).size === 4 &&
        Number.isInteger(q.correct) &&
        q.correct >= 0 &&
        q.correct < 4
    )
  )
    throw Error('Bộ câu hỏi có đáp án không hợp lệ');
  return bank.questions;
}

/**
 * Pick `count` questions for one session.
 * - `reviewIds`: questions the child missed before; up to `maxReview` of them come back first.
 * - `avoidIds`: recently asked questions, skipped while the bank still has enough others.
 * Two questions with the same visible text never appear in one session.
 */
export function chooseQuestions(bank, count = 5, rand = Math.random, options = {}) {
  const { reviewIds = [], avoidIds = [], maxReview = 2 } = options;
  const out = [],
    usedIndex = new Set(),
    usedText = new Set();
  const take = (index) => {
    const q = bank[index];
    const text = typeof q?.text === 'string' ? q.text : null;
    if (usedIndex.has(index) || (text !== null && usedText.has(text))) return false;
    usedIndex.add(index);
    if (text !== null) usedText.add(text);
    out.push(q);
    return true;
  };

  const indexById = new Map();
  bank.forEach((q, index) => {
    if (Number.isInteger(q?.id)) indexById.set(q.id, index);
  });
  let reviewed = 0;
  for (const id of reviewIds) {
    if (reviewed >= Math.min(maxReview, count)) break;
    const index = indexById.get(id);
    if (index !== undefined && take(index)) reviewed++;
  }

  const avoid = new Set(avoidIds);
  const all = bank.map((_, index) => index).filter((index) => !usedIndex.has(index));
  let pool = all.filter((index) => !avoid.has(bank[index]?.id));
  if (pool.length < count - out.length) pool = all;
  while (out.length < count && pool.length) {
    const at = Math.floor(rand() * pool.length);
    take(pool.splice(at, 1)[0]);
  }

  // Review questions should not always open the session.
  if (reviewed > 0) {
    for (let i = out.length - 1; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [out[i], out[k]] = [out[k], out[i]];
    }
  }
  return out;
}

/** Re-shuffle the four options each time a question is asked so positions cannot be memorised. */
export function shuffleOptions(question, rand = Math.random) {
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  return {
    ...question,
    options: order.map((i) => question.options[i]),
    correct: order.indexOf(question.correct),
  };
}

/** Wrong picks before the correct answer: 0 = first try, 1 = second try. */
export function answerCoins(misses, firstTryCoins = 20) {
  return misses === 0 ? firstTryCoins : misses === 1 ? 10 : 0;
}

export function correctAnswerFeedback(misses) {
  return misses === 0 ? 'Chính xác! ' : 'Đúng rồi! Lần sau con thử đọc kỹ đề nhé. ';
}

export function isFastAnswer(grade, misses, elapsedMs) {
  return grade >= 3 && grade <= 5 && misses === 0 && elapsedMs >= 0 && elapsedMs <= 12000;
}

/** The movement/completion reward is independent of the English quiz. */
export function danceSessionCoins(hits, quizCoins) {
  return Math.max(20, hits * 12) + quizCoins;
}

/** Count second-try answers explicitly: total mistakes cannot distinguish two misses on one question. */
export function calculateRewards(firstTryCorrect, secondTryCorrect, mistakes, bonusCoins = 0) {
  return {
    coins: firstTryCorrect * answerCoins(0) + secondTryCorrect * answerCoins(1) + Math.max(0, bonusCoins),
    stars: mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1,
  };
}

export const LEVEL_ORDER = ['medium', 'hard', 'very-hard'];

/**
 * Automatic difficulty for one subject. `state` is `{ base, level, recent }`:
 * - `base`  the level the parent chose; changing it restarts adaptation from there,
 * - `level` the level currently played,
 * - `recent` first-try rates of the latest battles at this level.
 *
 * Up one level after two battles in a row at 80%+ first try; down one level after two in a row at
 * 40% or less, or immediately after a battle at 20% or less. A change clears `recent`, so the
 * child always gets at least two battles to settle in before the next move.
 */
export function adaptLevel(state, base, firstTryCorrect, asked) {
  const current =
    state && state.base === base && LEVEL_ORDER.includes(state.level)
      ? { base, level: state.level, recent: Array.isArray(state.recent) ? state.recent.slice(-2) : [] }
      : { base, level: LEVEL_ORDER.includes(base) ? base : 'medium', recent: [] };
  if (!(asked > 0)) return { state: current, change: null };

  const rate = Math.max(0, Math.min(1, firstTryCorrect / asked));
  const recent = [...current.recent, rate].slice(-2);
  const index = LEVEL_ORDER.indexOf(current.level);
  const settled = recent.length >= 2;

  if (settled && recent.every((r) => r >= 0.8) && index < LEVEL_ORDER.length - 1)
    return { state: { base, level: LEVEL_ORDER[index + 1], recent: [] }, change: 'up' };
  if (((settled && recent.every((r) => r <= 0.4)) || rate <= 0.2) && index > 0)
    return { state: { base, level: LEVEL_ORDER[index - 1], recent: [] }, change: 'down' };
  return { state: { base, level: current.level, recent }, change: null };
}

/** Level to play: the adapted one when auto-level is on and still based on the parent's choice. */
export function effectiveLevel(profile, levels, subject) {
  const state = levels?.[subject];
  if (profile.autoLevel && state && state.base === profile.difficulty && LEVEL_ORDER.includes(state.level))
    return state.level;
  return profile.difficulty;
}

export function gradeLabel(grade) {
  return 'Lớp ' + grade;
}
