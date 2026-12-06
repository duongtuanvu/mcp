/**
 * Pose interpretation with temporal filtering. All landmarks remain on device.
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
const finite = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const visible = (p, min = 0.55) => finite(p) && (p.visibility === undefined || p.visibility > min);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const NOT_TRACKING = Object.freeze({
  tracking: false,
  answer: null,
  punchSignal: 0,
  open: false,
  quality: 0,
  danceAction: null,
  steer: 0,
  throttle: 0,
  size: 0,
});

export function classifyPose(points) {
  if (!Array.isArray(points) || points.length < 17) return { ...NOT_TRACKING };
  const [ls, rs, le, re, lw, rw] = [11, 12, 13, 14, 15, 16].map((n) => points[n]);
  const quality = [ls, rs, le, re, lw, rw].filter((p) => visible(p)).length / 6;
  // Shoulders anchor every measurement. Arms are judged one by one, so a hand that leaves the
  // top of the frame (a small child standing close to the phone) no longer drops tracking.
  if (!visible(ls, 0.5) || !visible(rs, 0.5)) return { ...NOT_TRACKING, quality };

  const width = Math.max(0.045, dist(ls, rs));
  const leftWrist = visible(lw, 0.4),
    rightWrist = visible(rw, 0.4);
  const raised = (wristSeen, wrist, elbow, shoulder) =>
    wristSeen
      ? wrist.y < shoulder.y - 0.17 * width && dist(wrist, shoulder) > 0.58 * width
      : // Hand above the frame: an elbow clearly above the shoulder is enough.
        visible(elbow, 0.4) && elbow.y < shoulder.y - 0.3 * width;
  const raisedLeft = raised(leftWrist, lw, le, ls);
  const raisedRight = raised(rightWrist, rw, re, rs);
  const bothWrists = leftWrist && rightWrist;

  const crossed =
    bothWrists &&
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
  const extension =
    Math.max(leftWrist ? dist(lw, ls) : 0, rightWrist ? dist(rw, rs) : 0) / width;

  const clap =
    bothWrists &&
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

  // Driving: hold an imaginary steering wheel. Both hands lifted to chest height = accelerate;
  // tilting the wheel (one hand lower than the other) steers. Positive steer = turn left.
  const gripping =
    bothWrists && lw.y < ls.y + 1.05 * width && rw.y < rs.y + 1.05 * width && !crossed;
  let steer = 0;
  if (gripping) {
    const tilt = (lw.y - rw.y) / Math.max(dist(lw, rw), 0.6 * width);
    steer = Math.abs(tilt) < 0.14 ? 0 : clamp((tilt - Math.sign(tilt) * 0.14) * 1.9, -1, 1);
  }

  return {
    tracking: true,
    answer,
    punchSignal: extension,
    open: raisedLeft && raisedRight,
    quality,
    danceAction,
    steer,
    throttle: gripping ? 1 : 0,
    // Shoulder width as a fraction of the frame — a rough proxy for how close the child is.
    size: dist(ls, rs),
  };
}

export function createGestureEngine(
  onGesture,
  { holdMs = 550, danceHoldMs = 420, punchCooldown = 850, now = () => performance.now() } = {}
) {
  let candidate = null,
    since = 0,
    lastEmitted = null;
  let previousExtension = 0,
    previousTime = null,
    armed = false,
    lastPunch = -Infinity;
  let lastOpen = -Infinity;
  let lastDanceAt = -Infinity;
  // After a new question appears, the pose still held from the previous one must be released first.
  let blockNextSeen = false,
    blocked = null;
  let steer = 0,
    throttle = 0;

  const push = (type, time) => onGesture({ type, time });

  /** Fast arm extension from a bent start. Shared by the attack and dance phases. */
  const detectPunch = (s, time) => {
    const speed =
      previousTime !== null && time > previousTime
        ? (s.punchSignal - previousExtension) / ((time - previousTime) / 1000)
        : 0;
    if (s.punchSignal < 1.0) armed = true;
    const hit = armed && s.punchSignal > 1.42 && speed > 1.7 && time - lastPunch > punchCooldown;
    if (hit) {
      lastPunch = time;
      armed = false;
    }
    previousExtension = s.punchSignal;
    previousTime = time;
    return hit;
  };

  return {
    update(points, phase) {
      const time = now(),
        s = classifyPose(points);
      if (!s.tracking) {
        candidate = null;
        lastEmitted = null;
        armed = false;
        previousTime = null;
        steer = 0;
        throttle = 0;
        return { ...s, holdProgress: 0, waitingRelease: false };
      }

      if (phase === 'question') {
        if (blockNextSeen && s.answer) {
          blocked = s.answer;
          blockNextSeen = false;
        }
        if (!s.answer) {
          blocked = null;
          blockNextSeen = false;
        }
        if (s.answer && s.answer === blocked) {
          candidate = null;
          return { ...s, holdProgress: 0, waitingRelease: true };
        }
        if (s.answer !== candidate) {
          candidate = s.answer;
          since = time;
          if (!candidate) lastEmitted = null;
        }
        const holdProgress = candidate ? Math.min(1, (time - since) / Math.max(1, holdMs)) : 0;
        if (candidate && time - since >= holdMs && candidate !== lastEmitted) {
          lastEmitted = candidate;
          push(candidate, time);
        }
        return {
          ...s,
          holdProgress,
          waitingRelease: Boolean(candidate) && candidate === lastEmitted,
        };
      } else if (phase === 'attack') {
        candidate = null;
        lastEmitted = null;
        if (detectPunch(s, time)) push('PUNCH', time);
        return { ...s, holdProgress: 0, waitingRelease: false };
      } else if (phase === 'dance') {
        if (detectPunch(s, time)) {
          candidate = null;
          lastEmitted = 'PUNCH';
          push('PUNCH', time);
          return { ...s, holdProgress: 1, danceAction: 'PUNCH', waitingRelease: false };
        }
        // Sustained dance poses (LEFT_ARM_UP, RIGHT_ARM_UP, HANDS_UP, CLAP, LEAN_LEFT, LEAN_RIGHT)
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
          lastEmitted = candidate;
          lastDanceAt = time;
          push(candidate, time);
        }
        return { ...s, holdProgress, waitingRelease: false };
      } else if (phase === 'reward') {
        let holdProgress = 0;
        if (s.open) {
          if (candidate !== 'OPEN_CHEST') {
            candidate = 'OPEN_CHEST';
            since = time;
          }
          holdProgress = Math.min(1, (time - since) / 650);
          if (time - since >= 650 && time - lastOpen > 1700) {
            lastOpen = time;
            push('OPEN_CHEST', time);
          }
        } else {
          candidate = null;
        }
        return { ...s, holdProgress, waitingRelease: false };
      } else if (phase === 'drive') {
        // Continuous control: smooth the raw wheel so the car does not twitch with landmark jitter.
        steer += (s.steer - steer) * 0.45;
        throttle += (s.throttle - throttle) * 0.5;
        return {
          ...s,
          steer: Math.abs(steer) < 0.03 ? 0 : steer,
          throttle: throttle < 0.08 ? 0 : throttle,
          holdProgress: 0,
          waitingRelease: false,
        };
      }
      candidate = null;
      lastEmitted = null;
      armed = false;
      previousTime = null;
      return { ...s, holdProgress: 0, waitingRelease: false };
    },
    reset(waitForRelease = false) {
      candidate = null;
      since = 0;
      lastEmitted = null;
      previousExtension = 0;
      previousTime = null;
      armed = false;
      lastOpen = -Infinity;
      lastPunch = -Infinity;
      lastDanceAt = -Infinity;
      blocked = null;
      blockNextSeen = Boolean(waitForRelease);
      steer = 0;
      throttle = 0;
    },
  };
}
