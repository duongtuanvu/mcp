#!/usr/bin/env node
/**
 * Minimal Update Helper — runs outside the long-lived PC Agent to swap version markers and patch files.
 * Not a remote command executor; only accepts fixed CLI flags.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const installRoot = path.resolve(args.includes('--rollback') ? args[args.indexOf('--rollback') + 1] : args[args.indexOf('--apply') + 2] || '');
if (!installRoot || installRoot.toLowerCase() === 'd:\\mcp') {
  console.error('PROTECTED_OR_MISSING_ROOT');
  process.exit(1);
}

const versionsDir = path.join(installRoot, 'runtime', 'versions');
const versionFile = path.join(installRoot, 'runtime', 'linsumi-version.json');
const backupFile = path.join(installRoot, 'runtime', 'linsumi-version.previous.json');
const lkgFile = path.join(installRoot, 'runtime', 'last-known-good.json');

async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

function safeJoin(base, name) {
  const target = path.resolve(base, name);
  if (target !== path.resolve(base) && !target.startsWith(path.resolve(base) + path.sep)) {
    throw new Error('PATH_TRAVERSAL');
  }
  return target;
}

async function backupTargets(installRoot, relFiles, backupRoot) {
  await fs.mkdir(backupRoot, { recursive: true });
  for (const rel of relFiles) {
    if (typeof rel !== 'string' || rel.includes('..')) throw new Error('PATCH_PATH_INVALID');
    const from = safeJoin(installRoot, rel);
    const to = safeJoin(backupRoot, rel);
    try {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
    } catch {}
  }
}

async function restoreTargets(installRoot, backupRoot, relFiles) {
  for (const rel of relFiles) {
    const from = safeJoin(backupRoot, rel);
    const to = safeJoin(installRoot, rel);
    try {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
    } catch {}
  }
}

async function extractPatchZip(zipPath, stagingDir, installRoot) {
  await fs.mkdir(stagingDir, { recursive: true });
  if (process.platform === 'win32') {
    spawnSync('powershell.exe', [
      '-NoProfile', '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${stagingDir.replace(/'/g, "''")}' -Force`,
    ], { stdio: 'inherit' });
  } else {
    spawnSync('unzip', ['-oq', zipPath, '-d', stagingDir], { stdio: 'inherit' });
  }
  const manifest = await readJson(path.join(stagingDir, 'patch-manifest.json'));
  if (!manifest?.files?.length) throw new Error('PATCH_MANIFEST_MISSING');
  const backupRoot = path.join(installRoot, 'runtime', 'skill-packs-pre-update');
  if (manifest.type === 'skills') {
    await backupTargets(installRoot, manifest.files, backupRoot);
  }
  for (const rel of manifest.files) {
    if (typeof rel !== 'string' || rel.includes('..')) throw new Error('PATCH_PATH_INVALID');
    const from = safeJoin(stagingDir, rel);
    const to = safeJoin(installRoot, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
  }
  manifest._backupRoot = manifest.type === 'skills' ? backupRoot : null;
  return manifest;
}

async function apply() {
  const zipPath = args[args.indexOf('--apply') + 1];
  if (!zipPath) throw new Error('ARTIFACT_REQUIRED');
  const current = await readJson(versionFile, { version: '4.0.0', releaseId: null });
  await fs.writeFile(backupFile, JSON.stringify(current, null, 2));
  const staging = path.join(versionsDir, createHash('sha256').update(zipPath).digest('hex').slice(0, 16));
  const patch = await extractPatchZip(path.resolve(zipPath), staging, installRoot);
  const next = {
    version: patch.version,
    releaseId: patch.releaseId,
    installedAt: new Date().toISOString(),
  };
  await fs.writeFile(versionFile, JSON.stringify(next, null, 2));
  await fs.writeFile(lkgFile, JSON.stringify(current, null, 2));
  if (patch.type === 'skills') {
    await fs.writeFile(path.join(installRoot, 'runtime', 'last-skills-patch.json'), JSON.stringify({ files: patch.files, packVersion: patch.packVersion }, null, 2));
  }
}

async function rollback() {
  const lkg = await readJson(lkgFile) || await readJson(backupFile);
  if (!lkg) throw new Error('NO_LKG');
  await fs.writeFile(versionFile, JSON.stringify(lkg, null, 2));
  const skillsBackup = path.join(installRoot, 'runtime', 'skill-packs-pre-update');
  const patchMeta = await readJson(path.join(installRoot, 'runtime', 'last-skills-patch.json'));
  if (patchMeta?.files?.length) {
    await restoreTargets(installRoot, skillsBackup, patchMeta.files);
  }
}

try {
  if (args.includes('--rollback')) await rollback();
  else if (args.includes('--apply')) await apply();
  else throw new Error('USAGE');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
