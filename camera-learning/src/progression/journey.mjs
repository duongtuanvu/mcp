/** Learning progression is separate from the existing camera movement goals.
 * Pure rules; all dates use Vietnam time, including on devices abroad.
 */
export const RANKS = Object.freeze([
  { name: 'Mầm non', emoji: '🌱', xp: 0 },
  { name: 'Tân binh', emoji: '🥉', xp: 500 },
  { name: 'Nhà thám hiểm', emoji: '🥈', xp: 1000 },
  { name: 'Chiến binh trí tuệ', emoji: '🥇', xp: 2000 },
  { name: 'Bậc thầy Monster', emoji: '💎', xp: 3000 },
  { name: 'Huyền thoại Monster', emoji: '👑', xp: 5000 },
]);
import { ALL_GAME_MODES } from '../game/adventure/adventureCatalog.mjs';
const MODES = ALL_GAME_MODES;
const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
export const vietnamDay = (date = new Date()) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const shift = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const validDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day + 'T00:00:00Z')) && shift(day, 0) === day;
const monday = (day) => shift(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
export function rankForXp(xp) {
  const index = RANKS.reduce((i, rank, j) => count(xp) >= rank.xp ? j : i, 0);
  return { current: RANKS[index], next: RANKS[index + 1] };
}
export const BADGES = Object.freeze([
  { id: 'first', emoji: '🌱', name: 'Bước chân đầu tiên', hint: 'Hoàn thành 1 buổi chơi', target: 1, metric: 'sessions' },
  { id: 'streak3', emoji: '🔥', name: 'Ngọn lửa nhỏ', hint: 'Học 3 ngày liên tiếp', target: 3, metric: 'best' },
  { id: 'streak7', emoji: '🌈', name: 'Tuần lễ chăm chỉ', hint: 'Học 7 ngày liên tiếp', target: 7, metric: 'best' },
  { id: 'streak14', emoji: '🚀', name: 'Tên lửa kiến thức', hint: 'Học 14 ngày liên tiếp', target: 14, metric: 'best' },
  { id: 'streak30', emoji: '🏆', name: 'Ngôi sao tháng', hint: 'Học 30 ngày liên tiếp', target: 30, metric: 'best' },
  { id: 'streak100', emoji: '👑', name: 'Trăm ngày khám phá', hint: 'Học 100 ngày liên tiếp', target: 100, metric: 'best' },
  { id: 'correct10', emoji: '⭐', name: 'Mười ngôi sao', hint: 'Đúng ngay lần đầu 10 câu', target: 10, metric: 'correct' },
  { id: 'correct50', emoji: '🧠', name: 'Bộ não siêu việt', hint: 'Đúng ngay lần đầu 50 câu', target: 50, metric: 'correct' },
  { id: 'correct100', emoji: '💡', name: 'Nhà thông thái', hint: 'Đúng ngay lần đầu 100 câu', target: 100, metric: 'correct' },
  { id: 'practice50', emoji: '📚', name: 'Bền bỉ mỗi ngày', hint: 'Hoàn thành 50 câu hỏi', target: 50, metric: 'asked' },
  { id: 'perfect', emoji: '🎯', name: 'Chính xác tuyệt đối', hint: 'Một buổi có từ 3 câu đều đúng ngay', target: 1, metric: 'perfect' },
  { id: 'arena', emoji: '⚔️', name: 'Dũng sĩ nhí', hint: 'Hoàn thành 5 trận đấu', target: 5, metric: 'arena' },
  { id: 'builder', emoji: '🏗️', name: 'Kiến trúc sư nhí', hint: 'Hoàn thành 5 buổi xây dựng', target: 5, metric: 'builder' },
  { id: 'dance', emoji: '🎵', name: 'Vũ công nhí', hint: 'Hoàn thành 5 bài nhảy', target: 5, metric: 'dance' },
  { id: 'driving', emoji: '🚗', name: 'Tài xế tài ba', hint: 'Hoàn thành 5 chuyến xe', target: 5, metric: 'driving' },
  { id: 'explorer', emoji: '🧭', name: 'Khám phá bốn phương', hint: 'Thử 4 trò chơi ban đầu', target: 4, metric: 'modes' },
  { id:'football',emoji:'⚽',name:'Sân bóng Monster',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'football' },
  { id:'market',emoji:'🛒',name:'Siêu thị nhí',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'market' },
  { id:'cooking',emoji:'🍳',name:'Vua đầu bếp',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'cooking' },
  { id:'farm',emoji:'🌾',name:'Nông trại vui vẻ',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'farm' },
  { id:'detective',emoji:'🔎',name:'Thám tử Monster',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'detective' },
  { id:'space',emoji:'🚀',name:'Trạm vũ trụ',hint:'Hoàn thành 5 buổi chơi',target:5,metric:'space' },
  { id:'explorer-ten',emoji:'🌍',name:'Khám phá toàn thế giới',hint:'Thử cả 10 trò chơi',target:10,metric:'allModes' },
  { id: 'rank', emoji: '💎', name: 'Bậc thầy Monster', hint: 'Tích lũy 3.000 XP', target: 3000, metric: 'xp' },
]);

/** @typedef {{sessions:number, asked:number, correct:number}} Daily */
/** @typedef {{lastDay:string, streak:number, best:number, sessions:number, asked:number, correct:number, perfect:number, modes:Record<string,number>, days:Record<string,Daily>, recentIds:string[]}} Journey */
const daily = (raw) => ({
  sessions: count(raw?.sessions), asked: count(raw?.asked), correct: Math.min(count(raw?.correct), count(raw?.asked)),
});
/** @returns {Journey} */
export function normalizeJourney(raw) {
  const days = Object.fromEntries(Object.entries(raw?.days || {}).filter(([key]) => validDay(key))
    .sort(([a], [b]) => b.localeCompare(a)).slice(0, 14).map(([key, val]) => [key, daily(val)]));
  return {
    lastDay: validDay(raw?.lastDay) ? raw.lastDay : '',
    streak: count(raw?.streak), best: Math.max(count(raw?.best), count(raw?.streak)),
    sessions: count(raw?.sessions), asked: count(raw?.asked),
    correct: Math.min(count(raw?.correct), count(raw?.asked)), perfect: count(raw?.perfect),
    modes: Object.fromEntries(MODES.map(mode => [mode, count(raw?.modes?.[mode])])),
    days,
    recentIds: Array.isArray(raw?.recentIds) ? [...new Set(raw.recentIds.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 80))].slice(0, 64) : [],
  };
}
export function journeyView(raw, today = vietnamDay()) {
  const state = normalizeJourney(raw);
  const start = monday(today);
  const week = Object.entries(state.days).filter(([day]) => day >= start && day <= today);
  return {
    streak: state.lastDay === today || state.lastDay === shift(today, -1) ? state.streak : 0,
    best: state.best,
    calendar: Array.from({ length: 7 }, (_, i) => {
      const day = shift(start, i);
      return { day, done: (state.days[day]?.sessions || 0) > 0, today: day === today };
    }),
    missions: [
      { id: 'daily-play', name: 'Hoàn thành một buổi học', period: 'day', progress: state.days[today]?.sessions || 0, target: 1 },
      { id: 'daily-questions', name: 'Hoàn thành 5 câu hỏi', period: 'day', progress: state.days[today]?.asked || 0, target: 5 },
      { id: 'daily-correct', name: 'Đúng ngay lần đầu 3 câu', period: 'day', progress: state.days[today]?.correct || 0, target: 3 },
      { id: 'weekly-days', name: 'Học vào 3 ngày khác nhau', period: 'week', progress: week.filter(([, d]) => d.sessions > 0).length, target: 3 },
      { id: 'weekly-play', name: 'Hoàn thành 5 buổi học', period: 'week', progress: week.reduce((sum, [, d]) => sum + d.sessions, 0), target: 5 },
      { id: 'weekly-questions', name: 'Hoàn thành 20 câu hỏi', period: 'week', progress: week.reduce((sum, [, d]) => sum + d.asked, 0), target: 20 },
    ],
  };
}
/** Only completed game sessions count; duplicate IDs never award twice within the recent-ID window. */
export function applyLearningSession(raw, id, stats, today = vietnamDay()) {
  const s = normalizeJourney(raw);
  const asked = count(stats?.asked);
  if (!validDay(today) || !MODES.includes(stats?.mode) || !asked || typeof id !== 'string' || !id || id.length > 80 || s.recentIds.includes(id) || (s.lastDay && today < s.lastDay)) return s;
  const correct = Math.min(count(stats.correct), asked);
  if (s.lastDay !== today) {
    s.streak = s.lastDay === shift(today, -1) ? s.streak + 1 : 1;
    s.lastDay = today;
    s.best = Math.max(s.best, s.streak);
  }
  const d = daily(s.days[today]);
  s.days[today] = { sessions: d.sessions + 1, asked: d.asked + asked, correct: d.correct + correct };
  s.sessions += 1;
  s.asked += asked;
  s.correct += correct;
  s.perfect += asked >= 3 && correct === asked ? 1 : 0;
  s.modes[stats.mode] += 1;
  s.recentIds.unshift(id);
  return normalizeJourney(s);
}
export function badgeProgress(raw, xp) {
  const s = normalizeJourney(raw);
  const values = { ...s.modes, best: s.best, sessions: s.sessions, asked: s.asked, correct: s.correct, perfect: s.perfect, modes: ['arena','builder','dance','driving'].filter(mode=>s.modes[mode]>0).length, allModes: Object.values(s.modes).filter(n => n > 0).length, xp: count(xp) };
  return BADGES.map(badge => {
    const progress = Math.min(badge.target, values[badge.metric] || 0);
    return { ...badge, progress, owned: progress >= badge.target };
  });
}
