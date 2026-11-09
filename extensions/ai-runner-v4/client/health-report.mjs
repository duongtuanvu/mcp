import fs from 'node:fs/promises';
import path from 'node:path';

export const HEALTH_SCHEMA_VERSION = 1;

export async function readInstallVersion(installRoot) {
  const file = path.join(installRoot, 'runtime', 'linsumi-version.json');
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return { version: '4.0.0', releaseId: null };
  }
}

async function readSkillInstallState(dataRoot) {
  if (!dataRoot) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(dataRoot, 'skills-install.json'), 'utf8'));
  } catch {
    return null;
  }
}

export async function buildHealthReport({
  installRoot,
  dataRoot = null,
  updateState,
  doctorSummary = null,
  supervisorHealthy = null,
  gatewayStatus = 'not_tested',
}) {
  const version = await readInstallVersion(installRoot);
  const skillState = dataRoot ? await readSkillInstallState(dataRoot) : null;
  const report = {
    schemaVersion: HEALTH_SCHEMA_VERSION,
    currentVersion: version.version,
    releaseId: version.releaseId,
    updateStatus: updateState?.status || 'idle',
    targetVersion: updateState?.targetVersion || null,
    lastSuccessAt: updateState?.lastSuccessAt || null,
    lastFailureAt: updateState?.lastFailureAt || null,
    lastErrorCode: updateState?.lastErrorCode || null,
    updateState: {
      phase: updateState?.status,
      downloadBytes: Number.isFinite(updateState?.downloadBytes) ? updateState.downloadBytes : 0,
      totalFiles: Number.isSafeInteger(updateState?.totalFiles) ? updateState.totalFiles : null,
      completedFiles: Number.isSafeInteger(updateState?.completedFiles) ? updateState.completedFiles : null,
      releaseId: updateState?.targetReleaseId || updateState?.manifest?.releaseId || null,
      errorStage: updateState?.failureStage || null,
    },
    doctorOk: doctorSummary?.healthStatus === 'unknown' ? null : typeof doctorSummary?.ok === 'boolean' ? doctorSummary.ok : null,
    healthStatus: doctorSummary?.healthStatus || (doctorSummary?.ok === true ? 'healthy' : doctorSummary?.ok === false ? 'failed' : 'unknown'),
    doctorRequiredMissing: (doctorSummary?.requiredMissing ?? (['rolled_back','needs_attention'].includes(updateState?.status) ? updateState?.doctorFailure?.requiredMissing : null) ?? []).slice(0, 20),
    gatewayStatus,
    supervisorHealthy,
    codexSdk: '0.164.0',
    skillPackVersion: skillState?.packVersion || null,
    installedSkillsCount: skillState?.skills ? Object.keys(skillState.skills).length : null,
    skillIntegrityStatus: doctorSummary?.skillsInvalid?.length ? 'degraded' : doctorSummary?.skillPack?.integrity?.length && doctorSummary.skillPack.integrity.every(s => ['READY', 'DISABLED'].includes(s.status)) ? 'ok' : 'unknown',
    lastSkillUpdateAt: skillState?.installedAt || null,
    lastSkillErrorCode: updateState?.lastErrorCode || null,
    reportedAt: Math.floor(Date.now() / 1000),
  };
  if (supervisorHealthy === false || updateState?.status === 'needs_attention') report.healthStatus = 'failed';
  else if (supervisorHealthy === null && report.healthStatus === 'healthy') report.healthStatus = 'unknown';
  return report;
}
