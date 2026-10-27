/** Classify Codex/OpenAI failures without echoing secrets. */
export function classifyCodexFailure(message) {
  const m = String(message || '').toLowerCase();
  if (!m) return 'UNKNOWN';
  if (/invalid_api_key|incorrect api key|authentication|401|unauthorized|invalid token/.test(m)) {
    return 'AUTHENTICATION';
  }
  if (/quota|insufficient_quota|billing|payment|429/.test(m)) {
    return 'QUOTA_OR_RATE_LIMIT';
  }
  if (/model|does not exist|not found|access denied|permission/.test(m) && /model|gpt|codex/.test(m)) {
    return 'MODEL_ACCESS';
  }
  if (/mcp|tool|gateway|bearer|401|streamable/.test(m)) {
    return 'MCP_CONNECTIVITY';
  }
  if (/aborted|abort|cancel/.test(m)) {
    return 'CANCELLED';
  }
  if (/timeout|timed out/.test(m)) {
    return 'TIMEOUT';
  }
  return 'OTHER';
}
