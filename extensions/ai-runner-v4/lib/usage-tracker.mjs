// Token counts reported by Codex SDK on turn.completed. Missing fields stay absent.
const FIELDS = ['input_tokens', 'output_tokens', 'cached_input_tokens', 'cache_creation_input_tokens'];

export function usageCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function usageSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const snapshot = {};
  for (const field of FIELDS) {
    const count = usageCount(raw[field]);
    if (count !== null) snapshot[field] = count;
  }
  return Object.keys(snapshot).length ? snapshot : null;
}

export function accumulateUsage(current, incoming) {
  const base = usageSnapshot(current);
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return base;
  const next = { ...(base || {}) };
  let seen = false;
  for (const field of FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(incoming, field)) continue;
    const count = usageCount(incoming[field]);
    if (count === null) continue;
    next[field] = (usageCount(next[field]) ?? 0) + count;
    seen = true;
  }
  if (!seen) return base;
  return next;
}
