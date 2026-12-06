/** Screen-normalized world coordinates; y is the point touching the ground. */
export const HUB_SPOTS = Object.freeze({
  builder: Object.freeze({ x: .20, y: .37 }),
  dance: Object.freeze({ x: .80, y: .37 }),
  driving: Object.freeze({ x: .20, y: .73 }),
  arena: Object.freeze({ x: .80, y: .73 }),
});
export const HUB_START = Object.freeze({ x: .5, y: .72 });
export function clampHubPoint(x, y) {
  return {x: Math.max(.10, Math.min(.90, x)), y: Math.max(.25, Math.min(.89, y))};
}
export function advanceHub(point, vx, vy, dt, ratio = 1) {
  const r = Math.max(.45, Math.min(3, ratio));
  const n = Math.max(1, Math.hypot(vx, vy));
  return clampHubPoint(point.x + vx / n * .36 * dt / r, point.y + vy / n * .36 * dt);
}
export function nearestHubZone(point, ratio = 1) {
  let best = null, distance = .115;
  for (const [id, spot] of Object.entries(HUB_SPOTS)) {
    const d = Math.hypot((point.x - spot.x) * Math.max(.6, Math.min(2, ratio)), point.y - spot.y);
    if (d < distance) { best = id; distance = d; }
  }
  return best;
}
