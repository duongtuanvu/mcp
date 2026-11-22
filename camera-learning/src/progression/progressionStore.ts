import { create } from 'zustand';
import { recordLearningAttempt } from '../learning/learningEngine.mjs';
import type { LearningStatsMap } from '../learning/types';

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
  { id: 'classic', name: 'Anh Hùng Xanh', emoji: '🦸', suitColor: 0x3742fa, capeColor: 0xff4757, price: 0 },
  { id: 'gold', name: 'Ngôi Sao Vàng', emoji: '🌟', suitColor: 0xff9f1a, capeColor: 0x8e44ad, price: 60 },
  { id: 'cyber', name: 'Chiến Binh Neon', emoji: '🤖', suitColor: 0x00d2d3, capeColor: 0xff52b9, price: 120 },
  { id: 'emerald', name: 'Hiệp Sĩ Rừng Xanh', emoji: '🍀', suitColor: 0x2ed573, capeColor: 0xffd32a, price: 160 },
];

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
  };
  learningStats: LearningStatsMap;
}

const DEFAULT_DATA: ProfileWorldData = {
  coins: 40,
  xp: 0,
  selectedOutfit: 'classic',
  unlockedOutfits: ['classic'],
  selectedCar: 'starter',
  unlockedCars: ['starter'],
  builtHouses: [],
  careerXp: { builder: 0, dance: 0, driving: 0, arena: 0 },
  learningStats: {},
};

function storageKey(profileId: string) {
  return 'monster-world-3d-v1:' + (profileId || 'demo');
}

function loadProfileData(profileId: string): ProfileWorldData {
  try {
    const raw = window.localStorage.getItem(storageKey(profileId));
    if (!raw) return { ...DEFAULT_DATA, careerXp: { ...DEFAULT_DATA.careerXp }, builtHouses: [], learningStats: {} };
    const parsed = JSON.parse(raw) as Partial<ProfileWorldData>;
    return {
      coins: typeof parsed.coins === 'number' ? parsed.coins : DEFAULT_DATA.coins,
      xp: typeof parsed.xp === 'number' ? parsed.xp : 0,
      selectedOutfit: parsed.selectedOutfit || 'classic',
      unlockedOutfits: Array.isArray(parsed.unlockedOutfits) && parsed.unlockedOutfits.length ? parsed.unlockedOutfits : ['classic'],
      selectedCar: parsed.selectedCar || 'starter',
      unlockedCars: Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length ? parsed.unlockedCars : ['starter'],
      builtHouses: Array.isArray(parsed.builtHouses) ? parsed.builtHouses : [],
      careerXp: {
        builder: parsed.careerXp?.builder || 0,
        dance: parsed.careerXp?.dance || 0,
        driving: parsed.careerXp?.driving || 0,
        arena: parsed.careerXp?.arena || 0,
      },
      learningStats: parsed.learningStats && typeof parsed.learningStats === 'object' ? parsed.learningStats : {},
    };
  } catch {
    return { ...DEFAULT_DATA, careerXp: { ...DEFAULT_DATA.careerXp }, builtHouses: [], learningStats: {} };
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
  loadProfile: (profileId: string) => void;
  addReward: (career: keyof ProfileWorldData['careerXp'], coins: number, xp: number) => void;
  recordAttempt: (topic: string, isCorrect: boolean) => void;
  saveHouse: (house: Omit<BuiltHouseRecord, 'id' | 'createdAt'>) => void;
  selectOrBuyCar: (carId: string) => { ok: boolean; message: string };
  selectOrBuyOutfit: (outfitId: string) => { ok: boolean; message: string };
}

export const useProgressionStore = create<ProgressionStoreState>((set, get) => ({
  profileId: 'demo',
  data: DEFAULT_DATA,

  loadProfile: (profileId: string) => {
    const loaded = loadProfileData(profileId);
    set({ profileId, data: loaded });
  },

  addReward: (career, coins, xp) => {
    const { profileId, data } = get();
    const next: ProfileWorldData = {
      ...data,
      coins: data.coins + Math.max(0, coins),
      xp: data.xp + Math.max(0, xp),
      careerXp: {
        ...data.careerXp,
        [career]: (data.careerXp[career] || 0) + Math.max(0, xp),
      },
    };
    saveProfileData(profileId, next);
    set({ data: next });
  },

  recordAttempt: (topic, isCorrect) => {
    const { profileId, data } = get();
    const next: ProfileWorldData = {
      ...data,
      learningStats: recordLearningAttempt(data.learningStats, topic, isCorrect),
    };
    saveProfileData(profileId, next);
    set({ data: next });
  },

  saveHouse: (house) => {
    const { profileId, data } = get();
    const rec: BuiltHouseRecord = {
      ...house,
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      createdAt: Date.now(),
    };
    const next: ProfileWorldData = {
      ...data,
      builtHouses: [rec, ...data.builtHouses].slice(0, 12),
    };
    saveProfileData(profileId, next);
    set({ data: next });
  },

  selectOrBuyCar: (carId) => {
    const { profileId, data } = get();
    const item = CAR_CATALOG.find((c) => c.id === carId);
    if (!item) return { ok: false, message: 'Không tìm thấy xe.' };
    if (data.unlockedCars.includes(carId)) {
      const next = { ...data, selectedCar: carId };
      saveProfileData(profileId, next);
      set({ data: next });
      return { ok: true, message: `Đã chọn ${item.name}!` };
    }
    if (data.coins < item.price) {
      return { ok: false, message: `Cần thêm ${item.price - data.coins} xu để mở khóa ${item.name}!` };
    }
    const next: ProfileWorldData = {
      ...data,
      coins: data.coins - item.price,
      unlockedCars: [...data.unlockedCars, carId],
      selectedCar: carId,
    };
    saveProfileData(profileId, next);
    set({ data: next });
    return { ok: true, message: `Chúc mừng! Đã mở khóa ${item.name}!` };
  },

  selectOrBuyOutfit: (outfitId) => {
    const { profileId, data } = get();
    const item = OUTFIT_CATALOG.find((o) => o.id === outfitId);
    if (!item) return { ok: false, message: 'Không tìm thấy trang phục.' };
    if (data.unlockedOutfits.includes(outfitId)) {
      const next = { ...data, selectedOutfit: outfitId };
      saveProfileData(profileId, next);
      set({ data: next });
      return { ok: true, message: `Đã mặc ${item.name}!` };
    }
    if (data.coins < item.price) {
      return { ok: false, message: `Cần thêm ${item.price - data.coins} xu để mở khóa ${item.name}!` };
    }
    const next: ProfileWorldData = {
      ...data,
      coins: data.coins - item.price,
      unlockedOutfits: [...data.unlockedOutfits, outfitId],
      selectedOutfit: outfitId,
    };
    saveProfileData(profileId, next);
    set({ data: next });
    return { ok: true, message: `Chúc mừng! Đã mở khóa ${item.name}!` };
  },
}));

export function getHeroLevel(xp: number): number {
  return Math.floor(Math.max(0, xp) / 100) + 1;
}
