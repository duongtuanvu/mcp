/**
 * "Too close to the screen" detector. It works from sizes the pose/hand models already produce,
 * so it costs nothing extra and no image is analysed for it.
 *
 * The thresholds are heuristics for a phone/tablet/laptop camera with a ~60–70° field of view:
 *   - shoulders wider than ~40% of the frame  ≈ a child's body closer than about 50–60 cm,
 *   - a palm longer than ~30% of the frame    ≈ a hand closer than about 25–30 cm.
 * The hand limit is deliberately lenient: when counting fingers the hand is held out in front of
 * the body, so it is always nearer to the camera than the child's eyes. The body check is the
 * meaningful one, and it runs in every punch / chest / dance / driving / whole-body phase.
 * A reading has to persist for `enterMs` before the warning shows, and the child has to back off
 * clearly (below the lower `exit` threshold for `exitMs`) before it goes away, so the banner
 * neither flickers nor nags when someone merely leans in for a moment.
 */
export const PROXIMITY_LIMITS = Object.freeze({
  body: { enter: 0.4, exit: 0.34 },
  hand: { enter: 0.3, exit: 0.24 },
});

export function createProximityMonitor({ enterMs = 2500, exitMs = 1200 } = {}) {
  let close = false,
    since = null;
  return {
    /** kind: 'body' | 'hand'; size: 0 when nothing is tracked. Returns true while too close. */
    update(kind, size, time) {
      const limits = PROXIMITY_LIMITS[kind];
      if (!limits || !(size > 0)) {
        // Nothing tracked: keep the current state for a moment, then assume the child moved away.
        if (close) {
          if (since === null) since = time;
          if (time - since >= exitMs * 2) {
            close = false;
            since = null;
          }
        } else since = null;
        return close;
      }
      const crossing = close ? size < limits.exit : size > limits.enter;
      if (!crossing) {
        since = null;
        return close;
      }
      if (since === null) since = time;
      if (time - since >= (close ? exitMs : enterMs)) {
        close = !close;
        since = null;
      }
      return close;
    },
    reset() {
      close = false;
      since = null;
    },
  };
}
