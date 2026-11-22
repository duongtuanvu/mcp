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
    return { tracking: false, count: 0, answer: null, extended: [false, false, false, false] };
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
  return { tracking: true, count, answer: FINGER_ANSWER[count], extended };
}

/**
 * Debounce, track holdProgress (0..1), and require a release / neutral fist between consecutive selections.
 */
export function createHandGestureEngine(
  onGesture,
  { holdMs = 550, cooldownMs = 850, now = () => performance.now() } = {}
) {
  let candidate = null,
    candidateAt = 0,
    locked = false,
    lastFired = -Infinity,
    missingAt = null,
    requireRelease = false;

  return {
    update(points, phase) {
      const time = now(),
        info = classifyHand(points);
      if (phase !== 'question') {
        candidate = null;
        locked = false;
        missingAt = null;
        requireRelease = false;
        return { ...info, holdProgress: 0, confirmed: false };
      }
      if (!info.tracking) {
        if (missingAt === null) missingAt = time;
        if (time - missingAt > 300) {
          candidate = null;
          locked = false;
          requireRelease = false;
        }
        return { ...info, holdProgress: 0, confirmed: false };
      }
      missingAt = null;
      if (!info.answer) {
        candidate = null;
        locked = false;
        requireRelease = false;
        return { ...info, holdProgress: 0, confirmed: false };
      }
      // After a question switch, if the child is still holding their hand from the previous question,
      // wait until they briefly lower/close their hand before arming a new selection.
      if (requireRelease) {
        return { ...info, holdProgress: 0, confirmed: false, waitingRelease: true };
      }
      if (info.answer !== candidate) {
        candidate = info.answer;
        candidateAt = time;
      }
      const elapsed = Math.max(0, time - candidateAt);
      const holdProgress = locked ? 1 : Math.min(1, elapsed / Math.max(1, holdMs));
      let confirmed = false;
      if (!locked && elapsed >= holdMs && time - lastFired >= cooldownMs) {
        locked = true;
        lastFired = time;
        confirmed = true;
        onGesture({ type: info.answer, time, fingerCount: info.count });
      }
      return { ...info, holdProgress, confirmed };
    },
    reset(waitForRelease = false) {
      candidate = null;
      locked = false;
      missingAt = null;
      lastFired = -Infinity;
      candidateAt = 0;
      requireRelease = Boolean(waitForRelease);
    },
  };
}
