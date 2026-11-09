#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDependencyChecks, resolveGitForDoctor } from './dependency-check.mjs';
import { validateAllPacks } from './skill-validator.mjs';
import { loadMasterManifest, validateMasterManifest, verifySkillInstallations } from './skill-manifest.mjs';
import { provisionLinSuMiSkills, listInstalledSkillPaths } from './skill-installer.mjs';
import { ensurePythonVenv } from './python/bootstrap-venv.mjs';
import { resolveRunnerRoot, resolvePackRoot, resolveInstallationPaths } from './paths.mjs';
import { evaluateDoctorReport, runLibrarySmokeSync } from './evaluate-report.mjs';
import { acquireMaintenanceLock, serviceUpdateStatePath, writeJson } from '../lib/safe-files.mjs';

async function loadManifest(installRoot = null) {
  return JSON.parse(await fs.readFile(path.join(installRoot ? path.join(installRoot, 'extensions/ai-runner-v4') : resolveRunnerRoot(), 'runtime', 'library-manifest.json'), 'utf8'));
}

export async function runCapabilityDoctor(options = {}) {
  const { installRoot, dataRoot, workspace, codexHome } = resolveInstallationPaths(options);
  const allowInstall = Boolean(options.allowInstall || process.env.LINSUMI_ALLOW_RUNTIME_INSTALL === '1');
  const checkOnly = Boolean(options.checkOnly);
  const manifest = await loadManifest(installRoot);

  let unlock;
  try {
    if (!checkOnly && (allowInstall || options.provisionSkills !== false)) unlock = await acquireMaintenanceLock(installRoot);
    if (!checkOnly && options.provisionSkills !== false) {
      await provisionLinSuMiSkills({
        packRoot: resolvePackRoot(installRoot), workspace, codexHome, dataRoot,
        force: Boolean(options.forceSkills), installRoot,
        allowMutate: options.allowMutate !== false, maintenanceLockHeld: Boolean(unlock),
      });
    }
    if (!checkOnly && allowInstall) await ensurePythonVenv({ dataRoot, allowInstall: true, installRoot });
  } finally { await unlock?.(); }

  const packRoot = resolvePackRoot(installRoot);
  const skillValidation = await validateAllPacks(packRoot);
  let masterManifest = null;
  let masterValidation = { ok: false, errors: ['manifest_missing'] };
  let skillIntegrity = [];
  try {
    masterManifest = await loadMasterManifest(packRoot);
    masterValidation = await validateMasterManifest(masterManifest, packRoot, manifest);
    skillIntegrity = await verifySkillInstallations(masterManifest, workspace, codexHome);
  } catch (e) {
    masterValidation = { ok: false, errors: [e.message] };
  }
  const installedPaths = await listInstalledSkillPaths(workspace, codexHome);
  const expectedSkills = masterManifest?.skills?.filter((s) => s.enabled).length || skillValidation.filter((s) => s.ok).length;
  const provisionedCount = new Set(installedPaths.map((p) => path.basename(path.dirname(p)))).size;

  let librarySmoke = { status: 'NOT_TESTED', detail: 'venv missing' };
  const venv = await ensurePythonVenv({ dataRoot, allowInstall: false, installRoot });
  if (!venv.missing) {
    const gitExecutable = await resolveGitForDoctor();
    const smoke = runLibrarySmokeSync(dataRoot, installRoot, { gitExecutable });
    let failedChecks = [];
    try {
      const parsed = JSON.parse(smoke.stdout || '{}');
      failedChecks = (parsed.results || []).filter(row => row.ok !== true)
        .map(row => row.name).filter(name => typeof name === 'string'
          && /^[a-zA-Z0-9_.-]{1,80}$/.test(name)).slice(0,20);
    } catch { /* Preserve strict failure when smoke output cannot be parsed. */ }
    librarySmoke = smoke.status === 0
      ? { status: 'READY', detail: 'library-smoke pass' }
      : { status: 'MISSING', detail: failedChecks.length
        ? 'failed smoke checks: ' + failedChecks.join(', ')
        : 'library-smoke process failed' };
  }

  const checks = await runDependencyChecks({
    installRoot,
    workspace,
    codexHome,
    dataRoot,
    gatewayPort: options.gatewayPort,
    gatewayToken: options.gatewayToken,
    librarySmoke,
    provisionedSkills: provisionedCount,
    expectedSkills,
    masterManifestValid: masterValidation.ok,
    skillPackVersion: masterManifest?.packVersion,
    libraryManifest: manifest,
  });

  const report = {
    ok: false,
    generatedAt: new Date().toISOString(),
    installRoot,
    dataRoot,
    workspace,
    codexHome,
    manifestVersion: manifest.manifestVersion,
    skills: skillValidation,
    skillPack: {
      packVersion: masterManifest?.packVersion || null,
      manifestValid: masterValidation.ok,
      manifestErrors: masterValidation.errors || [],
      integrity: skillIntegrity,
    },
    capabilities: checks,
    modelSkillSelection: 'NOT_TESTED',
    versions: { codexSdk: '0.164.0', piSdk: '0.99.1' },
  };
  const summary = evaluateDoctorReport(report, manifest);
  report.ok = summary.ok;
  report.requiredMissing = summary.requiredMissing;
  report.requiredDegraded = summary.requiredDegraded;
  report.requiredUnknown = summary.requiredUnknown;
  report.healthStatus = summary.healthStatus;
  report.skillsInvalid = summary.skillsInvalid;
  return report;
}

// This executable is loaded from the newly staged files even when the updater
// itself is still the old 4.0.20 process. Keep the failing Doctor result outside
// the rollback transaction so a legacy installation can be diagnosed safely.
export function summarizeDoctorForUpdater(report) {
  const ids = xs => Array.isArray(xs) ? xs.filter(x =>
    typeof x === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(x)).slice(0,40) : [];
  return {
    schemaVersion: 1,
    checkedAt: new Date().toISOString(),
    ok: report?.ok === true,
    healthStatus: ['healthy','degraded','failed','unknown'].includes(report?.healthStatus)
      ? report.healthStatus : 'unknown',
    requiredMissing: ids(report?.requiredMissing),
    requiredDegraded: ids(report?.requiredDegraded),
    requiredUnknown: ids(report?.requiredUnknown),
    skillsInvalid: ids(report?.skillsInvalid),
    failedCapabilities: Array.isArray(report?.capabilities)
      ? report.capabilities.filter(x => x && ['MISSING','UNSUPPORTED','DEGRADED','NOT_TESTED'].includes(x.status)
        && typeof x.id === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(x.id))
        .slice(0,40).map(x => ({ id: x.id, status: x.status })) : [],
    failedSmokeChecks: report?.capabilities
      ?.find(x => x.id === 'library.functional_smoke')?.detail
      ?.startsWith('failed smoke checks: ')
        ? report.capabilities.find(x => x.id === 'library.functional_smoke').detail
          .slice('failed smoke checks: '.length).split(', ')
          .filter(x => /^[a-zA-Z0-9_.-]{1,80}$/.test(x)).slice(0,20) : [],
  };
}

export async function persistDoctorForUpdater(report, installRoot, {
  platform = process.platform, env = process.env,
} = {}) {
  if (!installRoot) return null;
  const stateFile = serviceUpdateStatePath(installRoot, { platform, env });
  if (!stateFile) return null;
  const target = path.join(path.dirname(stateFile), 'doctor-last-report.json');
  await writeJson(target, summarizeDoctorForUpdater(report));
  return target;
}

async function main() {
  const listOnly = process.argv.includes('--list');
  const json = process.argv.includes('--json') || listOnly;
  const checkOnly = process.argv.includes('--check');
  if (listOnly) {
    const manifest = await loadManifest();
    console.log(JSON.stringify(manifest.capabilities.map((c) => c.id), null, 2));
    return;
  }
  const installRoot = process.env.LINSUMI_MCP_ROOT ? path.resolve(process.env.LINSUMI_MCP_ROOT) : null;
  const report = await runCapabilityDoctor({
    checkOnly,
    provisionSkills: !checkOnly,
    installRoot,
    workspace: process.env.LINSUMI_CODEX_WORKSPACE,
    codexHome: process.env.LINSUMI_CODEX_HOME,
  });
  // Diagnostic write is best-effort: a report permission problem must never
  // change whether the install passes the original strict Doctor checks.
  await persistDoctorForUpdater(report, installRoot).catch(() => {});
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const c of report.capabilities) console.log(`${c.status.padEnd(12)} ${c.id}  ${c.detail || ''}`);
  }
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
