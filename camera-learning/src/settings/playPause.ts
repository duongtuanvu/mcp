import { create } from 'zustand';

/**
 * True while PlayGuard shows an overlay (safety check, rest break, daily limit). The game underneath
 * stays mounted, so camera gestures, timers and music must stand still until the overlay is gone —
 * otherwise a child stretching during the break would answer the question hidden behind it.
 */
export const usePlayPause = create<{ paused: boolean }>(() => ({ paused: false }));

export const setPlayPaused = (paused: boolean) => {
  if (usePlayPause.getState().paused !== paused) usePlayPause.setState({ paused });
};

export const isPlayPaused = () => usePlayPause.getState().paused;

/**
 * True while the camera sees the child standing too close to the screen (see vision/proximity.mjs).
 * PlayGuard shows the "step back" banner; gestures are ignored until the child backs off.
 */
export const useProximity = create<{ tooClose: boolean }>(() => ({ tooClose: false }));

export const setTooClose = (tooClose: boolean) => {
  if (useProximity.getState().tooClose !== tooClose) useProximity.setState({ tooClose });
};

export const isTooClose = () => useProximity.getState().tooClose;
