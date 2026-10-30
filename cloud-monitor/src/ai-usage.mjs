const FIELDS = ['input_tokens', 'output_tokens', 'cached_input_tokens', 'cache_creation_input_tokens'];

export function sanitizeUsage(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const clean = {};
  for (const field of FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, field) || value[field] == null) continue;
    const count = value[field];
    if (!Number.isSafeInteger(count) || count < 0 || count > 1_000_000_000) return null;
    clean[field] = count;
  }
  return Object.keys(clean).length ? clean : null;
}

export function usageJson(value) {
  const clean = sanitizeUsage(value);
  return clean ? JSON.stringify(clean) : null;
}
