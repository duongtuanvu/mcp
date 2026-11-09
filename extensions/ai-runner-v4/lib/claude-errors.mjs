// Only classified codes leave the SDK boundary. Never persist raw SDK errors,
// stderr, environment variables or HTTP headers (they may contain credentials).
const CODES = new Set([
  'ANTHROPIC_API_KEY_MISSING', 'ANTHROPIC_AUTH_FAILED', 'ANTHROPIC_RATE_LIMITED',
  'CLAUDE_MODEL_UNSUPPORTED', 'CLAUDE_RUNTIME_MISSING', 'CLAUDE_MCP_UNAVAILABLE',
  'CLAUDE_RESUME_UNSAFE', 'CLAUDE_SESSION_MISMATCH', 'CLAUDE_PERMISSION_REQUIRED',
  'CLAUDE_MOCK_SDK_REQUIRED', 'CLAUDE_TURN_INCOMPLETE', 'CLAUDE_EXECUTION_FAILED', 'JOB_CANCELLED',
]);

export function claudeError(code) {
  return Object.assign(new Error(CODES.has(code) ? code : 'CLAUDE_EXECUTION_FAILED'), {
    code: CODES.has(code) ? code : 'CLAUDE_EXECUTION_FAILED',
  });
}

export function classifyClaudeError(error) {
  if (CODES.has(error?.code)) return claudeError(error.code);
  const text = String(error?.message || error || '');
  if (error?.name === 'AbortError' || /JOB_CANCELLED/.test(text)) return claudeError('JOB_CANCELLED');
  if (/authentication_failed|invalid.*api.?key|\b40[13]\b/i.test(text)) return claudeError('ANTHROPIC_AUTH_FAILED');
  if (/rate_limit|\b429\b/i.test(text)) return claudeError('ANTHROPIC_RATE_LIMITED');
  if (/model_not_found|unknown model|unsupported model/i.test(text)) return claudeError('CLAUDE_MODEL_UNSUPPORTED');
  if (/No conversation found|session.*not found|resume.*refused/i.test(text)) return claudeError('CLAUDE_RESUME_UNSAFE');
  return claudeError('CLAUDE_EXECUTION_FAILED');
}

export function describeClaudeError(error) {
  const { code } = classifyClaudeError(error);
  return { code, stage: code === 'ANTHROPIC_API_KEY_MISSING' ? 'anthropic_auth_preflight' : 'claude_turn',
    httpStatus: null, relatedCode: null, safeMessage: code, detail: null,
    ...(/RESUME|SESSION|PERMISSION|INCOMPLETE/.test(code) ? { stateHint: 'needs_review' } : {}) };
}
