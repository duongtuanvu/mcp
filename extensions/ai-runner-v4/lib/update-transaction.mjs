import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { readUpdateArchive } from './update-archive.mjs';
import { containsPrivateKeyMaterial } from './release-private-key-guard.mjs';
import { checkedRoot, noLinks, within, writeJson, readJson, atomicWrite, safeRelativePath, treeDigest } from './safe-files.mjs';
import { verifyManifestWithPinnedKeys } from '../client/release-trust.mjs';
import { compareSemver } from './release-protocol.mjs';
import { readInstallVersion } from '../client/health-report.mjs';
import { validateMasterManifest, listSkillFiles, SKILL_CAPABILITY_MAP } from '../runtime/skill-manifest.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const txRoot = root => path.join(root, 'runtime', 'update-transaction');
const journalFile = root => path.join(txRoot(root), 'journal.json');
const VERSION = 'runtime/linsumi-version.json';
const MANAGED_ROOT_FILES = new Set(['README.md', 'README-VI.md', 'README-V2.md', 'RELEASE-NOTES-LINSUMI-V2.md', 'ARCHITECTURE-V2.md', 'check-mcp.cmd', 'check-mcp.sh', 'client-stdio.cmd', 'client-stdio.sh', 'doctor.cmd', 'doctor.sh', 'gateway-start.cmd', 'gateway-start.sh', 'gateway-stop.cmd', 'gateway-stop.sh', 'mcp.cmd', 'mcp.sh', 'run-aggregate.cmd', 'run-aggregate.sh', 'setup.cmd', 'setup.sh', 'setup-v2.cmd', 'Monitor-Control.cmd', 'start.cmd', 'start.sh', 'start-v2.cmd', 'status.cmd', 'status.sh', 'stop.cmd', 'stop.sh'].map(s => s.toLowerCase()));

export function allowedUpdatePath(rel, type) {
  safeRelativePath(rel);
  const name = rel.toLowerCase();
  if (['settings.json', 'databases.json', 'clients.json', 'device.json', 'device-info.json', 'gateway-token', 'oauth-config.json', 'oauth-clients.json', 'oauth-refresh.json'].includes(path.posix.basename(name))) return false;
  if (/^extensions\/(?!ai-runner-v4\/|hybrid\/|dashboard\/|provision\/)/.test(name)) return false;
  const publicCa = name === 'runtime/bundled/python-win64/embed/lib/site-packages/pip/_vendor/certifi/cacert.pem';
  if (name.split('/').some(p => ['secrets', 'logs', 'profiles', '.git', 'test', 'tests', 'fixtures'].includes(p)) || (/\.(pem|key|pfx|p12)$/.test(name) && !publicCa) || /(^|\/)\.env(?:\.|$)/.test(name)) return false;
  if (name.endsWith('/trusted-release-keys.json') || name.endsWith('/gateway-port.json') || name.endsWith('/monitor-config.json') || name.endsWith('/public-config.json')) return false;
  if (type === 'skills') return name.startsWith('extensions/ai-runner-v4/skill-packs/');
  if (type === 'runtime') return name.startsWith('runtime/bundled/') || name.startsWith('extensions/ai-runner-v4/node_modules/');
  if (MANAGED_ROOT_FILES.has(name) || ['packaging/setup-v4.ps1', 'packaging/uninstall-v4.ps1', 'packaging/configure.ps1', 'packaging/readme-v4.md', 'cloud-monitor/src/claim-protocol.mjs', 'cloud-monitor/src/activity-protocol.mjs', 'cloud-monitor/public/action-context.mjs'].includes(name) || /^cloud-monitor\/client\/[^/]+\.(mjs|ps1)$/.test(name)) return true;
  return name === VERSION || name.startsWith('runtime/bundled/') || /^(extensions|mcp-gateway|mcp-local|mcp-aggregator|desktop-mcp|installer)\//.test(name);
}

export async function verifyUpdateManifest(manifest, installRoot, channel) {
  const trusted = await verifyManifestWithPinnedKeys(manifest, installRoot);
  if (!trusted.ok) throw Error(trusted.reason || 'MANIFEST_UNTRUSTED');
  if (manifest.channel !== channel) throw Error('CHANNEL_MISMATCH');
  const current = await readInstallVersion(installRoot);
  if (manifest.rolloutPolicy?.baseVersion && manifest.rolloutPolicy?.baseVersion !== current.version) throw Error('PATCH_BASE_VERSION_MISMATCH');
  if (current.channel && current.channel !== channel) throw Error('INSTALL_CHANNEL_MISMATCH');
  if (compareSemver(current.version, manifest.minimumSupportedVersion) < 0) throw Error('UNSUPPORTED_UPGRADE_PATH');
  const order = compareSemver(manifest.version, current.version);
  const currentPack = current.packVersion || (await readJson(path.join(installRoot, 'extensions/ai-runner-v4/skill-packs/manifest.json')))?.packVersion || '0.0.0';
  if (order < 0) throw Error('DOWNGRADE_BLOCKED');
  if (manifest.updateType === 'skills') {
    if (order !== 0 || compareSemver(manifest.packVersion, currentPack) <= 0) throw Error('SKILL_VERSION_NOT_NEWER');
  } else if (order === 0) throw Error('VERSION_NOT_NEWER');
  if (manifest.packVersion && compareSemver(manifest.packVersion, currentPack) < 0) throw Error('SKILL_DOWNGRADE_BLOCKED');
  if (current.releaseId === manifest.releaseId || current.skillReleaseId === manifest.releaseId) throw Error('RELEASE_ALREADY_INSTALLED');
  return current;
}

export async function transactionState(root) { return readJson(journalFile(root)); }

export async function stageUpdate({ installRoot, artifactPath, manifest, channel }) {
  const root = await checkedRoot(installRoot);
  const current = await verifyUpdateManifest(manifest, root, channel);
  if (manifest.rolloutPolicy?.baseVersion && current.version !== manifest.rolloutPolicy?.baseVersion) throw Error('PATCH_BASE_VERSION_MISMATCH');
  const existing = await transactionState(root);
  if (existing && !['committed', 'rolled_back'].includes(existing.phase)) throw Error('RECOVERY_REQUIRED');
  const bytes = await fs.readFile(await noLinks(artifactPath));
  if (bytes.length !== manifest.artifactSize || digest(bytes) !== manifest.sha256) throw Error('ARTIFACT_INVALID');
  const archive = readUpdateArchive(bytes);
  for (const [rel,payload] of archive) if (containsPrivateKeyMaterial(payload,rel)) throw Error('PRIVATE_KEY_IN_ARTIFACT');
  const patch = JSON.parse(archive.get('patch-manifest.json')?.toString() || 'null');
  if (!patch || patch.releaseId !== manifest.releaseId || patch.version !== manifest.version || (patch.type || 'patch') !== manifest.updateType || patch.packVersion !== manifest.packVersion || (manifest.rolloutPolicy?.baseVersion && patch.baseVersion !== manifest.rolloutPolicy?.baseVersion)) throw Error('PATCH_MANIFEST_MISMATCH');
  const deletes = patch.deleteFiles || [];
  if (!Array.isArray(patch.files) || !Array.isArray(deletes)) throw Error('PATCH_FILES_INVALID');
  const changedFiles = [...patch.files, ...deletes];
  if (!changedFiles.length || changedFiles.length > 50000 || new Set(changedFiles.map(f => typeof f === 'string' ? f.toLowerCase() : null)).size !== changedFiles.length || deletes.some(f => typeof f === 'string' && f.toLowerCase() === VERSION)) throw Error('PATCH_FILES_INVALID');
  const payload = [...archive.keys()].filter(f => f !== 'patch-manifest.json');
  if (payload.length !== patch.files.length) throw Error('PATCH_EXTRA_FILES');
  for (const rel of changedFiles) {
    if (!allowedUpdatePath(rel, manifest.updateType) || (!deletes.includes(rel) && !archive.has(rel))) throw Error('PATCH_PATH_FORBIDDEN');
    const target = await noLinks(within(root, rel));
    const stat = await fs.lstat(target).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
    if (stat && !stat.isFile()) throw Error('PATCH_TARGET_NOT_FILE');
  }
  if (manifest.updateType === 'skills') {
    const master = JSON.parse(archive.get('extensions/ai-runner-v4/skill-packs/manifest.json')?.toString() || 'null');
    if (master?.packVersion !== manifest.packVersion) throw Error('SKILL_PACK_VERSION_MISMATCH');
  }
  await noLinks(txRoot(root));
  const id = randomUUID();
  const dir = path.join(txRoot(root), id);
  await fs.mkdir(dir, { recursive: true });
  const packPrefix = 'extensions/ai-runner-v4/skill-packs/';
  if (changedFiles.some(rel => rel.startsWith(packPrefix))) {
    if (!manifest.packVersion) throw Error('SIGNED_PACK_VERSION_REQUIRED');
    const oldPack = path.join(root, packPrefix), preview = path.join(dir, 'pack-preview');
    const oldMaster = await readJson(path.join(oldPack, 'manifest.json'));
    for (const skillId of Object.keys(SKILL_CAPABILITY_MAP)) {
      const source = path.join(oldPack, skillId);
      if (await fs.lstat(source).catch(() => null)) {
        await listSkillFiles(source);
        await fs.cp(source, path.join(preview, skillId), { recursive: true });
      }
    }
    if (oldMaster) await writeJson(path.join(preview, 'manifest.json'), oldMaster);
    for (const rel of patch.files.filter(f => f.startsWith(packPrefix))) await atomicWrite(within(preview, rel.slice(packPrefix.length)), archive.get(rel));
    for (const rel of deletes.filter(f => f.startsWith(packPrefix))) await fs.rm(within(preview, rel.slice(packPrefix.length)), { force: true });
    const nextMaster = await readJson(path.join(preview, 'manifest.json'));
    const libraryRel = 'extensions/ai-runner-v4/runtime/library-manifest.json';
    const libraries = archive.has(libraryRel) ? JSON.parse(archive.get(libraryRel)) : await readJson(path.join(root, libraryRel));
    const valid = await validateMasterManifest(nextMaster, preview, libraries);
    if (!valid.ok || nextMaster.packVersion !== manifest.packVersion) throw Error('UPDATE_SKILL_MANIFEST_INVALID');
    if (oldMaster) {
      const order = compareSemver(nextMaster.packVersion, oldMaster.packVersion);
      if (order < 0 || (order === 0 && nextMaster.manifestContentHash !== oldMaster.manifestContentHash)) throw Error('SKILL_PACK_DOWNGRADE');
      for (const next of nextMaster.skills) {
        const old = oldMaster.skills.find(s => s.id === next.id);
        if (old && (compareSemver(next.version, old.version) < 0 || (old.contentHash !== next.contentHash && compareSemver(next.version, old.version) <= 0))) throw Error('SKILL_VERSION_BUMP_REQUIRED');
      }
    }
  }
  const rels = [...new Set([...changedFiles, VERSION])];
  const entries = [];
  for (const rel of rels) {
    const from = await noLinks(within(root, rel));
    const old = await fs.readFile(from).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
    if (old !== null) await atomicWrite(within(path.join(dir, 'backup'), rel), old);
    const next = archive.get(rel);
    if (next) await atomicWrite(within(path.join(dir, 'staged'), rel), next);
    entries.push({ rel, existed: old !== null, oldHash: old === null ? null : digest(old), nextHash: next ? digest(next) : null, delete: deletes.includes(rel) });
  }
  const journal = { id, phase: 'prepared', manifest, current, entries, external: [] };
  await writeJson(journalFile(root), journal);
  return journal;
}

export async function activateUpdate(root) {
  root = await checkedRoot(root);
  const journal = await transactionState(root);
  if (journal?.phase !== 'prepared') throw Error('TRANSACTION_NOT_PREPARED');
  journal.phase = 'activating';
  await writeJson(journalFile(root), journal);
  for (const entry of journal.entries) {
    if (entry.delete) { await fs.rm(await noLinks(within(root, entry.rel)), { force: true }); continue; }
    if (entry.rel === VERSION || !entry.nextHash) continue;
    const bytes = await fs.readFile(await noLinks(within(path.join(txRoot(root), journal.id, 'staged'), entry.rel)));
    if (digest(bytes) !== entry.nextHash) throw Error('STAGING_CORRUPT');
    await atomicWrite(within(root, entry.rel), bytes);
  }
  const m = journal.manifest;
  const next = m.updateType === 'skills'
    ? { ...journal.current, packVersion: m.packVersion, skillReleaseId: m.releaseId }
    : { ...journal.current, version: m.version, releaseId: m.releaseId, ...(m.packVersion ? { packVersion: m.packVersion } : {}) };
  next.channel = m.channel;
  next.installedAt = new Date().toISOString();
  await writeJson(within(root, VERSION), next);
  journal.phase = 'health_check';
  await writeJson(journalFile(root), journal);
}

export async function snapshotExternal(root, files) {
  const journal = await transactionState(root);
  if (!journal || journal.phase !== 'prepared') throw Error('TRANSACTION_NOT_PREPARED');
  for (let i = 0; i < files.length; i++) {
    const file = await noLinks(path.resolve(files[i]));
    const stat = await fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
    const backup = path.join(txRoot(root), journal.id, 'external', String(i));
    if (stat) {
      if (stat.isDirectory()) {
        await assertTreeNoLinks(file);
        await fs.cp(file, backup, { recursive: true, errorOnExist: true });
      } else await atomicWrite(backup, await fs.readFile(file));
    }
    journal.external.push({ file, existed: Boolean(stat), directory: stat?.isDirectory() || false, backupIndex: i, backupHash: stat ? await treeDigest(backup, true) : null });
  }
  await writeJson(journalFile(root), journal);
}

async function assertTreeNoLinks(dir) {
  await noLinks(dir);
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw Error('SYMLINK_ESCAPE');
    if (entry.isDirectory()) await assertTreeNoLinks(path.join(dir, entry.name));
  }
}

export async function rollbackUpdate(root) {
  root = await checkedRoot(root);
  const journal = await transactionState(root);
  if (!journal) throw Error('NO_LKG');
  if (journal.phase === 'rolled_back') return false;
  if (!/^[0-9a-f-]{36}$/.test(journal.id)) throw Error('JOURNAL_INVALID');
  journal.phase = 'rolling_back';
  await writeJson(journalFile(root), journal);
  for (const entry of journal.entries) {
    if (!allowedUpdatePath(entry.rel, 'full')) throw Error('JOURNAL_PATH_INVALID');
    const to = await noLinks(within(root, entry.rel));
    if (entry.existed) {
      const old = await fs.readFile(await noLinks(within(path.join(txRoot(root), journal.id, 'backup'), entry.rel)));
      if (digest(old) !== entry.oldHash) throw Error('BACKUP_CORRUPT');
      await atomicWrite(to, old);
    } else await fs.rm(to, { force: true });
  }
  for (const entry of journal.external || []) {
    const to = await noLinks(entry.file);
    const from = await noLinks(path.join(txRoot(root), journal.id, 'external', String(entry.backupIndex)));
    if (entry.existed && await treeDigest(from) !== entry.backupHash) throw Error('EXTERNAL_BACKUP_CORRUPT');
    if ((await fs.lstat(to).catch(() => null))?.isDirectory()) await assertTreeNoLinks(to);
    await fs.rm(to, { recursive: entry.directory || !entry.existed, force: true });
    if (entry.existed) await fs.cp(from, to, { recursive: entry.directory });
  }
  journal.phase = 'rolled_back';
  await writeJson(journalFile(root), journal);
  await writeJson(path.join(root, 'runtime/last-known-good.json'), await readInstallVersion(root));
  return true;
}

export async function commitUpdate(root) {
  const journal = await transactionState(root);
  if (journal?.phase !== 'health_check') throw Error('HEALTH_CHECK_REQUIRED');
  journal.phase = 'committed';
  await writeJson(journalFile(root), journal);
  await writeJson(path.join(root, 'runtime', 'last-known-good.json'), await readInstallVersion(root));
}

export async function recoverUpdate(root) {
  const journal = await transactionState(root);
  if (!journal || ['committed', 'rolled_back'].includes(journal.phase)) return false;
  return rollbackUpdate(root);
}
