import fs from 'node:fs';
import { createHash } from 'node:crypto';

export function runPostVerify(job) {
  const verify = job.verify;
  if (!verify || typeof verify !== 'object') {
    return { ok: true, checks: [] };
  }
  const checks = [];
  if (verify.fileMustExist) {
    const ok = fs.existsSync(verify.fileMustExist);
    checks.push({ type: 'file_exists', path: verify.fileMustExist, ok });
  }
  if (verify.fileContains && verify.fileMustExist) {
    const text = fs.existsSync(verify.fileMustExist)
      ? fs.readFileSync(verify.fileMustExist, 'utf8')
      : '';
    const ok = text.includes(verify.fileContains);
    checks.push({ type: 'file_contains', needle: verify.fileContains, ok });
  }
  if (verify.sha256 && verify.fileMustExist && fs.existsSync(verify.fileMustExist)) {
    const hash = createHash('sha256').update(fs.readFileSync(verify.fileMustExist)).digest('hex');
    const ok = hash === verify.sha256;
    checks.push({ type: 'sha256', expected: verify.sha256, actual: hash, ok });
  }
  const ok = checks.every((c) => c.ok);
  return { ok, checks };
}
