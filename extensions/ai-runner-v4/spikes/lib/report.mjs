import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { REPORT_DIR } from './paths.mjs';

export function newReport(meta = {}) {
  return {
    startedAt: new Date().toISOString(),
    platform: process.platform,
    nodeVersion: process.version,
    arch: process.arch,
    ...meta,
    tests: [],
  };
}

export function recordTest(report, name, status, extra = {}) {
  report.tests.push({ name, status, at: new Date().toISOString(), ...extra });
}

export function finalizeReport(report) {
  report.finishedAt = new Date().toISOString();
  const statuses = new Set(report.tests.map((t) => t.status));
  if (statuses.has('FAIL')) report.overallStatus = 'FAIL';
  else if (statuses.has('BLOCKED')) report.overallStatus = 'BLOCKED';
  else report.overallStatus = 'PASS';
  return report;
}

export async function writeReport(report, filename = 'p0-latest.json') {
  await fsp.mkdir(REPORT_DIR, { recursive: true });
  const file = path.join(REPORT_DIR, filename);
  await fsp.writeFile(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return file;
}
