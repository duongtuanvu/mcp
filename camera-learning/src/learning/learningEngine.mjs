/**
 * Shared Educational Engine for Monster World 3D.
 * Decouples curriculum content & adaptive tracking from individual 3D game modes.
 */

function uniqueChoices(correctVal, candidates, unit = '') {
  const fmt = (v) => (unit ? `${v} ${unit}` : String(v));
  const correctStr = fmt(correctVal);
  const set = new Set([correctStr]);
  for (const c of candidates) {
    if (set.size >= 4) break;
    if (c > 0 || typeof c === 'string') set.add(fmt(c));
  }
  let fallback = Number(correctVal) || 1;
  while (set.size < 4) {
    fallback += 1;
    set.add(fmt(fallback));
  }
  const arr = Array.from(set).slice(0, 4);
  // Deterministic-friendly shuffle using simple Fisher-Yates
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return { options: arr, correct: arr.indexOf(correctStr) };
}

/**
 * MODE 01 — BUILDER WORLD: 5-step real construction challenges tailored to Grade 1-5.
 */
export function generateBuilderMissions(grade = 3, difficulty = 'medium') {
  const g = Math.min(5, Math.max(1, Number(grade) || 3));
  const mult = difficulty === 'very-hard' ? 2 : difficulty === 'hard' ? 1.5 : 1;

  // Stage 1: Foundation (Nền móng)
  const w1 = Math.round((g <= 2 ? 4 : g === 3 ? 6 : 8) * (mult >= 2 ? 1.5 : 1));
  const h1 = Math.round((g <= 2 ? 3 : g === 3 ? 4 : 5) * (mult >= 2 ? 1.2 : 1));
  let s1;
  if (g === 1) {
    const ans = w1 + h1;
    const ch = uniqueChoices(ans, [ans - 1, ans + 1, ans + 2], 'viên đá');
    s1 = {
      id: 'foundation',
      stageTitle: 'Bước 1: Đặt nền móng',
      topic: 'arithmetic',
      prompt: `Đặt nền móng cần ${w1} viên đá hàng ngang và ${h1} viên đá hàng dọc. Tổng cộng cần bao nhiêu viên đá?`,
      ...ch,
      explanation: `${w1} + ${h1} = ${ans} viên đá để tạo nền móng vững chắc!`,
    };
  } else if (g <= 3) {
    const ans = (w1 + h1) * 2;
    const ch = uniqueChoices(ans, [w1 + h1, ans + 2, ans - 2], 'm');
    s1 = {
      id: 'foundation',
      stageTitle: 'Bước 1: Đo chu vi nền móng',
      topic: 'geometry',
      prompt: `Nền nhà hình chữ nhật dài ${w1}m, rộng ${h1}m. Chu vi hàng rào nền móng là bao nhiêu mét?`,
      ...ch,
      explanation: `Chu vi hình chữ nhật = (${w1} + ${h1}) × 2 = ${ans}m.`,
    };
  } else {
    const ans = w1 * h1;
    const ch = uniqueChoices(ans, [(w1 + h1) * 2, ans + w1, ans - h1], 'm²');
    s1 = {
      id: 'foundation',
      stageTitle: 'Bước 1: Tính diện tích nền móng',
      topic: 'geometry',
      prompt: `Khu đất hình chữ nhật dài ${w1}m, rộng ${h1}m. Diện tích nền nhà là bao nhiêu m²?`,
      ...ch,
      explanation: `Diện tích hình chữ nhật = ${w1} × ${h1} = ${ans} m².`,
    };
  }

  // Stage 2: Walls (Xây tường gạch)
  const wallLen = g <= 2 ? 6 : g === 3 ? 8 : 12;
  const brickLen = g <= 3 ? 1 : 2;
  const bricksNeeded = Math.round(wallLen / brickLen);
  const ch2 = uniqueChoices(bricksNeeded, [bricksNeeded - 1, bricksNeeded + 2, bricksNeeded + 1], 'khối gạch');
  const s2 = {
    id: 'walls',
    stageTitle: 'Bước 2: Xây tường gạch',
    topic: 'measurement',
    prompt: `Muốn xây bức tường dài ${wallLen}m, mỗi khối gạch dài ${brickLen}m. Kiến trúc sư cần đặt đúng mấy khối gạch?`,
    ...ch2,
    explanation: `${wallLen}m ÷ ${brickLen}m = ${bricksNeeded} khối gạch vừa khít bức tường!`,
  };

  // Stage 3: Doors & Windows (Lắp cửa & cửa sổ)
  const windowsPerWall = g <= 2 ? 2 : 3;
  const wallsCount = g === 1 ? 2 : g <= 3 ? 3 : 4;
  const totalWindows = windowsPerWall * wallsCount;
  const ch3 = uniqueChoices(totalWindows, [totalWindows - 1, totalWindows + 2, windowsPerWall + wallsCount], 'ô cửa');
  const s3 = {
    id: 'doors',
    stageTitle: 'Bước 3: Lắp cửa chính & cửa sổ',
    topic: 'arithmetic',
    prompt: `Ngôi nhà có ${wallsCount} mặt tường, mỗi mặt lắp ${windowsPerWall} ô cửa sổ. Tổng cộng cần bao nhiêu ô cửa?`,
    ...ch3,
    explanation: `${wallsCount} × ${windowsPerWall} = ${totalWindows} ô cửa sáng đẹp!`,
  };

  // Stage 4: Roof (Lợp mái nhà)
  const roofTiles = g <= 2 ? 10 : g === 3 ? 15 : 24;
  const pricePerTile = g === 1 ? 1 : g === 2 ? 2 : g === 3 ? 3 : 5;
  const roofCost = roofTiles * pricePerTile;
  const ch4 =
    g === 1
      ? uniqueChoices(roofTiles, [roofTiles - 2, roofTiles + 2, roofTiles + 4], 'tấm ngói')
      : uniqueChoices(roofCost, [roofCost + pricePerTile, roofCost - pricePerTile, roofTiles + pricePerTile], 'xu');
  const s4 = {
    id: 'roof',
    stageTitle: 'Bước 4: Lợp mái nhà',
    topic: 'geometry',
    prompt:
      g === 1
        ? `Mái nhà hình tam giác cần 6 tấm ngói bên trái và 4 tấm ngói bên phải. Tổng cộng cần mấy tấm ngói?`
        : `Lợp mái cần ${roofTiles} tấm ngói, mỗi tấm giá ${pricePerTile} xu. Cần trả bao nhiêu xu vật liệu?`,
    ...ch4,
    explanation:
      g === 1
        ? `6 + 4 = 10 tấm ngói cho mái nhà thật chắc chắn!`
        : `${roofTiles} × ${pricePerTile} = ${roofCost} xu vật liệu mái nhà!`,
  };

  // Stage 5: Paint & Garden (Sơn tường & Trồng cây sân vườn)
  const trees = g <= 2 ? 5 : 8;
  const planted = g <= 2 ? 2 : 3;
  const remain = trees - planted;
  const ch5 = uniqueChoices(remain, [trees + planted, remain + 1, Math.max(1, remain - 1)], 'cây xanh');
  const s5 = {
    id: 'garden',
    stageTitle: 'Bước 5: Trang trí sân vườn',
    topic: 'logic',
    prompt: `Bản thiết kế sân vườn cần ${trees} cây xanh. Bé đã trồng ${planted} cây, cần trồng thêm mấy cây nữa để hoàn thiện?`,
    ...ch5,
    explanation: `${trees} - ${planted} = ${remain} cây xanh nữa là hoàn thành ngôi nhà mơ ước!`,
  };

  return [s1, s2, s3, s4, s5];
}

/**
 * MODE 02 — DANCE STUDIO: Real MediaPipe Body Pose Routine + Mid-Dance English Quiz.
 */
export const DANCE_MOVES = Object.freeze([
  {
    id: 'left_up',
    poseKey: 'LEFT_ARM_UP',
    english: 'RAISE LEFT HAND!',
    vietnamese: 'Giơ tay trái lên cao!',
    bodyPart: 'Left Hand / Arm',
    emoji: '🙋‍♂️',
    direction: 'Trái (Left)',
  },
  {
    id: 'right_up',
    poseKey: 'RIGHT_ARM_UP',
    english: 'RAISE RIGHT HAND!',
    vietnamese: 'Giơ tay phải lên cao!',
    bodyPart: 'Right Hand / Arm',
    emoji: '🙋‍♀️',
    direction: 'Phải (Right)',
  },
  {
    id: 'both_up',
    poseKey: 'HANDS_UP',
    english: 'BOTH HANDS UP!',
    vietnamese: 'Giơ cả hai tay lên trời!',
    bodyPart: 'Both Arms',
    emoji: '🙌',
    direction: 'Trên cao (Up)',
  },
  {
    id: 'clap',
    poseKey: 'CLAP',
    english: 'CLAP YOUR HANDS!',
    vietnamese: 'Vỗ hai tay trước ngực!',
    bodyPart: 'Hands',
    emoji: '👏',
    direction: 'Giữa (Center)',
  },
  {
    id: 'lean_left',
    poseKey: 'LEAN_LEFT',
    english: 'LEAN TO THE LEFT!',
    vietnamese: 'Nghiêng người sang bên trái!',
    bodyPart: 'Shoulders & Torso',
    emoji: '↙️',
    direction: 'Nghiêng trái',
  },
  {
    id: 'lean_right',
    poseKey: 'LEAN_RIGHT',
    english: 'LEAN TO THE RIGHT!',
    vietnamese: 'Nghiêng người sang bên phải!',
    bodyPart: 'Shoulders & Torso',
    emoji: '↘️',
    direction: 'Nghiêng phải',
  },
  {
    id: 'power_punch',
    poseKey: 'PUNCH',
    english: 'POWER PUNCH FORWARD!',
    vietnamese: 'Đấm mạnh về phía trước!',
    bodyPart: 'Fist & Arm',
    emoji: '🥊',
    direction: 'Phía trước (Forward)',
  },
]);

export function generateDanceQuiz(grade = 3) {
  const bank = [
    {
      prompt: 'Từ tiếng Anh "CLAP YOUR HANDS" nghĩa là gì?',
      options: ['Vỗ tay nào!', 'Ngồi xuống!', 'Nhắm mắt lại!', 'Chạy vòng tròn!'],
      correct: 0,
      explanation: '"Clap your hands" có nghĩa là vỗ tay!',
    },
    {
      prompt: 'Trong tiếng Anh, "LEFT HAND" chỉ bộ phận nào?',
      options: ['Bàn chân phải', 'Bàn tay trái', 'Đôi mắt', 'Cái đầu'],
      correct: 1,
      explanation: '"Left" = bên trái, "Hand" = bàn tay → Bàn tay trái!',
    },
    {
      prompt: 'Khi bài hát hô "BOTH HANDS UP!", bé sẽ làm gì?',
      options: ['Ngồi yên', 'Giơ 1 chân', 'Giơ cả hai tay lên cao', 'Quay lưng lại'],
      correct: 2,
      explanation: '"Both hands up" = Giơ cả hai tay lên cao!',
    },
    {
      prompt: 'Từ "LEAN RIGHT" có nghĩa là gì?',
      options: ['Nhảy lên cao', 'Cúi đầu xuống', 'Vỗ tay', 'Nghiêng người sang phải'],
      correct: 3,
      explanation: '"Lean right" = Nghiêng người sang bên phải!',
    },
  ];
  return bank[(Math.max(1, Number(grade) || 3) - 1) % bank.length];
}

export function generateDanceRoutine(grade = 3, difficulty = 'medium') {
  const count = difficulty === 'very-hard' ? 8 : difficulty === 'hard' ? 7 : 6;
  const tempoBpm = difficulty === 'very-hard' ? 124 : difficulty === 'hard' ? 112 : 98;
  const pool = grade <= 2 ? DANCE_MOVES.slice(0, 4) : DANCE_MOVES;
  const steps = [];
  for (let i = 0; i < count; i++) {
    const move = pool[(i * 2 + (i % 3)) % pool.length];
    steps.push({ ...move, beatNumber: i + 1 });
  }
  return { tempoBpm, steps };
}

/**
 * MODE 03 — DRIVING CITY: 3D Delivery & Road-Safety Math Missions.
 */
export function generateDrivingMissions(grade = 3, difficulty = 'medium') {
  const g = Math.min(5, Math.max(1, Number(grade) || 3));
  const mult = difficulty === 'very-hard' ? 2 : 1;

  // Mission 1: Bakery Delivery (Arithmetic)
  const boxesA = (g <= 2 ? 3 : 5) * mult;
  const boxesB = (g <= 2 ? 4 : 6) * mult;
  const totalBoxes = boxesA + boxesB;
  const ch1 = uniqueChoices(totalBoxes, [totalBoxes - 1, totalBoxes + 2, Math.abs(boxesA - boxesB) + 1], 'hộp bánh');

  // Mission 2: School Zone Road Sign & Safety (Traffic Rules + Direction)
  const signOptions = [
    'Giảm tốc độ, nhường đường cho học sinh',
    'Tăng tốc chạy thật nhanh qua ngã tư',
    'Bấm còi liên tục và vượt đèn đỏ',
    'Đỗ xe ngay giữa lòng đường',
  ];

  // Mission 3: Hospital Express Distance Math
  const dist1 = g <= 2 ? 4 : g === 3 ? 6 : 12;
  const dist2 = g <= 2 ? 3 : g === 3 ? 5 : 8;
  const ans3 = g >= 4 ? dist1 * 2 + dist2 : dist1 + dist2;
  const ch3 = uniqueChoices(ans3, [ans3 + 2, ans3 - 1, dist1 + dist2 + 4], 'km');

  return [
    {
      id: 'bakery',
      stopName: 'Tiệm Bánh Ngọt',
      stopEmoji: '🧁',
      targetPos: { x: -16, z: -14 },
      directionHint: 'Rẽ TRÁI tới Tiệm Bánh Ngọt (cột sáng vàng)',
      topic: 'arithmetic',
      prompt: `Tiệm Bánh đặt giao ${boxesA} hộp bánh dâu và ${boxesB} hộp bánh socola. Tổng cộng xe cần giao mấy hộp bánh?`,
      ...ch1,
      explanation: `${boxesA} + ${boxesB} = ${totalBoxes} hộp bánh thơm ngon đã giao thành công!`,
    },
    {
      id: 'school',
      stopName: 'Trường Học 3D',
      stopEmoji: '🏫',
      targetPos: { x: 16, z: -14 },
      directionHint: 'Đi thẳng rồi rẽ PHẢI tới Trường Học 3D (cột sáng xanh)',
      topic: 'road_safety',
      prompt: 'Khi thấy biển báo "Khu vực trường học" và đèn vàng nhấp nháy, tài xế nhí cần làm gì?',
      options: signOptions,
      correct: 0,
      explanation: 'Luôn giảm tốc độ, quan sát kỹ và nhường đường cho học sinh qua đường!',
    },
    {
      id: 'hospital',
      stopName: 'Bệnh Viện Thành Phố',
      stopEmoji: '🏥',
      targetPos: { x: 16, z: 14 },
      directionHint: 'Quay xuống góc dưới bên PHẢI tới Bệnh Viện (cột sáng đỏ)',
      topic: 'measurement',
      prompt:
        g >= 4
          ? `Xe cứu trợ đi 2 chặng dài ${dist1}km mỗi chặng, rồi đi thêm ${dist2}km tới Bệnh Viện. Tổng quãng đường là bao nhiêu km?`
          : `Xe đi ${dist1}km qua Quảng Trường, rồi đi thêm ${dist2}km tới Bệnh Viện. Tổng quãng đường là bao nhiêu km?`,
      ...ch3,
      explanation:
        g >= 4
          ? `(${dist1} × 2) + ${dist2} = ${ans3} km — giao hàng y tế đúng giờ!`
          : `${dist1} + ${dist2} = ${ans3} km — giao hàng y tế đúng giờ!`,
    },
  ];
}

/**
 * Adaptive Learning Tracker — tracks topic accuracy & identifies weak spots.
 */
export function recordLearningAttempt(stats, topic, isCorrect) {
  const prev = stats?.[topic] || { correct: 0, total: 0 };
  return {
    ...(stats || {}),
    [topic]: {
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    },
  };
}

export function getWeakestTopic(stats) {
  if (!stats || typeof stats !== 'object') return null;
  let weakest = null;
  let lowestRate = 1.01;
  for (const [topic, rec] of Object.entries(stats)) {
    if (!rec || !rec.total) continue;
    const rate = rec.correct / rec.total;
    if (rate < lowestRate) {
      lowestRate = rate;
      weakest = { topic, accuracy: Math.round(rate * 100), total: rec.total };
    }
  }
  return weakest;
}
