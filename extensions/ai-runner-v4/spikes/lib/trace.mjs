import fsp from 'node:fs/promises';
import path from 'node:path';
import { REPORT_DIR } from './paths.mjs';

const REDACT = /(?:api[_-]?key|bearer|authorization|secret|token|password)\s*[:=]\s*\S+/gi;

export function sanitizeTrace(value) {
  const json = JSON.stringify(value, (_k, v) => {
    if (typeof v === 'string') return v.replace(REDACT, '[REDACTED]');
    return v;
  });
  return JSON.parse(json);
}

export async function writeEventTrace(reportId, logsByTest) {
  await fsp.mkdir(REPORT_DIR, { recursive: true });
  const file = path.join(REPORT_DIR, `events-${reportId}.json`);
  await fsp.writeFile(file, `${JSON.stringify(sanitizeTrace(logsByTest), null, 2)}\n`, 'utf8');
  return file;
}
