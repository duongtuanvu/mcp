export type SkillId = 'fire' | 'ice' | 'thunder';

export interface ElementalSkill {
  id: SkillId;
  name: string;
  icon: string;
  color: number;
  accentColor: number;
  desc: string;
}

export interface WorldTheme {
  grade: number;
  worldName: string;
  worldEmoji: string;
  badgeColor: string;
  storyIntro: string;
  bossName: string;
  bossEmoji: string;
  bossStyle: 'slime' | 'octo' | 'dragon' | 'golem' | 'cosmic';
  bossTaunts: string[];
  bossHurtLines: string[];
  bossLastHpLine: string;
  skyColor: number;
  fogColor: number;
  grassColor: number;
  arenaColor: number;
  rockColor: number;
  runeColor: number;
  bossPrimary: number;
  bossSecondary: number;
  bossAccent: number;
  crystalColors: [number, number, number, number];
  treeColor: number;
  planetColor: number;
}

export const ELEMENTAL_SKILLS: ElementalSkill[] = [
  {
    id: 'fire',
    name: 'Cầu Lửa Rồng',
    icon: '🔥',
    color: 0xff6b35,
    accentColor: 0xffd32a,
    desc: 'Phóng cầu lửa rực cháy!',
  },
  {
    id: 'ice',
    name: 'Bão Băng Pha Lê',
    icon: '❄️',
    color: 0x00f2fe,
    accentColor: 0xa8e6ff,
    desc: 'Đóng băng quái vật bằng pha lê!',
  },
  {
    id: 'thunder',
    name: 'Sấm Sét Ngân Hà',
    icon: '⚡',
    color: 0xffd32a,
    accentColor: 0xc56cf0,
    desc: 'Tia sét siêu tốc cực mạnh!',
  },
];

export const WORLDS: Record<number, WorldTheme> = {
  1: {
    grade: 1,
    worldName: 'Đảo Rừng Kẹo Ngọt',
    worldEmoji: '🍬',
    badgeColor: '#ff7eb3',
    storyIntro: 'Vua Slime Kẹo đã giấu rương sao trong Rừng Kẹo! Bé hãy giải đố để lấy lại kho báu nhé!',
    bossName: 'Vua Slime Kẹo Tím',
    bossEmoji: '👾',
    bossStyle: 'slime',
    bossTaunts: ['Hehe, kẹo này ngon quá! Thử lại nhé! 🍬', 'Ôi chưa đúng rồi, cố lên bạn nhỏ! 😜'],
    bossHurtLines: ['Ái chà! Bạn nhỏ giỏi quá! 😵', 'Úi da! Rung hết cả thạch rồi! 🍮', 'Đỉnh quá đi mất! 🌟'],
    bossLastHpLine: 'Huhu chỉ còn 1 tim thôi! Đừng bắn nữa mà! 🥺',
    skyColor: 0x261d63,
    fogColor: 0x2f2475,
    grassColor: 0x4cd137,
    arenaColor: 0x574b90,
    rockColor: 0x7158e2,
    runeColor: 0xffd32a,
    bossPrimary: 0x9c88ff,
    bossSecondary: 0xfd79a8,
    bossAccent: 0xffd32a,
    crystalColors: [0xff9ff3, 0xfeca57, 0x48dbfb, 0x1dd1a1],
    treeColor: 0xff9ff3,
    planetColor: 0xffd32a,
  },
  2: {
    grade: 2,
    worldName: 'Vịnh San Hô Pha Lê',
    worldEmoji: '🌊',
    badgeColor: '#00d2d3',
    storyIntro: 'Thuyền trưởng Bạch Tuộc đang giữ Rương Ngọc Trai dưới Vịnh San Hô! Cùng khám phá nào!',
    bossName: 'Thuyền Trưởng Bạch Tuộc',
    bossEmoji: '🐙',
    bossStyle: 'octo',
    bossTaunts: ['À ha! Sóng biển đánh lạc hướng rồi! 🌊', 'Thử tính kỹ lại nào thủy thủ nhí! ⚓'],
    bossHurtLines: ['Ối! Mực bắn tung tóe rồi! 🐙', 'Thủy thủ nhí này siêu thật! 🌊', 'Tàu của ta rung lắc quá! ⚓'],
    bossLastHpLine: 'Kho báu ngọc trai sắp thuộc về con rồi! 💎',
    skyColor: 0x0b2545,
    fogColor: 0x133c55,
    grassColor: 0x1dd1a1,
    arenaColor: 0x227093,
    rockColor: 0x1e3799,
    runeColor: 0x00f2fe,
    bossPrimary: 0xff6b81,
    bossSecondary: 0xff9ff3,
    bossAccent: 0x00d2d3,
    crystalColors: [0x00f2fe, 0x48dbfb, 0xff9ff3, 0x1dd1a1],
    treeColor: 0x00d2d3,
    planetColor: 0x70a1ff,
  },
  3: {
    grade: 3,
    worldName: 'Đỉnh Núi Lửa Rồng Thiêng',
    worldEmoji: '🌋',
    badgeColor: '#ff7f50',
    storyIntro: 'Rồng Lửa Tí Hon thách đấu trí tuệ trên Đỉnh Núi Lửa! Tung tuyệt chiêu đánh bại nó nào!',
    bossName: 'Rồng Lửa Tí Hon',
    bossEmoji: '🐉',
    bossStyle: 'dragon',
    bossTaunts: ['Khè khè! Hơi nóng làm con rối rồi sao? 🔥', 'Thử lại đi hiệp sĩ nhí! 🐉'],
    bossHurtLines: ['Gào! Đòn đánh uy lực quá! 🔥', 'Ái! Vảy rồng của ta nóng rực lên rồi! 💥', 'Hiệp sĩ Lớp 3 lợi hại thật! ⚔️'],
    bossLastHpLine: 'KHÔNG! Đòn cuối cùng sẽ hạ gục ta mất! 🌋',
    skyColor: 0x2c1138,
    fogColor: 0x42183a,
    grassColor: 0xe67e22,
    arenaColor: 0x4b2c4e,
    rockColor: 0x6f1e51,
    runeColor: 0xff9f1a,
    bossPrimary: 0xe84118,
    bossSecondary: 0xfbc531,
    bossAccent: 0xff9f1a,
    crystalColors: [0xff6b35, 0xffd32a, 0xff4757, 0xf368e0],
    treeColor: 0xff7f50,
    planetColor: 0xff6348,
  },
  4: {
    grade: 4,
    worldName: 'Thành Trì Băng Giá',
    worldEmoji: '❄️',
    badgeColor: '#54a0ff',
    storyIntro: 'Golem Pha Lê đang đóng băng kho báu tri thức! Hãy phá tan lớp băng bằng trí tuệ Lớp 4!',
    bossName: 'Golem Băng Pha Lê',
    bossEmoji: '🧊',
    bossStyle: 'golem',
    bossTaunts: ['Băng giá chưa tan đâu! Suy nghĩ kỹ nhé! ❄️', 'Lạnh quá hay sao mà chọn nhầm thế? 🧊'],
    bossHurtLines: ['RẮC! Giáp pha lê nứt rồi! ❄️', 'Sức mạnh tri thức thật ấm áp! ✨', 'Ngươi làm tan chảy băng giá rồi! 💎'],
    bossLastHpLine: 'Lõi pha lê chỉ còn 1 nấc! Cẩn thận đó! ⚡',
    skyColor: 0x101d42,
    fogColor: 0x192a56,
    grassColor: 0x74b9ff,
    arenaColor: 0x273c75,
    rockColor: 0x40739e,
    runeColor: 0x7ef9ff,
    bossPrimary: 0x00a8ff,
    bossSecondary: 0x9c88ff,
    bossAccent: 0x7ef9ff,
    crystalColors: [0x7ef9ff, 0x74b9ff, 0xa29bfe, 0xffffff],
    treeColor: 0x81ecec,
    planetColor: 0xa29bfe,
  },
  5: {
    grade: 5,
    worldName: 'Đấu Trường Ngân Hà',
    worldEmoji: '🚀',
    badgeColor: '#a55eea',
    storyIntro: 'Đại Đế Vũ Trụ đã khóa Cổng Ngân Hà! Chỉ có Chiến Binh Lớp 5 mới đủ bản lĩnh mở khóa!',
    bossName: 'Đại Đế Vũ Trụ',
    bossEmoji: '👽',
    bossStyle: 'cosmic',
    bossTaunts: ['Trọng lực vũ trụ làm chệch hướng rồi! 🪐', 'Hãy tính toán chuẩn xác như phi hành gia! 🚀'],
    bossHurtLines: ['Cảnh báo! Khiên năng lượng bị xuyên thủng! ⚡', 'Trí tuệ vượt chuẩn thiên hà! 🌌', 'Hệ thống phòng thủ đang quá tải! 💥'],
    bossLastHpLine: 'Cổng Ngân Hà sắp mở ra rồi! Tung đòn quyết định đi! 🚀',
    skyColor: 0x0e0b2e,
    fogColor: 0x18124a,
    grassColor: 0x5f27cd,
    arenaColor: 0x2c2266,
    rockColor: 0x341f97,
    runeColor: 0x00f2fe,
    bossPrimary: 0x8e44ad,
    bossSecondary: 0x00f2fe,
    bossAccent: 0xffd32a,
    crystalColors: [0x00f2fe, 0xff52b9, 0xffd32a, 0xa55eea],
    treeColor: 0x5f27cd,
    planetColor: 0xffbe76,
  },
};

export function getWorldForGrade(grade: number): WorldTheme {
  return WORLDS[grade] || WORLDS[3];
}
