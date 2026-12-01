import { useCallback, useEffect, useState, type RefObject } from 'react';
import { sfx } from '../../game/soundEffects';

type LockableOrientation = { lock?: (mode: string) => Promise<void>; unlock?: () => void };

const orientation = () =>
  (window.screen as Screen & { orientation?: LockableOrientation })?.orientation;

/**
 * Fullscreen "TV mode" for a play screen: real fullscreen where the browser allows it, landscape
 * lock where the device allows it, and a CSS fallback (see `.lesson.tv-mode`) everywhere else.
 */
export function useTvMode(pageRef: RefObject<HTMLElement | null>) {
  const [tvMode, setTvMode] = useState(false);

  const toggleTvMode = useCallback(async () => {
    sfx.playPop();
    if (tvMode) {
      try {
        orientation()?.unlock?.();
      } catch {
        /* ignore */
      }
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          /* fallback to CSS */
        }
      }
      setTvMode(false);
      return;
    }
    window.scrollTo(0, 0);
    setTvMode(true);
    const target = pageRef.current;
    if (document.fullscreenEnabled && target?.requestFullscreen) {
      try {
        await target.requestFullscreen();
      } catch {
        /* CSS fallback */
      }
    }
    try {
      await orientation()?.lock?.('landscape');
    } catch {
      /* CSS portrait auto-rotate fallback handles devices without orientation lock */
    }
  }, [tvMode, pageRef]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        try {
          orientation()?.unlock?.();
        } catch {
          /* ignore */
        }
        setTvMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('monster-tv-active', tvMode);
    document.documentElement.classList.toggle('monster-tv-active', tvMode);
    const clear = () => {
      document.body.classList.remove('monster-tv-active');
      document.documentElement.classList.remove('monster-tv-active');
    };
    if (!tvMode) return clear;
    const resetViewportScroll = () => window.scrollTo(0, 0);
    resetViewportScroll();
    window.addEventListener('resize', resetViewportScroll);
    window.addEventListener('orientationchange', resetViewportScroll);
    return () => {
      window.removeEventListener('resize', resetViewportScroll);
      window.removeEventListener('orientationchange', resetViewportScroll);
      clear();
    };
  }, [tvMode]);

  return { tvMode, toggleTvMode };
}
