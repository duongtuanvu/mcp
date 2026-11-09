import fs from 'node:fs';
import path from 'node:path';
import { SPIKE_ROOT } from './paths.mjs';
import { applyEnvFileText } from '../../lib/openai-auth.mjs';

/** Load spike `.env` into process.env (does not override existing vars). Never logs values. */
export function loadSpikeEnv() {
  const file = path.join(SPIKE_ROOT, '.env');
  if (!fs.existsSync(file)) return { loaded: false, path: file };
  applyEnvFileText(fs.readFileSync(file, 'utf8'), process.env, { override: false, allowCommented: true });
  return { loaded: true, path: file };
}
