import fs from 'node:fs/promises';
import path from 'node:path';

export const HEALTH_SCHEMA_VERSION = 1;

export async function readInstallVersion(installRoot) {
  const file = path.join(installRoot, 'runtime', 'linsumi-version.json');
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return { version: '4.0.0', releaseId: null };
  }
}

export async function buildHealthReport({
  installRoot,
  updateState,
  doctorSummary = null,
  supervisorHealthy = true,
  gatewayStatus = 'not_tested',
}) {
  const version = await readInstallVersion(installRoot);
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
      downloadBytes: updateState?.downloadBytes || 0,
    },
    doctorOk: doctorSummary ? Boolean(doctorSummary.ok) : null,
    doctorRequiredMissing: doctorSummary?.requiredMissing?.slice(0, 20) || [],
    gatewayStatus,
    supervisorHealthy,
    codexSdk: '0.164.0',
    reportedAt: Math.floor(Date.now() / 1000),
  };
  return report;
}
