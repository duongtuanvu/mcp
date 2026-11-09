// Bounded, per-user diagnostics for LinSuMi bootstrap / Agent supervision.
// Never store prompts, request bodies, environment variables, or credential values.
import fs from 'node:fs/promises';
import path from 'node:path';

export const AGENT_LOG_MAX_BYTES = 1024 * 1024;
export const AGENT_LOG_ARCHIVES = 3;
const SENSITIVE_NAME = /(key|secret|token|password|credential|authorization|cookie|prompt|payload|private|blob|body|session)/i;
const ALLOWED_TEXT = /^[a-zA-Z0-9 ._:/\\@()[\]-]{0,200}$/;

export function redactDiagnostic(value) {
  return String(value ?? '')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/gi, '[REDACTED_KEY]')
    .replace(/\b(?:Bearer|Basic)\s+[^\s,;]+/gi, '[REDACTED_AUTH]')
    .replace(/\b(?:OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN)\s*[:=]\s*[^\s,;}]+/gi, '[REDACTED_ENV]')
    .replace(/(["']?(?:apiKey|accessToken|refreshToken|privateKeyPem|token|secret|password|prompt|blob)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi, '$1[REDACTED]')
    .slice(0, 200);
}

function safeFields(fields) {
  const result = {};
  if (!fields || typeof fields !== 'object') return result;
  for (const [key, value] of Object.entries(fields).slice(0, 16)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key)) continue;
    if (SENSITIVE_NAME.test(key)) { result[key] = '[REDACTED]'; continue; }
    if (value === null || typeof value === 'boolean') result[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    else if (typeof value === 'string') {
      const redacted = redactDiagnostic(value);
      result[key] = ALLOWED_TEXT.test(redacted) ? redacted : '[OMITTED]';
    }
  }
  return result;
}

export function createAgentDiagnostics(stateDir, {
  fileName = 'agent-supervisor.jsonl',
  maxBytes = AGENT_LOG_MAX_BYTES,
  archives = AGENT_LOG_ARCHIVES,
} = {}) {
  if (!/^[a-zA-Z0-9_-]+\.jsonl$/.test(fileName)) throw Error('INVALID_DIAGNOSTIC_FILE_NAME');
  const dir = path.join(stateDir, 'logs');
  const file = path.join(dir, fileName);
  const max = Math.max(1024, Number(maxBytes) || AGENT_LOG_MAX_BYTES);
  const keep = Math.max(1, Math.min(5, Number(archives) || AGENT_LOG_ARCHIVES));
  let pending = Promise.resolve();

  async function append(line) {
    await fs.mkdir(dir, { recursive: true });
    const bytes = Buffer.byteLength(line);
    const current = await fs.stat(file).then(stat => stat.size).catch(error => {
      if (error.code === 'ENOENT') return 0;
      throw error;
    });
    if (current + bytes > max) {
      await fs.rm(file + '.' + keep, { force: true });
      for (let index = keep - 1; index >= 1; index--) {
        await fs.rename(file + '.' + index, file + '.' + (index + 1)).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
      await fs.rename(file, file + '.1').catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await fs.appendFile(file, line, { mode: 0o600 });
  }

  return {
    file,
    write(event, fields = {}) {
      const entry = JSON.stringify({
        at: new Date().toISOString(),
        event: String(event).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80),
        ...safeFields(fields),
      }) + '\n';
      const next = pending.then(() => append(entry));
      // Diagnostics must never crash the supervisor or block recovery.
      pending = next.catch(() => {});
      return pending;
    },
    flush() { return pending; },
  };
}

// A raw stderr line may include SDK prompts/secrets: record ONLY error class,
// Node error code, and module stack site. Never persist arbitrary stderr text.
export function formatDiagnosticStderrLine(line) {
  const text = String(line || '').trim();
  if (!text) return null;
  const error = text.match(/^((?:Error|[A-Z][A-Za-z]*(?:Error|Exception)))\b/);
  if (error) {
    const code = text.match(/\b(?:ERR_|EACCES|ENOENT|EPERM|EINVAL|ETIMEDOUT|ECONNREFUSED|ENOTFOUND)[A-Z0-9_]*\b/);
    return error[1] + (code ? ':' + code[0] : '');
  }
  const code = text.match(/^\s*code:\s*['"]?([A-Z][A-Z0-9_]{2,60})/);
  if (code) return 'code:' + code[1];
  const frame = text.match(/^at\s+(?:(?:async|new)\s+)?([A-Za-z_$][\w.$<>-]*)\s+\(/);
  if (frame) return 'at:' + frame[1].slice(0, 100);
  const internal = text.match(/^at\s+(node:internal\/[\w/.-]+)/);
  if (internal) return 'at:' + internal[1].slice(0, 100);
  return null;
}

export function captureAgentStderr(stream, diagnostics, pid, maxLines = 60) {
  let partial = '';
  let lines = 0;
  function record(text) {
    if (lines >= maxLines) return;
    const safe = formatDiagnosticStderrLine(text);
    if (!safe) return;
    lines++;
    void diagnostics.write('agent.stderr', { pid, frame: safe });
  }
  stream.on('data', buffer => {
    if (lines >= maxLines) return;
    partial += String(buffer).slice(0, 4000);
    while (partial.includes('\n') && lines < maxLines) {
      const at = partial.indexOf('\n');
      record(partial.slice(0, at));
      partial = partial.slice(at + 1);
    }
    partial = partial.slice(-4000);
  });
  stream.on('end', () => { if (partial.trim()) record(partial); partial = ''; });
  stream.on('error', () => { partial = ''; });
}
