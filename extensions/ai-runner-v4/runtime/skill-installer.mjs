import fs from 'node:fs/promises';
import path from 'node:path';
import { validateSkillDir } from './skill-validator.mjs';
import {
  loadMasterManifest,
  validateMasterManifest,
  verifyInstalledSkill,
  compareSemver,
} from './skill-manifest.mjs';
import { resolvePackRoot, resolveRunnerRoot, skillInstallManifestPath, skillPackLkgDir } from './paths.mjs';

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

async function copySkillFromManifest(skill, packRoot, targetDir) {
  const sourceDir = path.join(packRoot, skill.path);
  await fs.mkdir(targetDir, { recursive: true });
  for (const f of skill.files) {
    if (f.path.includes('..')) throw new Error('PATH_TRAVERSAL_IN_MANIFEST');
    const from = safeResolve(sourceDir, f.path);
    const to = safeResolve(targetDir, f.path);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
  }
  await fs.writeFile(path.join(targetDir, OWNERSHIP), OWNER_VALUE);
}

async function backupSkillDir(skill, installDir, lkgRoot) {
  const backupRoot = path.join(lkgRoot, skill.id);
  await fs.rm(backupRoot, { recursive: true, force: true });
  try {
    await fs.access(installDir);
  } catch {
    return;
  }
  await fs.cp(installDir, backupRoot, { recursive: true, force: true });
}

async function restoreSkillFromLkg(skill, installDir, lkgRoot) {
  const backupRoot = path.join(lkgRoot, skill.id);
  await fs.rm(installDir, { recursive: true, force: true });
  try {
    await fs.cp(backupRoot, installDir, { recursive: true, force: true });
  } catch {
    throw new Error(`LKG_RESTORE_FAILED:${skill.id}`);
  }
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
 * Install/repair LinSuMi built-in skills from Master Manifest into workspace + codexHome only.
 */
export async function provisionLinSuMiSkills({
  packRoot,
  workspace,
  codexHome,
  dataRoot,
  force = false,
  repair = true,
  installRoot = null,
  allowMutate = true,
  masterManifest = null,
}) {
  if (!workspace || !codexHome) throw new Error('WORKSPACE_AND_CODEX_HOME_REQUIRED');
  if (!allowMutate) {
    return { installed: [], skipped: [], deferred: true, reason: 'job_active' };
  }

  packRoot = packRoot || resolvePackRoot(installRoot);
  const runnerBase = installRoot
    ? path.join(path.resolve(installRoot), 'extensions', 'ai-runner-v4')
    : resolveRunnerRoot();
  const libraryManifest = JSON.parse(
    await fs.readFile(path.join(runnerBase, 'runtime', 'library-manifest.json'), 'utf8'),
  );

  masterManifest = masterManifest || (await loadMasterManifest(packRoot));
  const validation = await validateMasterManifest(masterManifest, packRoot, libraryManifest);
  if (!validation.ok) throw new Error(`MASTER_MANIFEST_INVALID:${validation.errors.join(',')}`);

  const targets = [
    path.join(workspace, '.agents', 'skills'),
    path.join(codexHome, 'skills'),
  ];
  const manifestPath = dataRoot ? skillInstallManifestPath(dataRoot) : null;
  const lkgRoot = dataRoot ? skillPackLkgDir(dataRoot) : null;
  let previous = null;
  if (manifestPath) {
    try {
      previous = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    } catch {}
  }

  const installed = [];
  const skipped = [];
  const repaired = [];

  for (const skill of masterManifest.skills) {
    if (!skill.enabled) {
      skipped.push({ name: skill.id, reason: 'disabled' });
      continue;
    }

    const sourceDir = path.join(packRoot, skill.path);
    const dirValidation = await validateSkillDir(sourceDir);
    if (!dirValidation.ok) throw new Error(`SKILL_INVALID:${skill.id}:${dirValidation.issues.join(',')}`);

    let needsInstall = force;
    let needsRepair = false;

    for (const root of targets) {
      const dest = path.join(root, skill.id);
      const owner = await readOwnership(dest);
      if ((await skillPresent(dest)) && owner && owner !== OWNER_VALUE) {
        skipped.push({ name: skill.id, reason: 'user_owned', path: dest });
        needsInstall = false;
        break;
      }
      if (!(await skillPresent(dest))) {
        needsInstall = true;
        continue;
      }
      const verify = await verifyInstalledSkill(skill, dest);
      if (verify.status !== 'READY') {
        needsRepair = repair;
        needsInstall = true;
      }
      const recorded = previous?.skills?.[skill.id];
      if (recorded?.version && compareSemver(skill.version, recorded.version) > 0) {
        needsInstall = true;
      }
      if (recorded?.contentHash === skill.contentHash && verify.status === 'READY' && owner === OWNER_VALUE) {
        continue;
      }
      if (verify.status === 'READY' && owner === OWNER_VALUE && !force) continue;
      needsInstall = true;
    }

    if (skipped.some((s) => s.name === skill.id && s.reason === 'user_owned')) continue;

    if (!needsInstall && !needsRepair) {
      installed.push({ name: skill.id, skipped: true, version: skill.version, contentHash: skill.contentHash });
      continue;
    }

    if (lkgRoot) await fs.mkdir(lkgRoot, { recursive: true });
    for (const root of targets) {
      const dest = path.join(root, skill.id);
      const owner = await readOwnership(dest);
      if ((await skillPresent(dest)) && owner && owner !== OWNER_VALUE) continue;
      if (lkgRoot && (await skillPresent(dest))) await backupSkillDir(skill, dest, lkgRoot);
      try {
        await fs.rm(dest, { recursive: true, force: true });
        await copySkillFromManifest(skill, packRoot, dest);
        const verify = await verifyInstalledSkill(skill, dest);
        if (verify.status !== 'READY') throw new Error(`VERIFY_FAILED:${skill.id}`);
      } catch (error) {
        if (lkgRoot) await restoreSkillFromLkg(skill, dest, lkgRoot).catch(() => {});
        throw error;
      }
    }
    if (needsRepair) repaired.push(skill.id);
    installed.push({ name: skill.id, version: skill.version, contentHash: skill.contentHash, repaired: needsRepair });
  }

  const manifest = {
    version: 3,
    packVersion: masterManifest.packVersion,
    manifestContentHash: masterManifest.manifestContentHash,
    installedAt: new Date().toISOString(),
    workspaceSkillsRoot: path.join(workspace, '.agents', 'skills'),
    codexHomeSkillsRoot: path.join(codexHome, 'skills'),
    skills: {
      ...previous?.skills,
      ...Object.fromEntries(
        installed.filter((i) => !i.skipped).map((i) => [
          i.name,
          { version: i.version, contentHash: i.contentHash, owner: OWNER_VALUE },
        ]),
      ),
    },
    skipped,
    repaired,
  };
  if (manifestPath) {
    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  }
  return {
    installed,
    skipped,
    repaired,
    manifest,
    masterManifest,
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
