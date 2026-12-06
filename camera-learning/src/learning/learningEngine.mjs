import {chooseQuestions,shuffleOptions} from '../game/rules.mjs';
/**
 * Shared Educational Engine for Monster World 3D.
 * Decouples curriculum content & adaptive tracking from individual 3D game modes.
 *
 * Every generator takes an optional `rand` (defaults to Math.random). Numbers and question picks
 * are drawn fresh for each game so a child has to work the answer out instead of remembering the
 * previous session; tests pass a seeded `rand` for reproducible output.
 */
const int = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function uniqueChoices(correctVal, candidates, unit = '', rand = Math.random) {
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
  const arr = shuffle(Array.from(set).slice(0, 4), rand);
  return { options: arr, correct: arr.indexOf(correctStr) };
}

/** Shuffle a fixed-text multiple choice item so its correct letter changes every time. */
function shuffledItem(item, rand) {
  const order = shuffle([0, 1, 2, 3], rand);
  return {
    ...item,
    options: order.map((i) => item.options[i]),
    correct: order.indexOf(item.correct),
  };
}

/**
 * MODE 01 — BUILDER WORLD: 5-step real construction challenges tailored to Grade 1-5.
 */
function focusedMission(mission,q){
 return q?{...mission,topic:q.topic||q.category,prompt:q.text,options:q.options,correct:q.correct,explanation:q.explanation,visual:q.visual,sourceId:q.id,sourceBankKey:q.sourceBankKey}:{...mission,visual:undefined,sourceId:undefined,sourceBankKey:undefined};
}
function focusMissions(missions,questions,rand){
 const count=missions.filter(m=>m.topic!=='road_safety').length;
 const picked=chooseQuestions((questions||[]).filter(q=>q.subject===0&&q.topic),count,rand,{mentalOnly:true}).map(q=>shuffleOptions(q,rand));let i=0;
 return missions.map(m=>focusedMission(m,m.topic==='road_safety'?undefined:picked[i++]));
}
export function generateBuilderMissions(grade = 3, difficulty = 'medium', rand = Math.random, focusQuestions=[]) {
  const g = Math.min(5, Math.max(1, Number(grade) || 3));
  const tough = difficulty === 'very-hard' ? 2 : difficulty === 'hard' ? 1 : 0;

  // Stage 1: Foundation (Nền móng)
  const w1 =
    g <= 2 ? int(rand, 4, 6 + tough) : g === 3 ? int(rand, 6, 9 + tough) : int(rand, 7, 12 + tough * 2);
  const h1 = g <= 2 ? int(rand, 2, 3) : g === 3 ? int(rand, 3, 5) : int(rand, 4, 6 + tough);
  let s1;
  if (g === 1) {
    const ans = w1 + h1;
    const ch = uniqueChoices(ans, [ans - 1, ans + 1, ans + 2], 'viên đá', rand);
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
    const ch = uniqueChoices(ans, [w1 + h1, ans + 2, ans - 2, w1 * h1], 'm', rand);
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
    const ch = uniqueChoices(ans, [(w1 + h1) * 2, ans + w1, ans - h1], 'm²', rand);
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
  const brickLen = g === 1 ? 1 : g === 2 ? 2 : int(rand, 2, g >= 4 ? 4 : 3);
  const bricksNeeded = g === 1 ? int(rand, 4, 9) : int(rand, 3, 6 + (g >= 4 ? 3 : 0) + tough);
  const wallLen = bricksNeeded * brickLen;
  const ch2 = uniqueChoices(
    bricksNeeded,
    [bricksNeeded - 1, bricksNeeded + 1, bricksNeeded + 2, wallLen],
    'khối gạch',
    rand
  );
  const s2 = {
    id: 'walls',
    stageTitle: 'Bước 2: Xây tường gạch',
    topic: 'measurement',
    prompt: `Muốn xây bức tường dài ${wallLen}m, mỗi khối gạch dài ${brickLen}m. Kiến trúc sư cần đặt đúng mấy khối gạch?`,
    ...ch2,
    explanation: `${wallLen}m ÷ ${brickLen}m = ${bricksNeeded} khối gạch vừa khít bức tường!`,
  };

  // Stage 3: Doors & Windows (Lắp cửa & cửa sổ)
  const windowsPerWall = g === 1 ? int(rand, 1, 3) : int(rand, 2, 4 + (g >= 4 ? 2 : 0));
  const wallsCount = g === 1 ? 2 : g <= 3 ? int(rand, 3, 4) : int(rand, 4, 6 + tough);
  const totalWindows = windowsPerWall * wallsCount;
  const ch3 = uniqueChoices(
    totalWindows,
    [totalWindows - 1, totalWindows + 2, windowsPerWall + wallsCount, totalWindows + wallsCount],
    'ô cửa',
    rand
  );
  const s3 = {
    id: 'doors',
    stageTitle: 'Bước 3: Lắp cửa chính & cửa sổ',
    topic: 'arithmetic',
    prompt: `Ngôi nhà có ${wallsCount} mặt tường, mỗi mặt lắp ${windowsPerWall} ô cửa sổ. Tổng cộng cần bao nhiêu ô cửa?`,
    ...ch3,
    explanation:
      g === 1
        ? `${windowsPerWall} + ${windowsPerWall} = ${totalWindows} ô cửa sáng đẹp!`
        : `${wallsCount} × ${windowsPerWall} = ${totalWindows} ô cửa sáng đẹp!`,
  };

  // Stage 4: Roof (Lợp mái nhà)
  let s4;
  if (g === 1) {
    const left = int(rand, 3, 6),
      right = int(rand, 2, 4);
    const tiles = left + right;
    s4 = {
      id: 'roof',
      stageTitle: 'Bước 4: Lợp mái nhà',
      topic: 'arithmetic',
      prompt: `Mái nhà cần ${left} tấm ngói bên trái và ${right} tấm ngói bên phải. Tổng cộng cần mấy tấm ngói?`,
      ...uniqueChoices(tiles, [tiles - 2, tiles + 2, tiles + 1, tiles - 1], 'tấm ngói', rand),
      explanation: `${left} + ${right} = ${tiles} tấm ngói cho mái nhà thật chắc chắn!`,
    };
  } else {
    const roofTiles =
      g === 2 ? int(rand, 5, 10) : g === 3 ? int(rand, 8, 15) : int(rand, 12, 24 + tough * 4);
    const pricePerTile = g === 2 ? 2 : g === 3 ? int(rand, 2, 4) : int(rand, 3, 6);
    const roofCost = roofTiles * pricePerTile;
    s4 = {
      id: 'roof',
      stageTitle: 'Bước 4: Lợp mái nhà',
      topic: 'arithmetic',
      prompt: `Lợp mái cần ${roofTiles} tấm ngói, mỗi tấm giá ${pricePerTile} xu. Cần trả bao nhiêu xu vật liệu?`,
      ...uniqueChoices(
        roofCost,
        [roofCost + pricePerTile, roofCost - pricePerTile, roofTiles + pricePerTile, roofCost + 10],
        'xu',
        rand
      ),
      explanation: `${roofTiles} × ${pricePerTile} = ${roofCost} xu vật liệu mái nhà!`,
    };
  }

  // Stage 5: Paint & Garden (Sơn tường & Trồng cây sân vườn)
  const trees = g <= 2 ? int(rand, 5, 10) : int(rand, 9, 20 + tough * 10);
  const planted = int(rand, 1, Math.max(2, Math.floor(trees / 2)));
  const remain = trees - planted;
  const ch5 = uniqueChoices(
    remain,
    [trees + planted, remain + 1, Math.max(1, remain - 1), remain + 2],
    'cây xanh',
    rand
  );
  const s5 = {
    id: 'garden',
    stageTitle: 'Bước 5: Trang trí sân vườn',
    topic: 'logic',
    prompt: `Bản thiết kế sân vườn cần ${trees} cây xanh. Bé đã trồng ${planted} cây, cần trồng thêm mấy cây nữa để hoàn thiện?`,
    ...ch5,
    explanation: `${trees} - ${planted} = ${remain} cây xanh nữa là hoàn thành ngôi nhà mơ ước!`,
  };

  return focusMissions([s1,s2,s3,s4,s5],focusQuestions,rand);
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

const DANCE_QUIZ_BANK = [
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
  {
    prompt: '"RIGHT HAND" là bàn tay nào?',
    options: ['Bàn tay phải', 'Bàn tay trái', 'Cả hai tay', 'Bàn chân'],
    correct: 0,
    explanation: '"Right" = bên phải → Bàn tay phải!',
  },
  {
    prompt: 'Từ "PUNCH" trong bài nhảy nghĩa là gì?',
    options: ['Vỗ tay', 'Đấm ra phía trước', 'Xoay một vòng', 'Ngồi xuống'],
    correct: 1,
    explanation: '"Punch" = đấm ra phía trước!',
  },
  {
    prompt: '"RAISE YOUR HAND" nghĩa là gì?',
    options: ['Hạ tay xuống', 'Giấu tay sau lưng', 'Giơ tay lên', 'Nắm tay bạn'],
    correct: 2,
    explanation: '"Raise" = giơ lên → Giơ tay lên!',
  },
  {
    prompt: 'Từ nào có nghĩa là "nghiêng người"?',
    options: ['Jump', 'Clap', 'Run', 'Lean'],
    correct: 3,
    explanation: '"Lean" = nghiêng người.',
  },
  {
    prompt: 'Từ nào có nghĩa là "bên trái"?',
    options: ['Left', 'Right', 'Up', 'Down'],
    correct: 0,
    explanation: '"Left" = bên trái, "Right" = bên phải.',
  },
  {
    prompt: '"UP" và "DOWN" nghĩa là gì?',
    options: ['Trái và phải', 'Lên và xuống', 'Trước và sau', 'Nhanh và chậm'],
    correct: 1,
    explanation: '"Up" = lên, "Down" = xuống.',
  },
  {
    prompt: 'Trong tiếng Anh, "ARM" là bộ phận nào?',
    options: ['Cái chân', 'Cái đầu', 'Cánh tay', 'Đôi mắt'],
    correct: 2,
    explanation: '"Arm" = cánh tay.',
  },
  {
    prompt: 'Cô giáo nói "DANCE WITH ME!". Cô muốn bé làm gì?',
    options: ['Đi ngủ', 'Ăn cơm', 'Đọc sách', 'Nhảy cùng cô'],
    correct: 3,
    explanation: '"Dance with me" = Nhảy cùng cô nào!',
  },
];

/** One random English question about the moves, with its options freshly shuffled. */
export function generateDanceQuiz(grade = 3, rand = Math.random, focusQuestions=[]) {
  void grade;
  const q=chooseQuestions((focusQuestions||[]).filter(q=>q.subject===0&&q.topic),1,rand,{mentalOnly:true})[0];
  if(q)return focusedMission({subject:0},shuffleOptions(q,rand));
  return focusedMission({topic:'english_actions',subject:1,...shuffledItem(pick(rand,DANCE_QUIZ_BANK),rand)});
}

/** `moveSeconds` is how long the child has to strike each pose before the song moves on. */
export function generateDanceRoutine(grade = 3, difficulty = 'medium', rand = Math.random) {
  const count = difficulty === 'very-hard' ? 8 : difficulty === 'hard' ? 7 : 6;
  const tempoBpm = difficulty === 'very-hard' ? 124 : difficulty === 'hard' ? 112 : 98;
  const moveSeconds = difficulty === 'very-hard' ? 5 : difficulty === 'hard' ? 6.5 : 8;
  const pool = grade <= 2 ? DANCE_MOVES.slice(0, 4) : DANCE_MOVES;
  const steps = [];
  let previous = null;
  for (let i = 0; i < count; i++) {
    let move = pick(rand, pool);
    // Never ask for the same pose twice in a row: the engine needs a change to register a new hit.
    for (let tries = 0; tries < 8 && move === previous; tries++) move = pick(rand, pool);
    if (move === previous) move = pool[(pool.indexOf(move) + 1) % pool.length];
    previous = move;
    steps.push({ ...move, beatNumber: i + 1 });
  }
  return { tempoBpm, moveSeconds, steps };
}

/**
 * MODE 03 — DRIVING CITY: 3D Delivery & Road-Safety Math Missions.
 */
const ROAD_SAFETY_BANK = [
  {
    prompt: 'Khi thấy biển báo "Khu vực trường học" và đèn vàng nhấp nháy, tài xế nhí cần làm gì?',
    options: [
      'Giảm tốc độ, nhường đường cho học sinh',
      'Tăng tốc chạy thật nhanh qua ngã tư',
      'Bấm còi liên tục và vượt đèn đỏ',
      'Đỗ xe ngay giữa lòng đường',
    ],
    correct: 0,
    explanation: 'Luôn giảm tốc độ, quan sát kỹ và nhường đường cho học sinh qua đường!',
  },
  {
    prompt: 'Đèn giao thông chuyển sang màu ĐỎ. Xe của bé phải làm gì?',
    options: ['Dừng lại trước vạch', 'Chạy nhanh cho kịp', 'Rẽ trái ngay', 'Bấm còi thật to'],
    correct: 0,
    explanation: 'Đèn đỏ: dừng lại trước vạch và chờ đèn xanh.',
  },
  {
    prompt: 'Người đi bộ đang qua đường ở vạch kẻ trắng. Tài xế cần làm gì?',
    options: ['Dừng xe nhường người đi bộ', 'Lách qua thật nhanh', 'Bấm còi đuổi đi', 'Chạy lên vỉa hè'],
    correct: 0,
    explanation: 'Luôn dừng xe nhường đường cho người đi bộ ở vạch qua đường.',
  },
  {
    prompt: 'Trước khi xe chạy, mọi người ngồi trên ô tô cần làm gì?',
    options: ['Thắt dây an toàn', 'Mở hết cửa xe', 'Đứng lên ghế', 'Thò tay ra ngoài'],
    correct: 0,
    explanation: 'Thắt dây an toàn giúp bảo vệ mọi người trên xe.',
  },
  {
    prompt: 'Đèn giao thông màu XANH có nghĩa là gì?',
    options: ['Được phép đi', 'Phải dừng lại', 'Phải đi lùi', 'Tắt máy xe'],
    correct: 0,
    explanation: 'Đèn xanh: được phép đi, vẫn cần quan sát cẩn thận.',
  },
  {
    prompt: 'Khi đi bộ qua đường, bé nên đi ở đâu?',
    options: [
      'Trên vạch kẻ đường cho người đi bộ',
      'Giữa ngã tư đông xe',
      'Sau đuôi xe tải',
      'Chỗ nào gần nhất',
    ],
    correct: 0,
    explanation: 'Đi đúng vạch kẻ đường và nhìn hai bên trước khi qua.',
  },
  {
    prompt: 'Khi nghe còi xe cứu thương phía sau, tài xế nên làm gì?',
    options: [
      'Đi chậm, nép sang bên nhường đường',
      'Chạy đua với xe cứu thương',
      'Dừng giữa đường',
      'Không cần quan tâm',
    ],
    correct: 0,
    explanation: 'Nhường đường cho xe cứu thương để kịp cứu người.',
  },
  {
    prompt: 'Ngồi sau xe máy, bé cần đội gì để an toàn?',
    options: ['Mũ bảo hiểm', 'Mũ lưỡi trai', 'Vương miện', 'Không cần đội gì'],
    correct: 0,
    explanation: 'Mũ bảo hiểm bảo vệ đầu khi tham gia giao thông.',
  },
];

export function generateDrivingMissions(grade = 3, difficulty = 'medium', rand = Math.random, focusQuestions=[]) {
  const g = Math.min(5, Math.max(1, Number(grade) || 3));
  const tough = difficulty === 'very-hard' ? 2 : difficulty === 'hard' ? 1 : 0;

  // Mission 1: Bakery Delivery (Arithmetic)
  let bakery;
  if (g >= 4) {
    const boxes = int(rand, 3, 9),
      perBox = int(rand, 4, 8 + tough * 2);
    const total = boxes * perBox;
    bakery = {
      prompt: `Tiệm Bánh đặt giao ${boxes} hộp, mỗi hộp có ${perBox} chiếc bánh. Xe cần giao tất cả bao nhiêu chiếc bánh?`,
      ...uniqueChoices(
        total,
        [total - perBox, total + perBox, boxes + perBox, total + 2],
        'chiếc bánh',
        rand
      ),
      explanation: `${boxes} × ${perBox} = ${total} chiếc bánh thơm ngon đã giao thành công!`,
    };
  } else {
    const hi = g <= 2 ? 9 : 30 + tough * 20;
    const boxesA = int(rand, 2, hi),
      boxesB = int(rand, 2, hi);
    const total = boxesA + boxesB;
    bakery = {
      prompt: `Tiệm Bánh đặt giao ${boxesA} hộp bánh dâu và ${boxesB} hộp bánh socola. Tổng cộng xe cần giao mấy hộp bánh?`,
      ...uniqueChoices(
        total,
        [total - 1, total + 2, Math.abs(boxesA - boxesB) + 1, total + 1],
        'hộp bánh',
        rand
      ),
      explanation: `${boxesA} + ${boxesB} = ${total} hộp bánh thơm ngon đã giao thành công!`,
    };
  }

  // Mission 3: Hospital Express Distance Math
  const dist1 = g <= 2 ? int(rand, 2, 9) : g === 3 ? int(rand, 5, 20) : int(rand, 6, 15 + tough * 5);
  const dist2 = g <= 2 ? int(rand, 2, 9) : g === 3 ? int(rand, 4, 20) : int(rand, 5, 12 + tough * 4);
  const ans3 = g >= 4 ? dist1 * 2 + dist2 : dist1 + dist2;
  const ch3 = uniqueChoices(
    ans3,
    [ans3 + 2, ans3 - 1, dist1 + dist2 + (g >= 4 ? 0 : 4), ans3 + 1],
    'km',
    rand
  );

  return focusMissions([
    {
      id: 'bakery',
      stopName: 'Tiệm Bánh Ngọt',
      stopEmoji: '🧁',
      targetPos: { x: -16, z: -14 },
      directionHint: 'Rẽ TRÁI tới Tiệm Bánh Ngọt (cột sáng vàng)',
      topic: 'arithmetic',
      ...bakery,
    },
    {
      id: 'school',
      stopName: 'Trường Học 3D',
      stopEmoji: '🏫',
      targetPos: { x: 16, z: -14 },
      directionHint: 'Đi thẳng rồi rẽ PHẢI tới Trường Học 3D (cột sáng xanh)',
      topic: 'road_safety',
      ...shuffledItem(pick(rand, ROAD_SAFETY_BANK), rand),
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
  ],focusQuestions,rand);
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

/** Topics sorted weakest-first, ignoring topics with too few attempts to judge. */
export function rankTopics(stats, minAttempts = 3) {
  if (!stats || typeof stats !== 'object') return [];
  return Object.entries(stats)
    .filter(([, rec]) => rec && rec.total >= minAttempts)
    .map(([topic, rec]) => ({
      topic,
      accuracy: Math.round((rec.correct / rec.total) * 100),
      total: rec.total,
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
}
