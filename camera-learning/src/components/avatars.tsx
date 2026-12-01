import type { Profile } from '../types';

/** The eight mascots a child can pick. Order matters: profiles store the index. */
export const HERO_AVATARS = [
  { id: 'fox', title: 'Cáo Siêu Đẳng', short: 'Cáo', bg: '#ffe2c2' },
  { id: 'panda', title: 'Gấu Trúc Võ Sư', short: 'Gấu trúc', bg: '#d8f5d0' },
  { id: 'dragon', title: 'Rồng Lửa Nhí', short: 'Rồng', bg: '#ffd9d6' },
  { id: 'unicorn', title: 'Kỳ Lân Phép Thuật', short: 'Kỳ lân', bg: '#e8defa' },
  { id: 'lion', title: 'Sư Tử Dũng Cảm', short: 'Sư tử', bg: '#ffe9b8' },
  { id: 'robot', title: 'Robot Thông Thái', short: 'Robot', bg: '#d5ecff' },
  { id: 'rabbit', title: 'Thỏ Tên Lửa', short: 'Thỏ', bg: '#ffe1ee' },
  { id: 'tiger', title: 'Hổ Sấm Sét', short: 'Hổ', bg: '#dff3ff' },
] as const;

const INK = '#1d2433';

const eyes = (y = 32, dx = 8) => (
  <>
    <circle cx={32 - dx} cy={y} r="2.6" fill={INK} />
    <circle cx={32 + dx} cy={y} r="2.6" fill={INK} />
  </>
);

const FACES: Record<(typeof HERO_AVATARS)[number]['id'], React.ReactNode> = {
  fox: (
    <>
      <path d="M11 8l15 9-11 11z" fill="#f47b20" />
      <path d="M53 8L38 17l11 11z" fill="#f47b20" />
      <path d="M15 13l7 5-5 6z" fill="#7a3b12" />
      <path d="M49 13l-7 5 5 6z" fill="#7a3b12" />
      <path d="M32 15c12 0 21 8 21 19s-9 20-21 20-21-9-21-20 9-19 21-19z" fill="#f47b20" />
      <path d="M11.5 37c5 3 9 9 20.500 9s15.500-6 20.500-9c-1.500 9.500-10 17-20.500 17s-19-7.500-20.500-17z" fill="#fff" />
      {eyes(32, 9)}
      <ellipse cx="32" cy="43" rx="3.4" ry="2.6" fill={INK} />
    </>
  ),
  panda: (
    <>
      <circle cx="15" cy="16" r="8" fill={INK} />
      <circle cx="49" cy="16" r="8" fill={INK} />
      <circle cx="32" cy="35" r="21" fill="#fff" stroke="#cbd2dc" strokeWidth="2" />
      <ellipse cx="23" cy="33" rx="5.500" ry="7" fill={INK} transform="rotate(18 23 33)" />
      <ellipse cx="41" cy="33" rx="5.500" ry="7" fill={INK} transform="rotate(-18 41 33)" />
      <circle cx="23.500" cy="32.500" r="2" fill="#fff" />
      <circle cx="40.500" cy="32.500" r="2" fill="#fff" />
      <ellipse cx="32" cy="42" rx="3" ry="2.200" fill={INK} />
      <path d="M28 46.500c1.500 1.800 6.500 1.800 8 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  dragon: (
    <>
      <path d="M17 22l1-13 9 9z" fill="#ffc933" />
      <path d="M47 22l-1-13-9 9z" fill="#ffc933" />
      <rect x="11" y="16" width="42" height="38" rx="18" fill="#3fb950" />
      <ellipse cx="32" cy="45" rx="13" ry="8" fill="#8be29a" />
      <circle cx="23" cy="30" r="5.500" fill="#fff" />
      <circle cx="41" cy="30" r="5.500" fill="#fff" />
      <circle cx="24" cy="31" r="2.600" fill={INK} />
      <circle cx="40" cy="31" r="2.600" fill={INK} />
      <circle cx="28" cy="44" r="1.600" fill="#1f7a31" />
      <circle cx="36" cy="44" r="1.600" fill="#1f7a31" />
    </>
  ),
  unicorn: (
    <>
      <path d="M32 3l5.500 17h-11z" fill="#ffc933" />
      <path d="M29 12l6 2M28 16.500l8 2" stroke="#e0a400" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M18 20l2-9 7 7z" fill="#fff" stroke="#cbd2dc" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="13" cy="27" r="7" fill="#ff8fc7" />
      <circle cx="10.500" cy="38" r="7" fill="#a98bff" />
      <circle cx="14" cy="49" r="6" fill="#6cc4ff" />
      <circle cx="33" cy="37" r="20" fill="#fff" stroke="#cbd2dc" strokeWidth="2" />
      {eyes(35, 8)}
      <circle cx="22" cy="43" r="3" fill="#ffb3d1" />
      <circle cx="44" cy="43" r="3" fill="#ffb3d1" />
      <path d="M29 45.500c1.500 1.800 6.500 1.800 8 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  lion: (
    <>
      <circle cx="32" cy="34" r="25" fill="#c9772c" />
      <circle cx="16" cy="16" r="6" fill="#c9772c" />
      <circle cx="48" cy="16" r="6" fill="#c9772c" />
      <circle cx="32" cy="36" r="17" fill="#ffc94d" />
      {eyes(33, 7)}
      <path d="M28.500 39.500h7l-3.500 4z" fill="#7a3b12" />
      <path d="M32 43.500v2.500m-4 1c1.300 1.500 2.700 1.500 4 0 1.300 1.500 2.700 1.500 4 0" fill="none" stroke="#7a3b12" strokeWidth="1.800" strokeLinecap="round" />
    </>
  ),
  robot: (
    <>
      <path d="M32 8v8" stroke="#5f6878" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="7" r="4" fill="#ee4b42" />
      <rect x="6" y="28" width="6" height="12" rx="2" fill="#5f6878" />
      <rect x="52" y="28" width="6" height="12" rx="2" fill="#5f6878" />
      <rect x="11" y="15" width="42" height="38" rx="9" fill="#9fb3c8" />
      <rect x="17" y="24" width="11" height="11" rx="3" fill="#fff" />
      <rect x="36" y="24" width="11" height="11" rx="3" fill="#fff" />
      <rect x="20.500" y="27.500" width="4.500" height="4.500" rx="1" fill="#1a73d9" />
      <rect x="39.500" y="27.500" width="4.500" height="4.500" rx="1" fill="#1a73d9" />
      <rect x="21" y="41" width="22" height="6" rx="2" fill={INK} />
      <path d="M26.500 41v6M32 41v6M37.500 41v6" stroke="#9fb3c8" strokeWidth="1.600" />
    </>
  ),
  rabbit: (
    <>
      <ellipse cx="22" cy="16" rx="6.500" ry="15" fill="#fff" stroke="#cbd2dc" strokeWidth="2" />
      <ellipse cx="42" cy="16" rx="6.500" ry="15" fill="#fff" stroke="#cbd2dc" strokeWidth="2" />
      <ellipse cx="22" cy="17" rx="2.800" ry="9" fill="#ffb3d1" />
      <ellipse cx="42" cy="17" rx="2.800" ry="9" fill="#ffb3d1" />
      <circle cx="32" cy="40" r="18" fill="#fff" stroke="#cbd2dc" strokeWidth="2" />
      {eyes(37, 7.500)}
      <ellipse cx="32" cy="43.500" rx="2.600" ry="2" fill="#ff7fb5" />
      <rect x="29.500" y="46.500" width="5" height="5" rx="1" fill="#fff" stroke="#cbd2dc" strokeWidth="1.500" />
    </>
  ),
  tiger: (
    <>
      <circle cx="15" cy="17" r="8" fill="#f79a1e" />
      <circle cx="49" cy="17" r="8" fill="#f79a1e" />
      <circle cx="15" cy="17" r="3.600" fill={INK} />
      <circle cx="49" cy="17" r="3.600" fill={INK} />
      <circle cx="32" cy="36" r="21" fill="#f79a1e" />
      <path d="M32 15.500l-2.500 8h5zM24 17l1 6.500 3.500-4zM40 17l-1 6.500-3.500-4z" fill={INK} />
      <path d="M11.500 33l7 2-7 3zM12.500 41l6.500.500-5 4zM52.500 33l-7 2 7 3zM51.500 41l-6.500.500 5 4z" fill={INK} />
      <ellipse cx="32" cy="45" rx="10.500" ry="7.500" fill="#fff" />
      {eyes(33, 8)}
      <path d="M29 41.500h6l-3 3.500z" fill={INK} />
    </>
  ),
};

/** Flat mascot portrait. `index` falls back to the first mascot when out of range. */
export function HeroAvatar({
  index,
  size = 64,
  className,
}: {
  index: number;
  size?: number;
  className?: string;
}) {
  const avatar = HERO_AVATARS[index] || HERO_AVATARS[0];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={'hero-avatar' + (className ? ' ' + className : '')}
      role="img"
      aria-label={avatar.title}
      focusable="false"
    >
      <rect width="64" height="64" rx="18" fill={avatar.bg} />
      {FACES[avatar.id]}
    </svg>
  );
}

/** The avatar now lives on the profile (synced); older profiles fall back to this device's choice. */
export function avatarIndexOf(profile: Profile, fallbackIndex = 0): number {
  if (profile.avatar >= 0 && profile.avatar < HERO_AVATARS.length) return profile.avatar;
  return getProfileAvatarIndex(profile.id || profile.name, fallbackIndex);
}

function getProfileAvatarIndex(key: string, fallbackIndex = 0): number {
  try {
    const saved = window.localStorage.getItem('mm-avatar-' + key);
    if (saved !== null) {
      const idx = Number(saved);
      if (Number.isInteger(idx) && idx >= 0 && idx < HERO_AVATARS.length) return idx;
    }
  } catch {
    /* ignore */
  }
  return fallbackIndex % HERO_AVATARS.length;
}

export function setProfileAvatarIndex(key: string, index: number) {
  try {
    window.localStorage.setItem('mm-avatar-' + key, String(index));
  } catch {
    /* ignore */
  }
}
