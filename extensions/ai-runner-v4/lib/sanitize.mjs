const SECRET_PATTERNS = [
  /\b(sk-[A-Za-z0-9_-]{20,})\b/g,
  /\bBearer\s+[A-Za-z0-9._-]+\b/gi,
  /\bOPENAI_API_KEY\s*=\s*\S+/gi,
  /\bANTHROPIC_API_KEY\s*=\s*\S+/gi,
  /\bCODEX_API_KEY\s*=\S+/gi,
];

export function redactSecrets(text) {
  if (typeof text !== 'string') return text;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, '[REDACTED]');
  }
  return out;
}

export function sanitizeEventPayload(payload) {
  if (payload == null) return payload;
  if (typeof payload === 'string') return redactSecrets(payload.slice(0, 8000));
  try {
    const clone = JSON.parse(JSON.stringify(payload));
    return JSON.parse(redactSecrets(JSON.stringify(clone)));
  } catch {
    return { note: 'sanitize_failed' };
  }
}
