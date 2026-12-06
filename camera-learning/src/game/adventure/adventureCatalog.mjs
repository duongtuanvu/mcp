export const ADVENTURE_MODES = Object.freeze([
  {
    "id": "football",
    "title": "Sân bóng Monster",
    "emoji": "⚽",
    "subtitle": "Ghi bàn và tính điểm",
    "color": "#14885f"
  },
  {
    "id": "market",
    "title": "Siêu thị nhí",
    "emoji": "🛒",
    "subtitle": "Mua hàng và trả tiền",
    "color": "#d48a30"
  },
  {
    "id": "cooking",
    "title": "Vua đầu bếp",
    "emoji": "🍳",
    "subtitle": "Chia phần và phục vụ khách",
    "color": "#d75b69"
  },
  {
    "id": "farm",
    "title": "Nông trại vui vẻ",
    "emoji": "🌾",
    "subtitle": "Thu hoạch và xếp nông sản",
    "color": "#588e35"
  },
  {
    "id": "detective",
    "title": "Thám tử Monster",
    "emoji": "🔎",
    "subtitle": "Giải mật mã và tìm manh mối",
    "color": "#7960bf"
  },
  {
    "id": "space",
    "title": "Trạm vũ trụ",
    "emoji": "🚀",
    "subtitle": "Nạp năng lượng cho tàu",
    "color": "#376ba9"
  }
]);
export const ADVENTURE_IDS = ADVENTURE_MODES.map(m=>m.id);
export const ALL_GAME_MODES = ['arena','builder','dance','driving',...ADVENTURE_IDS];
export const isAdventureMode = mode => ADVENTURE_IDS.includes(mode);
