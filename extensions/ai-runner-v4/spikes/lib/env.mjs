import fs from 'node:fs';
import path from 'node:path';
import { SPIKE_ROOT } from './paths.mjs';

/** Load spike `.env` into process.env (does not override existing vars). Never logs values. */
export function loadSpikeEnv() {
  const file = path.join(SPIKE_ROOT, '.env');
  if (!fs.existsSync(file)) return { loaded: false, path: file };
  const text = fs.readFileSync(file, 'utf8');
  const allowCommentedKeys = new Set(['OPENAI_API_KEY', 'CODEX_API_KEY']);
  for (const line of text.split(/\r?\n/)) {
    let trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const uncommented = trimmed.replace(/^#\s*/, '');
      const keyCandidate = uncommented.split('=')[0]?.trim();
      if (!allowCommentedKeys.has(keyCandidate)) continue;
      trimmed = uncommented;
    }
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return { loaded: true, path: file };
}
