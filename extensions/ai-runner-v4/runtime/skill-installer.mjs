import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validateSkillDir } from './skill-validator.mjs';
import { resolvePackRoot, skillInstallManifestPath } from './paths.mjs';

const SKILL_FILE = 'SKILL.md';
const OWNERSHIP = '.linsumi-skill-owner';
const OWNER_VALUE = 'linsumi-v4-pack';

function safeResolve(base, relative) {
  const baseResolved = path.resolve(base);
  const target = path.resolve(base, relative);
  if (target !== baseResolved && !target.startsWith(baseResolved + path.sep)) {
    throw new Error('PATH_TRAVERSAL');
  }
  return target;
}

async function copySkillDir(sourceDir, targetDir) {
  await fs.mkdir(targetDir, { recursive: true });
  for (const entry of await fs.readdir(sourceDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('SYMLINK_IN_SKILL_PACK');
    const from = path.join(sourceDir, entry.name);
    const to = safeResolve(targetDir, entry.name);
    if (entry.isDirectory()) await copySkillDir(from, to);
    else if (entry.isFile()) await fs.copyFile(from, to);
  }
  await fs.writeFile(path.join(targetDir, OWNERSHIP), OWNER_VALUE);
}

async function hashFile(filePath) {
  return createHash('sha256').update(await fs.readFile(filePath)).digest('hex');
}

async function readOwnership(skillDir) {
  try {
    return (await fs.readFile(path.join(skillDir, OWNERSHIP), 'utf8')).trim();
  } catch {
    return null;
  }
}

async function skillPresent(skillDir) {
  try {
    await fs.access(path.join(skillDir, SKILL_FILE));
    return true;
  } catch {
    return false;
  }
}

/**
 * Install LinSuMi skill packs into Codex-discoverable locations (workspace + isolated codexHome).
 * Never overwrites user-owned or unknown skills.
 */
export async function provisionLinSuMiSkills({
  packRoot,
  workspace,
  codexHome,
  dataRoot,
  force = false,
  installRoot = null,
}) {
  if (!workspace || !codexHome) throw new Error('WORKSPACE_AND_CODEX_HOME_REQUIRED');
  packRoot = packRoot || resolvePackRoot(installRoot);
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
  const skipped = [];
  const packDirs = (await fs.readdir(packRoot, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => d.name);

  for (const name of packDirs) {
    const source = path.join(packRoot, name);
    const validation = await validateSkillDir(source);
    if (!validation.ok) throw new Error(`SKILL_INVALID:${name}:${validation.issues.join(',')}`);

    const sourceHash = await hashFile(path.join(source, SKILL_FILE));
    const recorded = previous?.skills?.[name];
    let needsInstall = force;

    for (const root of targets) {
      const dest = path.join(root, name);
      if (!(await skillPresent(dest))) {
        needsInstall = true;
        continue;
      }
      const owner = await readOwnership(dest);
      const destHash = await hashFile(path.join(dest, SKILL_FILE));
      if (owner && owner !== OWNER_VALUE) {
        skipped.push({ name, reason: 'user_owned', path: dest });
        needsInstall = false;
        break;
      }
      if (owner !== OWNER_VALUE && destHash !== sourceHash) {
        skipped.push({ name, reason: 'unknown_modified', path: dest });
        needsInstall = false;
        break;
      }
      if (recorded?.sha256 === sourceHash && destHash === sourceHash && owner === OWNER_VALUE) {
        continue;
      }
      needsInstall = true;
    }

    if (!needsInstall) {
      if (!skipped.some((s) => s.name === name)) installed.push({ name, skipped: true, sha256: sourceHash });
      continue;
    }
    if (skipped.some((s) => s.name === name)) continue;

    for (const root of targets) {
      const dest = path.join(root, name);
      const owner = await readOwnership(dest);
      if ((await skillPresent(dest)) && owner && owner !== OWNER_VALUE) continue;
      if ((await skillPresent(dest)) && !owner && !force) {
        throw new Error(`SKILL_COLLISION:${name}:${dest}`);
      }
      await fs.rm(dest, { recursive: true, force: true });
      await copySkillDir(source, dest);
    }
    installed.push({ name, sha256: sourceHash, version: '1.0.0' });
  }

  const manifest = {
    version: 2,
    installedAt: new Date().toISOString(),
    workspaceSkillsRoot: path.join(workspace, '.agents', 'skills'),
    codexHomeSkillsRoot: path.join(codexHome, 'skills'),
    skills: {
      ...previous?.skills,
      ...Object.fromEntries(installed.filter((i) => !i.skipped).map((i) => [i.name, { sha256: i.sha256, version: i.version, owner: OWNER_VALUE }])),
    },
    skipped,
  };
  if (manifestPath) {
    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  }
  return {
    installed,
    skipped,
    manifest,
    discoveryNote: 'Filesystem provision verified; MODEL_SKILL_SELECTION_NOT_TESTED without paid Codex turn',
  };
}

export async function listInstalledSkillPaths(workspace, codexHome) {
  const paths = [];
  for (const root of [path.join(workspace, '.agents', 'skills'), path.join(codexHome, 'skills')]) {
    try {
      for (const name of await fs.readdir(root)) {
        const skillPath = path.join(root, name, SKILL_FILE);
        try {
          await fs.access(skillPath);
          paths.push(skillPath);
        } catch {}
      }
    } catch {}
  }
  return [...new Set(paths)];
}
