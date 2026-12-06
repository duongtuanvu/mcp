import {sanitizeFocusTopics,normalizeFocusTopics} from '../game/focus.mjs';
import { create } from 'zustand';
import { sanitizeAssessmentHistory } from '../assessment/core.mjs';
import type { AssessmentRecord } from '../assessment/types';
import { account } from '../api';
import { recordLearningAttempt } from '../learning/learningEngine.mjs';
import type { LearningStatsMap } from '../learning/types';
import type { Difficulty, SessionStats } from '../types';
import { applyLearningSession, normalizeJourney } from './journey.mjs';
import { adaptLevel, LEVEL_ORDER, cleanBankIdMap, isCurrentBankKey } from '../game/rules.mjs';
import {
  applyMoves,
  dayKey,
  normalizeMovement,
  DAILY_GOAL_CHOICES,
  DEFAULT_DAILY_GOAL,
} from './goals.mjs';

export interface MovementRecord {
  day: string;
  moves: number;
  goalMet: boolean;
  streak: number;
  lastGoalDay: string;
  bestStreak: number;
  totalMoves: number;
  stickers: string[];
}

export interface LevelState {
  base: Difficulty;
  level: Difficulty;
  recent: number[];
}

export interface MoveEvents {
  goalReached: boolean;
  bonusCoins: number;
  newStickers: Array<{ id: string; emoji: string; name: string; hint: string }>;
}

export interface BuiltHouseRecord {
  id: string;
  name: string;
  wallColor: string;
  roofColor: string;
  grade: number;
  createdAt: number;
}

export interface CarCatalogItem {
  id: string;
  name: string;
  emoji: string;
  bodyColor: number;
  accentColor: number;
  price: number;
  speedBonus: number;
}

export const CAR_CATALOG: CarCatalogItem[] = [
  { id: 'starter', name: 'Xe Giao Hàng Nhí', emoji: '🚙', bodyColor: 0x3742fa, accentColor: 0xffd32a, price: 0, speedBonus: 1.0 },
  { id: 'sport', name: 'Siêu Xe Tia Chớp', emoji: '🏎️', bodyColor: 0xff4757, accentColor: 0xffeaa7, price: 80, speedBonus: 1.2 },
  { id: 'fire', name: 'Xe Cứu Hỏa 3D', emoji: '🚒', bodyColor: 0xe84118, accentColor: 0x00f2fe, price: 140, speedBonus: 1.28 },
  { id: 'police', name: 'Xe Cảnh Sát Sao', emoji: '🚓', bodyColor: 0x1e90ff, accentColor: 0xffffff, price: 200, speedBonus: 1.35 },
];

export interface OutfitCatalogItem {
  id: string;
  name: string;
  emoji: string;
  suitColor: number;
  capeColor: number;
  price: number;
}

export const OUTFIT_CATALOG: OutfitCatalogItem[] = [
  { id: 'classic', name: 'Siêu Nhân Xanh', emoji: '🦸', suitColor: 0x3742fa, capeColor: 0xff4757, price: 0 },
  { id: 'rose', name: 'Siêu Nhân Hoa Hồng', emoji: '🌸', suitColor: 0xff5fa2, capeColor: 0x7d5fff, price: 0 },
  { id: 'gold', name: 'Ngôi Sao Vàng', emoji: '🌟', suitColor: 0xff9f1a, capeColor: 0x8e44ad, price: 60 },
  { id: 'ocean', name: 'Chiến Binh Đại Dương', emoji: '🌊', suitColor: 0x00a8ff, capeColor: 0x00d2d3, price: 90 },
  { id: 'cyber', name: 'Chiến Binh Neon', emoji: '🤖', suitColor: 0x00d2d3, capeColor: 0xff52b9, price: 120 },
  { id: 'emerald', name: 'Hiệp Sĩ Rừng Xanh', emoji: '🍀', suitColor: 0x2ed573, capeColor: 0xffd32a, price: 160 },
];

/** Both starter outfits are free; a new profile starts in the one that matches the chosen gender. */
const FREE_OUTFITS = ['classic', 'rose'];
export const starterOutfitFor = (gender: 'boy' | 'girl') => (gender === 'girl' ? 'rose' : 'classic');

const REVIEW_PER_BANK = 30;
const RECENT_PER_BANK = 60;
const MAX_BANKS = 24;

export interface ProfileWorldData {
  coins: number;
  xp: number;
  selectedOutfit: string;
  unlockedOutfits: string[];
  selectedCar: string;
  unlockedCars: string[];
  builtHouses: BuiltHouseRecord[];
  careerXp: {
    builder: number;
    dance: number;
    driving: number;
    arena: number;
    football: number;
    market: number;
    cooking: number;
    farm: number;
    detective: number;
    space: number;
  };
  learningStats: LearningStatsMap;
  focusTopics: Record<string,string[]>;
  assessments: AssessmentRecord[];
  /** bankKey → ids of questions the child missed and should meet again. */
  reviewQueue: Record<string, number[]>;
  /** bankKey → ids asked most recently, so consecutive sessions feel different. */
  recentIds: Record<string, number[]>;
  /** Completed learning sessions, streak and mission counters. */
  journey: ReturnType<typeof normalizeJourney>;
  /** Daily movement counter, day streak and sticker album. */
  movement: MovementRecord;
  /** Moves per day the parent wants the child to reach. */
  dailyGoal: number;
  /** Auto-adapted question level per subject id. */
  levels: Record<string, LevelState>;
  /** The child finished (or skipped) the gesture tutorial. */
  tutorialDone: boolean;
  /** Client clock at the last change; the newer copy wins when syncing between devices. */
  updatedAt: number;
}

function defaults(): ProfileWorldData {
  return {
    coins: 40,
    xp: 0,
    selectedOutfit: 'classic',
    unlockedOutfits: [...FREE_OUTFITS],
    selectedCar: 'starter',
    unlockedCars: ['starter'],
    builtHouses: [],
    careerXp: { builder: 0, dance: 0, driving: 0, arena: 0, football: 0, market: 0, cooking: 0, farm: 0, detective: 0, space: 0 },
    learningStats: {},
    focusTopics: {},
    assessments: [],
    reviewQueue: {},
    recentIds: {},
    journey: normalizeJourney(null),
    movement: normalizeMovement(null) as MovementRecord,
    dailyGoal: DEFAULT_DAILY_GOAL,
    levels: {},
    tutorialDone: false,
    updatedAt: 0,
  };
}

function levelMap(value: unknown): Record<string, LevelState> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, LevelState> = {};
  for (const [subject, raw] of Object.entries(value as Record<string, Partial<LevelState>>)) {
    if (!/^[0-3]$/.test(subject) || !raw) continue;
    if (!LEVEL_ORDER.includes(raw.base as string) || !LEVEL_ORDER.includes(raw.level as string)) continue;
    out[subject] = {
      base: raw.base as Difficulty,
      level: raw.level as Difficulty,
      recent: Array.isArray(raw.recent)
        ? raw.recent.filter((n): n is number => typeof n === 'number' && n >= 0 && n <= 1).slice(-2)
        : [],
    };
  }
  return out;
}

const num = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

function idMap(value:unknown,perBank:number):Record<string,number[]>{
 return cleanBankIdMap(value,perBank,MAX_BANKS) as Record<string,number[]>;
}

/** Accepts anything (old localStorage shapes, server JSON) and returns a well-formed record. */
function sanitize(input: unknown): ProfileWorldData {
  const base = defaults();
  if (!input || typeof input !== 'object') return base;
  const p = input as Partial<ProfileWorldData>;
  const strings = (v: unknown, fallback: string[]) =>
    Array.isArray(v) && v.length ? v.filter((x): x is string => typeof x === 'string') : fallback;
  const stats: LearningStatsMap = Object.create(null);
  if (p.learningStats && typeof p.learningStats === 'object') {
    for (const [topic, rec] of Object.entries(p.learningStats).filter(([key])=>/^[\p{L}\p{N}_:-]{1,100}$/u.test(key)&&!['__proto__','constructor','prototype'].includes(key)).slice(0,800)) {
      if (rec && typeof rec === 'object')
        stats[topic] = { correct: Math.min(num(rec.correct),num(rec.total)), total: num(rec.total) };
    }
  }
  return {
    coins: num(p.coins, base.coins),
    xp: num(p.xp),
    selectedOutfit: typeof p.selectedOutfit === 'string' ? p.selectedOutfit : base.selectedOutfit,
    unlockedOutfits: Array.from(new Set([...FREE_OUTFITS, ...strings(p.unlockedOutfits, [])])),
    selectedCar: typeof p.selectedCar === 'string' ? p.selectedCar : base.selectedCar,
    unlockedCars: Array.from(new Set(['starter', ...strings(p.unlockedCars, [])])),
    builtHouses: Array.isArray(p.builtHouses) ? p.builtHouses.slice(0, 12) : [],
    careerXp: {
      builder: num(p.careerXp?.builder),
      dance: num(p.careerXp?.dance),
      driving: num(p.careerXp?.driving),
      arena: num(p.careerXp?.arena),
      football: num(p.careerXp?.football),
      market: num(p.careerXp?.market),
      cooking: num(p.careerXp?.cooking),
      farm: num(p.careerXp?.farm),
      detective: num(p.careerXp?.detective),
      space: num(p.careerXp?.space),
    },
    learningStats: stats,
    focusTopics: sanitizeFocusTopics(p.focusTopics) as Record<string,string[]>,
    assessments: sanitizeAssessmentHistory(p.assessments) as AssessmentRecord[],
    reviewQueue: idMap(p.reviewQueue, REVIEW_PER_BANK),
    recentIds: idMap(p.recentIds, RECENT_PER_BANK),
    journey: normalizeJourney(p.journey),
    movement: normalizeMovement(p.movement) as MovementRecord,
    dailyGoal: DAILY_GOAL_CHOICES.includes(p.dailyGoal as number) ? (p.dailyGoal as number) : DEFAULT_DAILY_GOAL,
    levels: levelMap(p.levels),
    tutorialDone: Boolean(p.tutorialDone),
    updatedAt: num(p.updatedAt),
  };
}

function storageKey(profileId: string) {
  return 'monster-world-3d-v1:' + (profileId || 'demo');
}

function loadProfileData(profileId: string): ProfileWorldData {
  try {
    const raw = window.localStorage.getItem(storageKey(profileId));
    return raw ? sanitize(JSON.parse(raw)) : defaults();
  } catch {
    return defaults();
  }
}

function saveProfileData(profileId: string, data: ProfileWorldData) {
  try {
    window.localStorage.setItem(storageKey(profileId), JSON.stringify(data));
  } catch {
    /* ignore quota errors */
  }
}

interface ProgressionStoreState {
  profileId: string;
  data: ProfileWorldData;
  /** True for signed-in families: the state is mirrored to the server (D1). */
  syncEnabled: boolean;
  /** Play time today according to results stored on the server (covers other devices). */
  playedTodayServerMs: number;
  loadProfile: (profileId: string, options?: { sync?: boolean; gender?: 'boy' | 'girl' }) => void;
  flushSync: (keepalive?: boolean) => void;
  addReward: (career: keyof ProfileWorldData['careerXp'], coins: number, xp: number) => void;
  recordAttempt: (topic: string, isCorrect: boolean) => void;
  setFocusTopics: (profileId:string,grade:number,subject:number,topics:string[])=>boolean;
  recordLearningSession: (id: string, stats: SessionStats) => void;
  saveAssessment: (profileId: string, record: AssessmentRecord) => boolean;
  removeAssessment: (profileId: string, id: string) => boolean;
  /** Remember which questions were asked, which were missed and which review items were cleared. */
  recordQuestions: (bankKey: string, asked: number[], missed: number[], mastered: number[]) => void;
  /** Count body movements towards today's goal; returns what was just achieved. */
  addMoves: (moves: number) => MoveEvents;
  setDailyGoal: (goal: number) => void;
  /** Feed one finished battle into auto-level; returns 'up' / 'down' when the level changed. */
  recordBattle: (
    subject: number,
    base: Difficulty,
    firstTryCorrect: number,
    asked: number
  ) => { change: 'up' | 'down' | null; level: Difficulty };
  completeTutorial: () => void;
  saveHouse: (house: Omit<BuiltHouseRecord, 'id' | 'createdAt'>) => void;
  selectOrBuyCar: (carId: string) => { ok: boolean; message: string };
  selectOrBuyOutfit: (outfitId: string) => { ok: boolean; message: string };
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

export const useProgressionStore = create<ProgressionStoreState>((set, get) => {
  const push = (keepalive = false) => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = null;
    const { profileId, data, syncEnabled } = get();
    if (!syncEnabled) return;
    // Offline or signed out: the local copy stays newer and is pushed on the next change/load.
    account.saveState(profileId,data,keepalive&&new TextEncoder().encode(JSON.stringify({profileId,data})).length<60000).catch(()=>{});
  };

  const schedulePush = () => {
    if (!get().syncEnabled) return;
    if (pushTimer) clearTimeout(pushTimer);
    // One D1 write per burst of changes (a whole question, a purchase), not one per answer.
    pushTimer = setTimeout(() => push(), 4000);
  };

  /** Every mutation goes through here: stamp, persist locally at once, sync to the server soon. */
  const commit = (next: ProfileWorldData) => {
    const stamped = { ...next, updatedAt: Date.now() };
    saveProfileData(get().profileId, stamped);
    set({ data: stamped });
    schedulePush();
  };

  return {
    profileId: 'demo',
    data: defaults(),
    syncEnabled: false,
    playedTodayServerMs: 0,

    loadProfile: (profileId, options) => {
      // Finish any pending write for the profile we are leaving.
      if (pushTimer) push();
      const local = loadProfileData(profileId);
      const fresh = local.updatedAt === 0 && local.xp === 0;
      if (fresh && options?.gender) local.selectedOutfit = starterOutfitFor(options.gender);
      const sync = Boolean(options?.sync);
      set({ profileId, data: local, syncEnabled: sync, playedTodayServerMs: 0 });
      if (!sync) return;
      account
        .loadState(profileId)
        .then((res) => {
          if (get().profileId !== profileId) return;
          set({ playedTodayServerMs: res.playedTodayMs || 0 });
          const current = get().data;
          const remote = res.data ? sanitize(res.data) : null;
          if (remote && remote.updatedAt > current.updatedAt) {
            saveProfileData(profileId, remote);
            set({ data: remote });
          } else if (!remote || current.updatedAt > remote.updatedAt) {
            // Progress made on this device (e.g. before sync existed, or offline) goes up.
            if (current.updatedAt > 0 || !remote) push();
          }
        })
        .catch(() => {
          /* offline: keep playing on the local copy */
        });
    },

    flushSync: (keepalive = false) => {
      if (pushTimer) push(keepalive);
    },

    addReward: (career, coins, xp) => {
      const { data } = get();
      commit({
        ...data,
        coins: data.coins + Math.max(0, coins),
        xp: data.xp + Math.max(0, xp),
        careerXp: {
          ...data.careerXp,
          [career]: (data.careerXp[career] || 0) + Math.max(0, xp),
        },
      });
    },

    saveAssessment: (profileId, record) => {
      const state = get();
      if (!state.syncEnabled || state.profileId !== profileId || profileId === 'demo') return false;
      const valid = sanitizeAssessmentHistory([record]) as AssessmentRecord[];
      if (!valid.length) return false;
      if (state.data.assessments.some(item => item.id === record.id)) return true;
      commit({ ...state.data, assessments: sanitizeAssessmentHistory([...valid, ...state.data.assessments]) as AssessmentRecord[] });
      return true;
    },

    removeAssessment: (profileId, id) => {
      const state = get();
      if (!state.syncEnabled || state.profileId !== profileId || profileId === 'demo') return false;
      commit({ ...state.data, assessments: state.data.assessments.filter(item => item.id !== id) });
      return true;
    },

    recordLearningSession: (id, stats) => {
      const { data } = get();
      const journey = applyLearningSession(data.journey, id, stats);
      if (journey.sessions !== data.journey.sessions) commit({ ...data, journey });
    },

    setFocusTopics: (profileId,grade,subject,topics) => {
      const state=get();
      if(state.profileId!==profileId||!Number.isInteger(grade)||grade<1||grade>5||!Number.isInteger(subject)||subject<0||subject>3||!Array.isArray(topics))return false;
      const normalized=normalizeFocusTopics(topics,grade,subject) as string[];
      if(normalized.length!==new Set(topics).size)return false;
      const next={...state.data.focusTopics},key=grade+'-'+subject;
      if(normalized.length)next[key]=normalized;else delete next[key];
      commit({...state.data,focusTopics:next});return true;
    },
    recordAttempt: (topic, isCorrect) => {
      const { data } = get();
      commit({
        ...data,
        learningStats: recordLearningAttempt(data.learningStats, topic, isCorrect),
      });
    },

    recordQuestions: (bankKey, asked, missed, mastered) => {
      if(!isCurrentBankKey(bankKey))return;
      const { data } = get();
      const cleared = new Set(mastered);
      const review = [
        ...missed,
        ...(data.reviewQueue[bankKey] || []).filter((id) => !cleared.has(id) && !missed.includes(id)),
      ].slice(0, REVIEW_PER_BANK);
      const recent = [
        ...asked,
        ...(data.recentIds[bankKey] || []).filter((id) => !asked.includes(id)),
      ].slice(0, RECENT_PER_BANK);
      const keep = (map: Record<string, number[]>, list: number[]) => {
        const next = { ...map };
        delete next[bankKey];
        // Re-inserting moves this bank to the end; the oldest banks drop off first.
        const entries = [...Object.entries(next), [bankKey, list] as [string, number[]]].slice(-MAX_BANKS);
        return Object.fromEntries(entries);
      };
      commit({
        ...data,
        reviewQueue: keep(data.reviewQueue, review),
        recentIds: keep(data.recentIds, recent),
      });
    },

    addMoves: (moves) => {
      const { data } = get();
      const result = applyMoves(data.movement, moves, dayKey(), data.dailyGoal) as {
        movement: MovementRecord;
        events: MoveEvents;
      };
      if (moves > 0 || result.events.goalReached)
        commit({
          ...data,
          movement: result.movement,
          coins: data.coins + result.events.bonusCoins,
        });
      return result.events;
    },

    setDailyGoal: (goal) => {
      if (!DAILY_GOAL_CHOICES.includes(goal)) return;
      commit({ ...get().data, dailyGoal: goal });
    },

    recordBattle: (subject, base, firstTryCorrect, asked) => {
      const { data } = get();
      const result = adaptLevel(data.levels[String(subject)], base, firstTryCorrect, asked) as {
        state: LevelState;
        change: 'up' | 'down' | null;
      };
      commit({ ...data, levels: { ...data.levels, [String(subject)]: result.state } });
      return { change: result.change, level: result.state.level };
    },

    completeTutorial: () => {
      const { data } = get();
      if (!data.tutorialDone) commit({ ...data, tutorialDone: true });
    },

    saveHouse: (house) => {
      const { data } = get();
      const rec: BuiltHouseRecord = {
        ...house,
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        createdAt: Date.now(),
      };
      commit({ ...data, builtHouses: [rec, ...data.builtHouses].slice(0, 12) });
    },

    selectOrBuyCar: (carId) => {
      const { data } = get();
      const item = CAR_CATALOG.find((c) => c.id === carId);
      if (!item) return { ok: false, message: 'Không tìm thấy xe.' };
      if (data.unlockedCars.includes(carId)) {
        commit({ ...data, selectedCar: carId });
        return { ok: true, message: `Đã chọn ${item.name}!` };
      }
      if (data.coins < item.price) {
        return { ok: false, message: `Cần thêm ${item.price - data.coins} xu để mở khóa ${item.name}!` };
      }
      commit({
        ...data,
        coins: data.coins - item.price,
        unlockedCars: [...data.unlockedCars, carId],
        selectedCar: carId,
      });
      return { ok: true, message: `Chúc mừng! Đã mở khóa ${item.name}!` };
    },

    selectOrBuyOutfit: (outfitId) => {
      const { data } = get();
      const item = OUTFIT_CATALOG.find((o) => o.id === outfitId);
      if (!item) return { ok: false, message: 'Không tìm thấy trang phục.' };
      if (data.unlockedOutfits.includes(outfitId)) {
        commit({ ...data, selectedOutfit: outfitId });
        return { ok: true, message: `Đã mặc ${item.name}!` };
      }
      if (data.coins < item.price) {
        return { ok: false, message: `Cần thêm ${item.price - data.coins} xu để mở khóa ${item.name}!` };
      }
      commit({
        ...data,
        coins: data.coins - item.price,
        unlockedOutfits: [...data.unlockedOutfits, outfitId],
        selectedOutfit: outfitId,
      });
      return { ok: true, message: `Chúc mừng! Đã mở khóa ${item.name}!` };
    },
  };
});

// Leaving the page (or locking the phone) must not lose the last few seconds of progress.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') useProgressionStore.getState().flushSync(true);
  });
}

export function getHeroLevel(xp: number): number {
  return Math.floor(Math.max(0, xp) / 100) + 1;
}

export function recordModeAttempt(mission:{topic:string;sourceId?:number;sourceBankKey?:string},subject:number,correct:boolean){
 const store=useProgressionStore.getState();
 store.recordAttempt(mission.sourceBankKey?'s'+subject+':'+mission.topic:mission.topic,correct);
 if(mission.sourceBankKey&&typeof mission.sourceId==='number'&&Number.isSafeInteger(mission.sourceId)){
  const id=mission.sourceId;store.recordQuestions(mission.sourceBankKey,[id],correct?[]:[id],correct?[id]:[]);
 }
}
