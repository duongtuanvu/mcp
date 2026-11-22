/**
 * Stateless pose interpretation with temporal filtering. All landmarks remain on device.
 * Physical left/right use MediaPipe anatomy indices; mirroring preview does not affect mapping.
 */
export const GESTURES = Object.freeze({
  ANSWER_A: 'ANSWER_A',
  ANSWER_B: 'ANSWER_B',
  ANSWER_C: 'ANSWER_C',
  ANSWER_D: 'ANSWER_D',
  PUNCH: 'PUNCH',
  OPEN_CHEST: 'OPEN_CHEST',
  LEFT_ARM_UP: 'LEFT_ARM_UP',
  RIGHT_ARM_UP: 'RIGHT_ARM_UP',
  HANDS_UP: 'HANDS_UP',
  CLAP: 'CLAP',
  LEAN_LEFT: 'LEAN_LEFT',
  LEAN_RIGHT: 'LEAN_RIGHT',
});

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const visible = (p) =>
  p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility === undefined || p.visibility > 0.55);

export function classifyPose(points) {
  if (!Array.isArray(points) || points.length < 17)
    return { tracking: false, answer: null, punchSignal: 0, open: false, quality: 0, danceAction: null };
  const [ls, rs, le, re, lw, rw] = [11, 12, 13, 14, 15, 16].map((n) => points[n]);
  const used = [ls, rs, le, re, lw, rw],
    quality = used.filter(visible).length / 6;
  if (quality < 1)
    return { tracking: false, answer: null, punchSignal: 0, open: false, quality, danceAction: null };
  const width = Math.max(0.045, dist(ls, rs));
  const raisedLeft = lw.y < ls.y - 0.17 * width && dist(lw, ls) > 0.58 * width;
  const raisedRight = rw.y < rs.y - 0.17 * width && dist(rw, rs) > 0.58 * width;
  const crossed =
    (lw.x - rw.x) * (ls.x - rs.x) < -0.03 * width * width &&
    Math.abs(lw.y - ls.y) < 1.25 * width &&
    Math.abs(rw.y - rs.y) < 1.25 * width;
  const answer =
    raisedLeft && raisedRight
      ? 'ANSWER_C'
      : raisedLeft
        ? 'ANSWER_A'
        : raisedRight
          ? 'ANSWER_B'
          : crossed
            ? 'ANSWER_D'
            : null;
  const extension = Math.max(dist(lw, ls), dist(rw, rs)) / width;

  // Body dance actions with clear, reliable geometric thresholds:
  const clap =
    dist(lw, rw) < 0.48 * width &&
    Math.abs(lw.y - ls.y) < 0.9 * width &&
    Math.abs(rw.y - rs.y) < 0.9 * width;
  const shoulderTilt = (ls.y - rs.y) / width; // > 0 means left shoulder lower (leaning left)
  const leanLeft = shoulderTilt > 0.24 && !raisedLeft && !raisedRight;
  const leanRight = shoulderTilt < -0.24 && !raisedLeft && !raisedRight;

  let danceAction = null;
  if (raisedLeft && raisedRight) danceAction = 'HANDS_UP';
  else if (raisedLeft) danceAction = 'LEFT_ARM_UP';
  else if (raisedRight) danceAction = 'RIGHT_ARM_UP';
  else if (clap) danceAction = 'CLAP';
  else if (leanLeft) danceAction = 'LEAN_LEFT';
  else if (leanRight) danceAction = 'LEAN_RIGHT';

  return {
    tracking: true,
    answer,
    punchSignal: extension,
    open: raisedLeft && raisedRight,
    quality,
    danceAction,
  };
}

export function createGestureEngine(
  onGesture,
  { holdMs = 550, danceHoldMs = 420, punchCooldown = 850, now = () => performance.now() } = {}
) {
  let candidate = null,
    since = 0,
    lastEmitted = null,
    neutralAt = 0;
  let previousExtension = 0,
    previousTime = null,
    armed = false,
    lastPunch = -Infinity;
  let lastOpen = -Infinity;
  let lastDanceAt = -Infinity;

  const push = (type, time) => onGesture({ type, time });

  return {
    update(points, phase) {
      const time = now(),
        s = classifyPose(points);
      if (!s.tracking) {
        candidate = null;
        lastEmitted = null;
        armed = false;
        previousTime = null;
        return { ...s, holdProgress: 0 };
      }

      if (phase === 'question') {
        if (s.answer !== candidate) {
          candidate = s.answer;
          since = time;
          if (!candidate) {
            lastEmitted = null;
            neutralAt = time;
          }
        }
        const holdProgress = candidate ? Math.min(1, (time - since) / Math.max(1, holdMs)) : 0;
        if (candidate && time - since >= holdMs && candidate !== lastEmitted) {
          push(candidate, time);
          lastEmitted = candidate;
        }
        return { ...s, holdProgress };
      } else if (phase === 'attack') {
        candidate = null;
        lastEmitted = null;
        const speed =
          previousTime !== null && time > previousTime
            ? (s.punchSignal - previousExtension) / ((time - previousTime) / 1000)
            : 0;
        if (s.punchSignal < 1.0) armed = true;
        if (armed && s.punchSignal > 1.42 && speed > 1.7 && time - lastPunch > punchCooldown) {
          push('PUNCH', time);
          lastPunch = time;
          armed = false;
        }
        previousExtension = s.punchSignal;
        previousTime = time;
        return { ...s, holdProgress: 0 };
      } else if (phase === 'dance') {
        // Check fast punch first
        const speed =
          previousTime !== null && time > previousTime
            ? (s.punchSignal - previousExtension) / ((time - previousTime) / 1000)
            : 0;
        if (s.punchSignal < 1.0) armed = true;
        if (armed && s.punchSignal > 1.42 && speed > 1.7 && time - lastPunch > punchCooldown) {
          push('PUNCH', time);
          lastPunch = time;
          armed = false;
          candidate = null;
          lastEmitted = 'PUNCH';
          previousExtension = s.punchSignal;
          previousTime = time;
          return { ...s, holdProgress: 1, danceAction: 'PUNCH' };
        }
        previousExtension = s.punchSignal;
        previousTime = time;

        // Check sustained dance poses (LEFT_ARM_UP, RIGHT_ARM_UP, HANDS_UP, CLAP, LEAN_LEFT, LEAN_RIGHT)
        if (s.danceAction !== candidate) {
          candidate = s.danceAction;
          since = time;
          if (!candidate) lastEmitted = null;
        }
        const holdProgress = candidate ? Math.min(1, (time - since) / Math.max(1, danceHoldMs)) : 0;
        if (
          candidate &&
          time - since >= danceHoldMs &&
          candidate !== lastEmitted &&
          time - lastDanceAt >= 750
        ) {
          push(candidate, time);
          lastEmitted = candidate;
          lastDanceAt = time;
        }
        return { ...s, holdProgress };
      } else if (phase === 'reward') {
        let holdProgress = 0;
        if (s.open) {
          if (candidate !== 'OPEN_CHEST') {
            candidate = 'OPEN_CHEST';
            since = time;
          }
          holdProgress = Math.min(1, (time - since) / 650);
          if (time - since >= 650 && time - lastOpen > 1700) {
            push('OPEN_CHEST', time);
            lastOpen = time;
          }
        } else {
          candidate = null;
        }
        return { ...s, holdProgress };
      } else {
        candidate = null;
        lastEmitted = null;
        armed = false;
        previousTime = null;
        return { ...s, holdProgress: 0 };
      }
    },
    reset() {
      candidate = null;
      since = 0;
      lastEmitted = null;
      previousExtension = 0;
      previousTime = null;
      armed = false;
      lastOpen = -Infinity;
      lastPunch = -Infinity;
      lastDanceAt = -Infinity;
      neutralAt = 0;
    },
  };
}
