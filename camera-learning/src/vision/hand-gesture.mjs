/**
 * Finger counting for a SINGLE visible hand. Thumb is intentionally ignored:
 * index, middle, ring, pinky correspond to answers A, B, C, D (1–4).
 * No user video, landmarks or finger positions leave the device.
 */
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const coords = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
export const FINGER_ANSWER = Object.freeze([null, 'ANSWER_A', 'ANSWER_B', 'ANSWER_C', 'ANSWER_D']);

export function classifyHand(landmarks) {
  if (
    !Array.isArray(landmarks) ||
    landmarks.length < 21 ||
    ![0, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20].every((i) => coords(landmarks[i]))
  ) {
    return { tracking: false, count: 0, answer: null, extended: [false, false, false, false], size: 0 };
  }
  const wrist = landmarks[0],
    palmScale = Math.max(0.01, distance(wrist, landmarks[9]));
  const joints = [
    [5, 6, 8],
    [9, 10, 12],
    [13, 14, 16],
    [17, 18, 20],
  ];
  const extended = joints.map(([m, p, t]) => {
    const base = landmarks[m],
      mid = landmarks[p],
      tip = landmarks[t];
    const aX = base.x - mid.x,
      aY = base.y - mid.y,
      bX = tip.x - mid.x,
      bY = tip.y - mid.y;
    const lenA = Math.hypot(aX, aY),
      lenB = Math.hypot(bX, bY);
    if (lenA < 0.005 || lenB < 0.005) return false;
    const cosine = (aX * bX + aY * bY) / (lenA * lenB);
    return (
      cosine < -0.65 &&
      distance(wrist, tip) > distance(wrist, mid) + palmScale * 0.16 &&
      distance(base, tip) > distance(base, mid) * 1.12
    );
  });
  const count = extended.filter(Boolean).length;
  // `size`: palm length as a fraction of the frame — a rough proxy for how close the child is.
  return { tracking: true, count, answer: FINGER_ANSWER[count], extended, size: palmScale };
}

/**
 * Turns noisy per-frame finger counts into deliberate selections.
 *
 * - Debounce: a different reading (another count, or a fist) only replaces the current one after it
 *   has been seen continuously for `glitchMs`, so a single misread frame neither restarts the hold
 *   timer nor counts as "hand released". The hold timer still starts at the first frame of the new
 *   reading, so confirmation is not delayed.
 * - An answer fires after being held for `holdMs`, once. That same answer stays blocked until the
 *   child closes/lowers the hand, so a held hand never answers twice.
 * - Showing a DIFFERENT number of fingers is a deliberate new choice and arms immediately — a child
 *   who answered wrong can simply change fingers without making a fist first.
 * - reset(true) is called when a new question appears: whatever the child is still holding from the
 *   previous question is blocked until released, so it cannot leak into the new question.
 */
export function createHandGestureEngine(
  onGesture,
  { holdMs = 550, cooldownMs = 850, glitchMs = 100, now = () => performance.now() } = {}
) {
  const UNKNOWN = Symbol('unknown');
  let stable = UNKNOWN, // debounced reading: an ANSWER_* string, or null for fist / no fingers
    stableAt = 0,
    pending = UNKNOWN,
    pendingAt = 0,
    candidate = null,
    candidateAt = 0,
    blocked = null,
    blockNextSeen = false,
    lastFired = -Infinity,
    missingAt = null;

  const forgetHand = () => {
    stable = UNKNOWN;
    pending = UNKNOWN;
    candidate = null;
    blocked = null;
    blockNextSeen = false;
  };

  const debounce = (time, value) => {
    if (stable === UNKNOWN) {
      stable = value;
      stableAt = time;
      pending = UNKNOWN;
    } else if (value === stable) {
      pending = UNKNOWN;
    } else {
      if (pending !== value) {
        pending = value;
        pendingAt = time;
      }
      if (time - pendingAt >= glitchMs) {
        stable = value;
        stableAt = pendingAt;
        pending = UNKNOWN;
      }
    }
    return stable;
  };

  return {
    update(points, phase) {
      const time = now(),
        raw = classifyHand(points);
      if (phase !== 'question') {
        forgetHand();
        missingAt = null;
        return { ...raw, holdProgress: 0, confirmed: false, waitingRelease: false };
      }
      if (!raw.tracking) {
        if (missingAt === null) missingAt = time;
        // A hand that stays out of view counts as a release.
        if (time - missingAt > 300) forgetHand();
        return { ...raw, holdProgress: 0, confirmed: false, waitingRelease: false };
      }
      missingAt = null;

      const answer = debounce(time, raw.answer);
      const info = { ...raw, count: Math.max(0, FINGER_ANSWER.indexOf(answer)), answer };

      if (!answer) {
        // Fist / no fingers: everything is released and re-armed.
        candidate = null;
        blocked = null;
        blockNextSeen = false;
        return { ...info, holdProgress: 0, confirmed: false, waitingRelease: false };
      }
      if (blockNextSeen) {
        blocked = answer;
        blockNextSeen = false;
      }
      if (answer === blocked) {
        candidate = null;
        return { ...info, holdProgress: 0, confirmed: false, waitingRelease: true };
      }
      if (answer !== candidate) {
        candidate = answer;
        candidateAt = stableAt;
      }
      const elapsed = Math.max(0, time - candidateAt);
      const holdProgress = Math.min(1, elapsed / Math.max(1, holdMs));
      if (elapsed >= holdMs && time - lastFired >= cooldownMs) {
        // Update state before the callback: the game may call reset(true) from inside it.
        blocked = answer;
        candidate = null;
        lastFired = time;
        onGesture({ type: answer, time, fingerCount: info.count });
        return { ...info, holdProgress: 1, confirmed: true, waitingRelease: false };
      }
      return { ...info, holdProgress, confirmed: false, waitingRelease: false };
    },
    reset(waitForRelease = false) {
      // Forget the debounced reading too, so a hand held across the reset starts a fresh hold.
      stable = UNKNOWN;
      pending = UNKNOWN;
      candidate = null;
      candidateAt = 0;
      blocked = null;
      missingAt = null;
      lastFired = -Infinity;
      blockNextSeen = Boolean(waitForRelease);
    },
  };
}
