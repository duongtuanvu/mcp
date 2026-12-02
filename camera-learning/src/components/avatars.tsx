import type { Profile } from '../types';
import { DEFAULT_MASCOT, MASCOTS, isMascotIndex } from '../game/character/mascots';
import { MascotArt } from './MascotArt';

export const HERO_AVATARS = MASCOTS;
export function HeroAvatar({index, size = 64, className}: {index: number; size?: number; className?: string}) {
  return <span className={'hero-avatar mascot-portrait' + (className ? ' ' + className : '')} style={{display:'inline-flex',width:size,height:size}}><MascotArt index={index}/></span>;
}
/** The avatar now lives on the profile (synced); older profiles fall back to this device's choice. */
export function avatarIndexOf(profile: Profile, fallbackIndex = DEFAULT_MASCOT): number {
  if (isMascotIndex(profile.avatar)) return profile.avatar;
  return getProfileAvatarIndex(profile.id || profile.name, fallbackIndex);
}

function getProfileAvatarIndex(key: string, fallbackIndex = DEFAULT_MASCOT): number {
  try {
    const saved = window.localStorage.getItem('mm-avatar-' + key);
    if (saved !== null) {
      const idx = Number(saved);
      if (Number.isInteger(idx) && idx >= 0 && idx < HERO_AVATARS.length) return idx;
    }
  } catch {
    /* ignore */
  }
  return isMascotIndex(fallbackIndex) ? fallbackIndex : DEFAULT_MASCOT;
}

export function setProfileAvatarIndex(key: string, index: number) {
  try {
    window.localStorage.setItem('mm-avatar-' + key, String(index));
  } catch {
    /* ignore */
  }
}
