import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { loadMasterManifest, validateMasterManifest, verifyInstalledSkill, listSkillFiles, compareSemver } from './skill-manifest.mjs';
import { resolvePackRoot, resolveRunnerRoot, skillInstallManifestPath, skillPackLkgDir } from './paths.mjs';
import { noLinks, within, writeJson, readJson, atomicWrite, acquireMaintenanceLock, treeDigest } from '../lib/safe-files.mjs';

const OWNERSHIP = '.linsumi-skill-owner';
const OWNER_VALUE = 'linsumi-v4-pack';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const targetKey = dir => hash(path.resolve(dir).toLowerCase());

async function exists(file) { return fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; return null; }); }
async function owner(dir) { return fs.readFile(await noLinks(path.join(dir, OWNERSHIP)), 'utf8').then(s => s.trim()).catch(e => { if (e.code !== 'ENOENT') throw e; return null; }); }

async function restore(journal, stateRoot) {
  for (const entry of journal.entries) {
    const dest = await noLinks(entry.dest);
    const backup = await noLinks(path.join(stateRoot, journal.id, entry.key));
    if (entry.existed && await treeDigest(backup) !== entry.backupHash) throw Error('SKILL_BACKUP_CORRUPT');
    if (await exists(dest)) { await listSkillFiles(dest); await fs.rm(dest, { recursive: true, force: true }); }
    if (entry.existed) await fs.cp(backup, dest, { recursive: true });
  }
  const ledger = path.join(path.dirname(stateRoot), 'skills-install.json');
  if (journal.previousManifest) await writeJson(ledger, journal.previousManifest);
  else await fs.rm(await noLinks(ledger), { force: true });
  await writeJson(path.join(stateRoot, 'journal.json'), { ...journal, phase: 'rolled_back' });
}

export async function recoverSkillProvision(dataRoot) {
  const stateRoot = skillPackLkgDir(dataRoot);
  const journal = await readJson(path.join(stateRoot, 'journal.json'));
  if (journal && !['committed', 'rolled_back'].includes(journal.phase)) await restore(journal, stateRoot);
}

export async function provisionLinSuMiSkills(options) {
  const { workspace, codexHome, installRoot = null, force = false, repair = true, maintenanceLockHeld = false } = options;
  if (!workspace || !codexHome) throw Error('WORKSPACE_AND_CODEX_HOME_REQUIRED');
  if (options.allowMutate === false || options.isJobActive?.()) return { installed: [], skipped: [], repaired: [], deferred: true, reason: 'job_active' };
  const dataRoot = options.dataRoot || path.join(codexHome, '.linsumi-skill-state');
  const packRoot = options.packRoot || resolvePackRoot(installRoot);
  const gateRoot = installRoot || dataRoot;
  let unlock;
  try {
    if (!maintenanceLockHeld) unlock = await acquireMaintenanceLock(gateRoot);
    if (options.isJobActive?.()) return { installed: [], skipped: [], repaired: [], deferred: true, reason: 'job_active' };
    await noLinks(dataRoot);
    await recoverSkillProvision(dataRoot);
    const runnerBase = installRoot ? path.join(path.resolve(installRoot), 'extensions/ai-runner-v4') : resolveRunnerRoot();
    const libraries = await readJson(path.join(runnerBase, 'runtime/library-manifest.json'));
    const masterManifest = options.masterManifest || await loadMasterManifest(packRoot);
    const validation = await validateMasterManifest(masterManifest, packRoot, libraries);
    if (!validation.ok) throw Error(`MASTER_MANIFEST_INVALID:${validation.errors.join(',')}`);
    const manifestPath = skillInstallManifestPath(dataRoot);
    const previous = await readJson(manifestPath);
    if (previous?.packVersion && compareSemver(masterManifest.packVersion, previous.packVersion) < 0) throw Error('SKILL_PACK_DOWNGRADE');
    const roots = [...new Set([path.join(workspace, '.agents/skills'), path.join(codexHome, 'skills'), ...(options.includeClaude ? [path.join(workspace, '.claude/skills')] : [])].map(p => path.resolve(p)))];
    const installed = [], skipped = [], repaired = [], plans = [];
    const records = { ...previous?.targets };
    for (const skill of masterManifest.skills) {
      if (!skill.enabled) { skipped.push({ name: skill.id, reason: 'disabled' }); continue; }
      let changed = false, wasRepaired = false;
      for (const root of roots) {
        const dest = await noLinks(path.join(root, skill.id));
        const key = targetKey(dest), present = await exists(dest), ownership = await owner(dest);
        const recorded = previous?.targets?.[key];
        // A missing marker is owned only with a ledger tied to this exact target.
        const owned = ownership === OWNER_VALUE || (!ownership && recorded?.owner === OWNER_VALUE);
        if (present && !owned) { skipped.push({ name: skill.id, path: dest, reason: 'user_owned' }); continue; }
        const old = recorded || (ownership === OWNER_VALUE ? previous?.skills?.[skill.id] : null);
        if (old?.version && compareSemver(skill.version, old.version) < 0) throw Error(`SKILL_DOWNGRADE:${skill.id}`);
        if (old?.version && old.contentHash !== skill.contentHash && compareSemver(skill.version, old.version) <= 0) throw Error(`VERSION_BUMP_REQUIRED:${skill.id}`);
        const integrity = await verifyInstalledSkill(skill, dest);
        if (present && integrity.status !== 'READY' && !repair && !force) { skipped.push({ name: skill.id, path: dest, reason: 'repair_disabled' }); continue; }
        records[key] = { path: dest, id: skill.id, version: skill.version, contentHash: skill.contentHash, owner: OWNER_VALUE };
        if (!force && integrity.status === 'READY' && ownership === OWNER_VALUE) continue;
        plans.push({ skill, dest, key, existed: Boolean(present) });
        changed = true;
        wasRepaired ||= Boolean(present && integrity.status !== 'READY');
      }
      if (wasRepaired) repaired.push(skill.id);
      installed.push({ name: skill.id, version: skill.version, contentHash: skill.contentHash, skipped: !changed, repaired: wasRepaired });
    }
    const stateRoot = skillPackLkgDir(dataRoot), id = randomUUID();
    const journal = { id, phase: 'prepared', previousManifest: previous, entries: plans.map(({ dest, key, existed }) => ({ dest, key, existed })) };
    // Stage all files and back up each target independently before any replacement.
    for (const plan of plans) {
      const stage = path.join(stateRoot, id, `${plan.key}-stage`);
      if (plan.existed) {
        await listSkillFiles(plan.dest);
        await fs.cp(plan.dest, path.join(stateRoot, id, plan.key), { recursive: true });
        journal.entries.find(e => e.key === plan.key).backupHash = await treeDigest(path.join(stateRoot, id, plan.key), true);
      }
      for (const file of plan.skill.files) {
        const bytes = await fs.readFile(await noLinks(within(path.join(packRoot, plan.skill.path), file.path)));
        if (hash(bytes) !== file.sha256) throw Error('SKILL_SOURCE_CHANGED');
        await atomicWrite(within(stage, file.path), bytes);
      }
      await atomicWrite(path.join(stage, OWNERSHIP), OWNER_VALUE);
    }
    if (plans.length) {
      await writeJson(path.join(stateRoot, 'journal.json'), journal);
      try {
        for (const plan of plans) {
          await noLinks(plan.dest);
          await fs.mkdir(path.dirname(plan.dest), { recursive: true });
          await fs.rm(plan.dest, { recursive: true, force: true });
          await fs.cp(path.join(stateRoot, id, `${plan.key}-stage`), plan.dest, { recursive: true });
          if ((await verifyInstalledSkill(plan.skill, plan.dest)).status !== 'READY') throw Error(`VERIFY_FAILED:${plan.skill.id}`);
        }
      } catch (e) { await restore(journal, stateRoot); throw e; }
    }
    const manifest = {
      version: 4, packVersion: masterManifest.packVersion, manifestContentHash: masterManifest.manifestContentHash,
      installedAt: plans.length ? new Date().toISOString() : previous?.installedAt || new Date().toISOString(),
      workspaceSkillsRoot: roots[0], codexHomeSkillsRoot: path.resolve(codexHome, 'skills'), targets: records,
      skills: Object.fromEntries(masterManifest.skills.filter(s => Object.values(records).some(r => r.id === s.id)).map(s => [s.id, { version: s.version, contentHash: s.contentHash, owner: OWNER_VALUE }])),
      skipped, repaired,
    };
    // Ledger write belongs to the transaction; failure restores the same originals.
    try {
      await writeJson(manifestPath, manifest);
      if (plans.length) await writeJson(path.join(stateRoot, 'journal.json'), { ...journal, phase: 'committed' });
    } catch (e) { if (plans.length) await restore(journal, stateRoot); if (previous) await writeJson(manifestPath, previous); throw e; }
    return { installed, skipped, repaired, manifest, masterManifest, discoveryNote: 'MODEL_SKILL_SELECTION_NOT_TESTED without paid Codex turn' };
  } finally { await unlock?.(); }
}

export async function listInstalledSkillPaths(workspace, codexHome) {
  const paths = [];
  for (const root of [path.join(workspace, '.agents/skills'), path.join(codexHome, 'skills')]) {
    await noLinks(root);
    for (const name of await fs.readdir(root).catch(e => { if (e.code !== 'ENOENT') throw e; return []; })) {
      const file = await noLinks(path.join(root, name, 'SKILL.md'));
      if ((await exists(file))?.isFile()) paths.push(file);
    }
  }
  return [...new Set(paths)];
}
