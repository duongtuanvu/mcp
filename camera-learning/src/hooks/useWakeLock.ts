import { useEffect } from 'react';

type WakeLockSentinelLike = { release: () => Promise<void>; released?: boolean };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
};

/**
 * Keep the screen on while a child plays hands-free. Without this the phone dims and locks after
 * its normal timeout because gestures are not touch input. The lock is dropped by the browser
 * whenever the page is hidden, so it is re-requested each time the page becomes visible again.
 */
export function useWakeLock(active = true) {
  useEffect(() => {
    const nav = navigator as WakeLockNavigator;
    if (!active || !nav.wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;

    const acquire = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (sentinel && !sentinel.released) return;
      try {
        const next = await nav.wakeLock!.request('screen');
        if (disposed) void next.release().catch(() => {});
        else sentinel = next;
      } catch {
        /* low battery / power saver: the browser may refuse; nothing else to do */
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void sentinel?.release().catch(() => {});
    };
  }, [active]);
}
