import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pythonExe, resolveRunnerRoot } from './paths.mjs';

export function evaluateDoctorReport(report, manifest) {
  const requiredIds = new Set(manifest.capabilities.filter((c) => c.required).map((c) => c.id));
  const seen = new Set(report.capabilities.map((c) => c.id));
  for (const id of requiredIds) {
    if (!seen.has(id)) {
      report.capabilities.push({ id, status: 'MISSING', detail: 'not evaluated' });
    }
  }
  const requiredMissing = [];
  const requiredDegraded = [];
  const requiredUnknown = [];
  for (const cap of report.capabilities) {
    if (!requiredIds.has(cap.id)) continue;
    if (cap.status === 'MISSING' || cap.status === 'UNSUPPORTED') requiredMissing.push(cap.id);
    if (cap.status === 'DEGRADED') requiredDegraded.push(cap.id);
    if (!['READY', 'MISSING', 'UNSUPPORTED', 'DEGRADED'].includes(cap.status)) requiredUnknown.push(cap.id);
  }
  const skillsInvalid = (report.skills || []).filter((s) => !s.ok).map((s) => s.id);
  if (report.skillPack && !report.skillPack.manifestValid) {
    skillsInvalid.push('master_manifest');
  }
  for (const row of report.skillPack?.integrity || []) {
    if (row.status === 'MISSING' || row.status === 'CORRUPT') skillsInvalid.push(row.id);
  }
  const healthStatus = requiredMissing.length || skillsInvalid.length ? 'failed' : requiredDegraded.length ? 'degraded' : requiredUnknown.length ? 'unknown' : 'healthy';
  const ok = healthStatus === 'healthy';
  return { ok, healthStatus, requiredMissing, requiredDegraded, requiredUnknown, skillsInvalid };
}

export function runLibrarySmokeSync(dataRoot, installRoot = null, { gitExecutable = null } = {}) {
  const py = pythonExe(dataRoot);
  const runnerRoot = installRoot ? path.join(installRoot, 'extensions/ai-runner-v4') : resolveRunnerRoot();
  const script = path.join(runnerRoot, 'runtime', 'python', 'smoke_runner.py');
  return spawnSync(py, [script], {
    encoding: 'utf8', windowsHide: true, cwd: runnerRoot,
    env: gitExecutable ? { ...process.env, LINSUMI_SMOKE_GIT: gitExecutable } : process.env,
  });
}
