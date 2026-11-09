#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './skill-validator.mjs';
import { resolvePackRoot, resolveRunnerRoot } from './paths.mjs';
import { compareSemver } from '../lib/release-protocol.mjs';
import { validSemver } from '../lib/release-protocol.mjs';
import { safeRelativePath, noLinks, within } from '../lib/safe-files.mjs';

export { compareSemver };

export const MASTER_SCHEMA_VERSION = 1;
export const CODEX_SDK_PIN = '0.164.0';
const MANIFEST_FILE = 'manifest.json';

/** Admin-defined capability dependencies per built-in skill. */
export const SKILL_CAPABILITY_MAP = {
  excel: { required: ['lib.openpyxl', 'lib.pandas', 'lib.xlsxwriter'], optional: ['office.excel_com'] },
  word: { required: ['lib.python-docx'], optional: ['office.libreoffice'] },
  pdf: { required: ['lib.pymupdf', 'lib.pypdf', 'lib.pdfplumber', 'lib.reportlab'], optional: [] },
  powerpoint: { required: ['lib.python-pptx'], optional: ['office.libreoffice'] },
  image: { required: ['lib.pillow'], optional: ['media.opencv', 'media.ocr'] },
  'data-analysis': { required: ['lib.pandas', 'lib.numpy', 'lib.matplotlib'], optional: [] },
  coding: { required: ['git.cli', 'node.runtime'], optional: [] },
  database: { required: ['lib.psycopg'], optional: ['mcp.postgres'] },
  desktop: { required: ['mcp.desktop_browser'], optional: [] },
  browser: { required: ['mcp.desktop_browser'], optional: [] },
};

const BUILTIN_SKILL_IDS = Object.keys(SKILL_CAPABILITY_MAP);

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function safeRelative(base, target) {
  const rel = path.relative(base, target).replace(/\\/g, '/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`PATH_TRAVERSAL:${rel}`);
  return rel;
}

export async function listSkillFiles(skillDir) {
  await noLinks(skillDir);
  const files = [];
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error(`SYMLINK:${path.join(dir, entry.name)}`);
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        files.push(full);
      }
    }
  }
  await walk(skillDir);
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

export function skillContentHash(fileEntries) {
  const canonical = fileEntries.map((f) => `${f.path}:${f.sha256}`).join('\n');
  return sha256Buffer(Buffer.from(canonical, 'utf8'));
}

export async function scanSkill(packRoot, skillId, version = '1.0.0') {
  const skillDir = path.join(packRoot, skillId);
  const absFiles = await listSkillFiles(skillDir);
  const files = [];
  for (const abs of absFiles) {
    const rel = safeRelative(skillDir, abs);
    files.push({ path: rel, sha256: sha256Buffer(await fs.readFile(abs)) });
  }
  const caps = SKILL_CAPABILITY_MAP[skillId];
  if (!caps) throw new Error(`UNKNOWN_SKILL_ID:${skillId}`);
  return {
    id: skillId,
    name: skillId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    version,
    enabled: true,
    path: skillId,
    requiredCapabilities: caps.required,
    optionalCapabilities: caps.optional,
    minCodexVersion: CODEX_SDK_PIN,
    platforms: ['win32-x64'],
    files,
    contentHash: skillContentHash(files),
  };
}

export async function buildMasterManifest(packRoot, { previous = null, packVersion = previous?.packVersion || '1.0.0', skillVersions = {} } = {}) {
  if (!validSemver(packVersion)) throw Error('INVALID_PACK_VERSION');
  packRoot = path.resolve(packRoot);
  const skills = [];
  for (const id of BUILTIN_SKILL_IDS) {
    const prevSkill = previous?.skills?.find((s) => s.id === id);
    const version = skillVersions[id] || prevSkill?.version || '1.0.0';
    if (!validSemver(version)) throw Error(`INVALID_SKILL_VERSION:${id}`);
    if (prevSkill && compareSemver(version, prevSkill.version) < 0) throw Error(`SKILL_DOWNGRADE:${id}`);
    const skill = await scanSkill(packRoot, id, version);
    if (prevSkill && prevSkill.contentHash && prevSkill.contentHash !== skill.contentHash) {
      if (!prevSkill.version || compareSemver(skill.version, prevSkill.version) <= 0) {
        throw new Error(`VERSION_BUMP_REQUIRED:${id}`);
      }
    }
    skills.push(skill);
  }
  const manifest = {
    schemaVersion: MASTER_SCHEMA_VERSION,
    packVersion,
    managedBy: 'linsumi-admin',
    generatedAt: new Date().toISOString(),
    manifestContentHash: '',
    skills,
  };
  manifest.manifestContentHash = sha256Buffer(
    Buffer.from(JSON.stringify({ schemaVersion: manifest.schemaVersion, packVersion: manifest.packVersion, skills }), 'utf8'),
  );
  if (previous && manifest.manifestContentHash !== previous.manifestContentHash && compareSemver(packVersion, previous.packVersion) <= 0) throw Error('PACK_VERSION_BUMP_REQUIRED');
  return manifest;
}

export async function loadMasterManifest(packRoot) {
  const file = path.join(path.resolve(packRoot), MANIFEST_FILE);
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export function validateSemver(v) {
  return validSemver(v);
}

export async function validateMasterManifest(manifest, packRoot, libraryManifest = null) {
  const errors = [];
  if (!manifest || !Array.isArray(manifest.skills)) return { ok: false, errors: ['invalid_skills'] };
  if (!manifest || manifest.schemaVersion !== MASTER_SCHEMA_VERSION) errors.push('invalid_schema');
  if (!manifest?.managedBy || manifest.managedBy !== 'linsumi-admin') errors.push('invalid_managed_by');
  if (!validateSemver(manifest?.packVersion)) errors.push('invalid_pack_version');
  try {
    await noLinks(packRoot);
    for (const entry of await fs.readdir(packRoot)) if (entry !== MANIFEST_FILE && !BUILTIN_SKILL_IDS.includes(entry)) errors.push(`extra_pack_entry:${entry}`);
  } catch { errors.push('pack_scan_failed'); }
  const ids = new Set();
  const libIds = libraryManifest
    ? new Set(libraryManifest.capabilities.map((c) => c.id))
    : new Set(Object.values(SKILL_CAPABILITY_MAP).flatMap(c => [...c.required, ...c.optional]));

  for (const skill of manifest?.skills || []) {
    if (!skill || !BUILTIN_SKILL_IDS.includes(skill.id) || skill.path !== skill.id) { errors.push('invalid_skill_path'); continue; }
    if (ids.has(skill.id)) errors.push(`duplicate_id:${skill.id}`);
    ids.add(skill.id);
    if (!validateSemver(skill.version)) errors.push(`invalid_semver:${skill.id}`);
    if (typeof skill.enabled !== 'boolean') errors.push(`invalid_enabled:${skill.id}`);
    if (!Array.isArray(skill.platforms) || !skill.platforms.includes('win32-x64')) errors.push(`invalid_platform:${skill.id}`);
    if (!Array.isArray(skill.requiredCapabilities) || !Array.isArray(skill.optionalCapabilities)) errors.push(`invalid_dependencies:${skill.id}`);
    if (skill.path !== skill.id) errors.push(`path_mismatch:${skill.id}`);
    for (const cap of [...(Array.isArray(skill.requiredCapabilities) ? skill.requiredCapabilities : []), ...(Array.isArray(skill.optionalCapabilities) ? skill.optionalCapabilities : [])]) {
      if (libIds && !libIds.has(cap)) errors.push(`unknown_capability:${skill.id}:${cap}`);
    }
    if (!validSemver(skill.minCodexVersion) || compareSemver(CODEX_SDK_PIN, skill.minCodexVersion) < 0) {
      errors.push(`incompatible_codex:${skill.id}`);
    }
    const skillDir = path.join(packRoot, skill.path);
    let diskFiles;
    try {
      diskFiles = await listSkillFiles(skillDir);
    } catch (e) {
      errors.push(`scan_failed:${skill.id}:${e.message}`);
      continue;
    }
    if (!Array.isArray(skill.files) || !skill.files.length || !skill.files.some(f => f?.path === 'SKILL.md')) { errors.push(`invalid_files:${skill.id}`); continue; }
    const manifestPaths = new Set(skill.files.map((f) => f?.path));
    const uniquePaths = new Set();
    for (const abs of diskFiles) {
      const rel = safeRelative(skillDir, abs);
      if (!manifestPaths.has(rel)) errors.push(`extra_file:${skill.id}:${rel}`);
    }
    for (const f of skill.files || []) {
      try { safeRelativePath(f?.path); } catch { errors.push(`traversal:${skill.id}:${f?.path}`); continue; }
      if (uniquePaths.has(f.path.toLowerCase())) errors.push(`duplicate_file:${skill.id}:${f.path}`);
      uniquePaths.add(f.path.toLowerCase());
      if (!/^[a-f0-9]{64}$/.test(f.sha256)) errors.push(`invalid_hash:${skill.id}:${f.path}`);
      const target = within(skillDir, f.path);
      try {
        const hash = sha256Buffer(await fs.readFile(target));
        if (hash !== f.sha256) errors.push(`hash_mismatch:${skill.id}:${f.path}`);
      } catch {
        errors.push(`missing_file:${skill.id}:${f.path}`);
      }
    }
    if (skill.files.some(f => !f || typeof f.path !== 'string' || typeof f.sha256 !== 'string') || skill.contentHash !== skillContentHash(skill.files)) errors.push(`content_hash_mismatch:${skill.id}`);
    let text;
    try { text = await fs.readFile(path.join(skillDir, 'SKILL.md'), 'utf8'); } catch { errors.push(`missing_skill_md:${skill.id}`); continue; }
    const parsed = parseFrontmatter(text);
    if (parsed.error) errors.push(`skill_md:${skill.id}:${parsed.error}`);
    else if (parsed.meta.name !== skill.id) errors.push(`skill_name_mismatch:${skill.id}`);
  }

  for (const id of BUILTIN_SKILL_IDS) {
    if (!ids.has(id)) errors.push(`missing_skill:${id}`);
  }

  const expectedHash = sha256Buffer(
    Buffer.from(JSON.stringify({ schemaVersion: manifest.schemaVersion, packVersion: manifest.packVersion, skills: manifest.skills }), 'utf8'),
  );
  if (manifest.manifestContentHash !== expectedHash) {
    errors.push('manifest_content_hash_mismatch');
  }

  return { ok: errors.length === 0, errors };
}

export async function verifyInstalledSkill(skill, installDir) {
  const issues = [];
  try { await noLinks(installDir); } catch { return { status: 'CORRUPT', issues: ['symlink'] }; }
  if (!(await fs.stat(installDir).catch(() => null))) return { status: 'MISSING', issues: ['dir_missing'] };
  try {
    const expected = new Set(skill.files.map(f => f.path));
    expected.add('.linsumi-skill-owner');
    for (const file of await listSkillFiles(installDir)) if (!expected.has(safeRelative(installDir, file))) issues.push(`corrupt:extra:${safeRelative(installDir, file)}`);
  } catch { issues.push('corrupt:scan'); }
  for (const f of skill.files) {
    try {
      const target = await noLinks(within(installDir, f.path));
      const hash = sha256Buffer(await fs.readFile(target));
      if (hash !== f.sha256) issues.push(`corrupt:${f.path}`);
    } catch {
      issues.push(`missing:${f.path}`);
    }
  }
  if (issues.length) return { status: issues.some((i) => i.startsWith('corrupt')) ? 'CORRUPT' : 'MISSING', issues };
  return { status: 'READY', issues: [] };
}

export async function verifySkillInstallations(manifest, workspace, codexHome) {
  const results = [];
  const roots = [
    path.join(workspace, '.agents', 'skills'),
    path.join(codexHome, 'skills'),
  ];
  for (const skill of manifest.skills) {
    if (!skill.enabled) {
      results.push({ id: skill.id, status: 'DISABLED', version: skill.version });
      continue;
    }
    let worst = 'READY';
    const details = [];
    for (const root of roots) {
      const r = await verifyInstalledSkill(skill, path.join(root, skill.id));
      details.push({ root, ...r });
      if (r.status === 'CORRUPT' || (r.status === 'MISSING' && worst !== 'CORRUPT')) worst = r.status;
    }
    results.push({ id: skill.id, status: worst, version: skill.version, details });
  }
  return results;
}

async function main() {
  const cmd = process.argv[2] || 'validate';
  const packRoot = process.argv[3] ? path.resolve(process.argv[3]) : resolvePackRoot();
  const libraryPath = path.join(resolveRunnerRoot(), 'runtime', 'library-manifest.json');
  const libraryManifest = JSON.parse(await fs.readFile(libraryPath, 'utf8'));

  if (cmd === 'build') {
    let previous = null;
    try {
      previous = await loadMasterManifest(packRoot);
    } catch {}
    const packVersion = process.argv.find(a => a.startsWith('--pack-version='))?.split('=')[1];
    const skillVersions = Object.fromEntries(process.argv.filter(a => a.startsWith('--skill-version=')).map(a => a.slice(16).split('=')));
    const manifest = await buildMasterManifest(packRoot, { previous, ...(packVersion ? { packVersion } : {}), skillVersions });
    const outPath = path.join(packRoot, MANIFEST_FILE);
    await fs.writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(JSON.stringify({ ok: true, outPath, packVersion: manifest.packVersion, skills: manifest.skills.length }));
    return;
  }

  const manifest = await loadMasterManifest(packRoot);
  if (cmd === 'validate') {
    const result = await validateMasterManifest(manifest, packRoot, libraryManifest);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'verify') {
    const result = await validateMasterManifest(manifest, packRoot, libraryManifest);
    if (!result.ok) {
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify({ ok: true, packVersion: manifest.packVersion, manifestContentHash: manifest.manifestContentHash }));
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
