import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validateSkillDir } from './skill-validator.mjs';
import { resolvePackRoot, skillInstallManifestPath } from './paths.mjs';

const SKILL_FILE = 'SKILL.md';

function safeResolve(base, relative) {
  const target = path.resolve(base, relative);
  if (!target.startsWith(path.resolve(base) + path.sep) && target !== path.resolve(base)) {
    throw new Error('PATH_TRAVERSAL');
  }
  return target;
}

async function copySkillDir(sourceDir, targetDir) {
  await fs.mkdir(targetDir, { recursive: true });
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error('SYMLINK_IN_SKILL_PACK');
    const from = path.join(sourceDir, entry.name);
    const to = safeResolve(targetDir, entry.name);
    if (entry.isDirectory()) await copySkillDir(from, to);
    else if (entry.isFile()) await fs.copyFile(from, to);
  }
}

async function hashFile(filePath) {
  const data = await fs.readFile(filePath);
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Install LinSuMi skill packs into Codex-discoverable locations without touching user HOME.
 * Primary: {workspace}/.agents/skills/{name}
 * Legacy isolated: {codexHome}/skills/{name} (deprecated by Codex but scoped to LINSUMI CODEX_HOME)
 */
export async function provisionLinSuMiSkills({
  packRoot = resolvePackRoot(),
  workspace,
  codexHome,
  dataRoot,
  force = false,
}) {
  if (!workspace || !codexHome) throw new Error('WORKSPACE_AND_CODEX_HOME_REQUIRED');
  const targets = [
    path.join(workspace, '.agents', 'skills'),
    path.join(codexHome, 'skills'),
  ];
  const manifestPath = dataRoot ? skillInstallManifestPath(dataRoot) : null;
  let previous = null;
  if (manifestPath) {
    try {
      previous = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    } catch {}
  }

  const installed = [];
  const packDirs = (await fs.readdir(packRoot, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => d.name);

  for (const name of packDirs) {
    const source = path.join(packRoot, name);
    const validation = await validateSkillDir(source);
    if (!validation.ok) throw new Error(`SKILL_INVALID:${name}:${validation.issues.join(',')}`);

    if (!force && previous?.skills?.[name]?.sha256) {
      const currentHash = await hashFile(path.join(source, SKILL_FILE));
      if (previous.skills[name].sha256 === currentHash) {
        installed.push({ name, skipped: true });
        continue;
      }
    }

    for (const root of targets) {
      const dest = path.join(root, name);
      await fs.rm(dest, { recursive: true, force: true });
      await copySkillDir(source, dest);
    }
    const sha256 = await hashFile(path.join(source, SKILL_FILE));
    installed.push({ name, sha256, version: '1.0.0' });
  }

  const manifest = {
    version: 1,
    installedAt: new Date().toISOString(),
    workspaceSkillsRoot: path.join(workspace, '.agents', 'skills'),
    codexHomeSkillsRoot: path.join(codexHome, 'skills'),
    skills: Object.fromEntries(installed.filter((i) => !i.skipped).map((i) => [i.name, { sha256: i.sha256, version: i.version }])),
  };
  if (manifestPath) {
    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  }
  return { installed, manifest, discoveryNote: 'Codex 0.164.0 scans workspace .agents/skills; MODEL_SKILL_SELECTION_NOT_TESTED without paid turn' };
}

export async function listInstalledSkillPaths(workspace, codexHome) {
  const paths = [];
  for (const root of [path.join(workspace, '.agents', 'skills'), path.join(codexHome, 'skills')]) {
    try {
      const names = await fs.readdir(root);
      for (const name of names) paths.push(path.join(root, name, SKILL_FILE));
    } catch {}
  }
  return paths;
}
