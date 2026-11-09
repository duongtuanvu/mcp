import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMasterManifest,
  validateMasterManifest,
  loadMasterManifest,
  verifyInstalledSkill,
  scanSkill,
} from '../runtime/skill-manifest.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packRoot = path.join(repoRoot, 'skill-packs');

const libraryManifest = JSON.parse(
  await fs.readFile(path.join(repoRoot, 'runtime', 'library-manifest.json'), 'utf8'),
);

const built1 = await buildMasterManifest(packRoot);
const built2 = await buildMasterManifest(packRoot, { previous: built1 });
assert.equal(built1.manifestContentHash, built2.manifestContentHash, 'builder deterministic');

const valid = await validateMasterManifest(built1, packRoot, libraryManifest);
assert.equal(valid.ok, true, valid.errors?.join(', '));

const dup = structuredClone(built1);
dup.skills.push({ ...dup.skills[0], id: dup.skills[0].id });
const dupResult = await validateMasterManifest(dup, packRoot, libraryManifest);
assert.equal(dupResult.ok, false);

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-manifest-'));
const ws = path.join(tmp, 'ws');
const codexHome = path.join(tmp, 'codex');
const dataRoot = path.join(tmp, 'data');
await fs.mkdir(path.join(ws, '.agents', 'skills'), { recursive: true });
await fs.mkdir(path.join(codexHome, 'skills'), { recursive: true });
await fs.cp(packRoot, path.join(tmp, 'packs'), { recursive: true });
const tmpPack = path.join(tmp, 'packs');
await provisionLinSuMiSkills({
  packRoot: tmpPack,
  workspace: ws,
  codexHome,
  dataRoot,
  force: true,
});

const excel = built1.skills.find((s) => s.id === 'excel');
const excelDir = path.join(ws, '.agents', 'skills', 'excel');
let verify = await verifyInstalledSkill(excel, excelDir);
assert.equal(verify.status, 'READY');

await fs.writeFile(path.join(excelDir, 'SKILL.md'), 'corrupt', 'utf8');
verify = await verifyInstalledSkill(excel, excelDir);
assert.equal(verify.status, 'CORRUPT');

await provisionLinSuMiSkills({
  packRoot: tmpPack,
  workspace: ws,
  codexHome,
  dataRoot,
  repair: true,
});
verify = await verifyInstalledSkill(excel, excelDir);
assert.equal(verify.status, 'READY');

const manifestOnDisk = await loadMasterManifest(packRoot);
assert.equal(manifestOnDisk.skills.length, 10);

console.log(JSON.stringify({ ok: true, tests: 'skill-manifest-suite' }));
