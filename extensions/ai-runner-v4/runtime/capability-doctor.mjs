#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDependencyChecks } from './dependency-check.mjs';
import { validateAllPacks } from './skill-validator.mjs';
import { provisionLinSuMiSkills } from './skill-installer.mjs';
import { ensurePythonVenv } from './python/bootstrap-venv.mjs';
import { defaultLinSuMiDataRoot, resolveRunnerRoot } from './paths.mjs';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE } from '../spikes/lib/paths.mjs';

async function loadManifest() {
  const file = path.join(resolveRunnerRoot(), 'runtime', 'library-manifest.json');
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export async function runCapabilityDoctor(options = {}) {
  const installRoot = options.installRoot || process.env.LINSUMI_MCP_ROOT || null;
  const dataRoot = options.dataRoot || defaultLinSuMiDataRoot(installRoot);
  const workspace = options.workspace || process.env.LINSUMI_CODEX_WORKSPACE || DEFAULT_WORKSPACE;
  const codexHome = options.codexHome || process.env.LINSUMI_CODEX_HOME || DEFAULT_CODEX_HOME;
  const allowInstall = options.allowInstall || process.env.LINSUMI_ALLOW_RUNTIME_INSTALL === '1';

  if (options.provisionSkills !== false) {
    await provisionLinSuMiSkills({ workspace, codexHome, dataRoot, force: options.forceSkills });
  }
  const venv = await ensurePythonVenv({ dataRoot, allowInstall: allowInstall || options.allowInstall, installRoot });
  if (venv.missing) {
    // recorded via dependency checks
  }

  const skillValidation = await validateAllPacks();
  const checks = await runDependencyChecks({
    installRoot,
    workspace,
    codexHome,
    dataRoot,
    gatewayPort: options.gatewayPort,
    gatewayToken: options.gatewayToken,
  });

  const manifest = await loadManifest();
  const report = {
    generatedAt: new Date().toISOString(),
    installRoot,
    dataRoot,
    workspace,
    codexHome,
    manifestVersion: manifest.manifestVersion,
    skills: skillValidation,
    capabilities: checks,
    modelSkillSelection: 'NOT_TESTED',
  };
  return report;
}

async function main() {
  const listOnly = process.argv.includes('--list');
  const json = process.argv.includes('--json') || listOnly;
  const manifest = await loadManifest();
  if (listOnly) {
    console.log(JSON.stringify(manifest.capabilities.map((c) => c.id), null, 2));
    return;
  }
  const report = await runCapabilityDoctor({ provisionSkills: true });
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const c of report.capabilities) console.log(`${c.status.padEnd(12)} ${c.id}  ${c.detail || ''}`);
    const bad = report.capabilities.filter((c) => c.status === 'MISSING' && manifest.capabilities.find((m) => m.id === c.id)?.required);
    if (bad.length) process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
