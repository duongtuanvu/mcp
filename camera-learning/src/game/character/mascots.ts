/** Persisted indices are an API contract. Append; never reorder or recycle them. */
export const MASCOTS = [
  { id: 'fox', title: 'Cáo Siêu Đẳng', short: 'Cáo', bg: '#ffe2c2', fur: '#ef8b38', muzzle: '#fff0d4', dark: '#8f481e' },
  { id: 'panda', title: 'Gấu Trúc Võ Sư', short: 'Gấu trúc', bg: '#d8f5d0', fur: '#fff8e9', muzzle: '#fff8e9', dark: '#34304c' },
  { id: 'dragon', title: 'Rồng Lửa Nhí', short: 'Rồng', bg: '#ffd9d6', fur: '#48b96d', muzzle: '#f4db8a', dark: '#287b4a' },
  { id: 'unicorn', title: 'Kỳ Lân Phép Thuật', short: 'Kỳ lân', bg: '#e8defa', fur: '#fff7ff', muzzle: '#ffc6dc', dark: '#a174d4' },
  { id: 'lion', title: 'Sư Tử Dũng Cảm', short: 'Sư tử', bg: '#ffe9b8', fur: '#ffc660', muzzle: '#fff0bd', dark: '#bb6939' },
  { id: 'robot', title: 'Robot Thông Thái', short: 'Robot', bg: '#d5ecff', fur: '#a4c9df', muzzle: '#e1f5ff', dark: '#4a7293' },
  { id: 'rabbit', title: 'Thỏ Tên Lửa', short: 'Thỏ', bg: '#ffe1ee', fur: '#fff8f2', muzzle: '#fff1ef', dark: '#f393ae' },
  { id: 'tiger', title: 'Hổ Sấm Sét', short: 'Hổ', bg: '#dff3ff', fur: '#f7a640', muzzle: '#fff1d2', dark: '#774524' },
  { id: 'capybara', title: 'Capybara Thám Hiểm', short: 'Capybara', bg: '#ffe1b5', fur: '#e8a260', muzzle: '#b87543', dark: '#754328' },
  { id: 'owl', title: 'Cú Thông Thái', short: 'Cú', bg: '#e9d9ff', fur: '#b77e50', muzzle: '#fff0d1', dark: '#6e4735' },
  { id: 'dino', title: 'Khủng Long Dũng Cảm', short: 'Khủng long', bg: '#d8f6bd', fur: '#a4d94e', muzzle: '#ffea9d', dark: '#3e9860' },
] as const;
export const DEFAULT_MASCOT = 8;
export const FEATURED_MASCOTS = [8, 9, 10, 6] as const;
export function isMascotIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < MASCOTS.length;
}
export function mascotOf(index: number = DEFAULT_MASCOT) {
  return MASCOTS[isMascotIndex(index) ? index : DEFAULT_MASCOT];
}
