import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMasterManifest,
  validateMasterManifest,
  CODEX_SDK_PIN,
  compareSemver,
} from '../runtime/skill-manifest.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
import { verifyManifestWithPinnedKeys } from '../client/release-trust.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mcpRoot = path.resolve(repoRoot, '..', '..');
const packRoot = path.join(repoRoot, 'skill-packs');
const libraryManifest = JSON.parse(
  await fs.readFile(path.join(repoRoot, 'runtime', 'library-manifest.json'), 'utf8'),
);
const base = await buildMasterManifest(packRoot);

const badSemver = structuredClone(base);
badSemver.skills[0].version = 'not-a-version';
assert.equal((await validateMasterManifest(badSemver, packRoot, libraryManifest)).ok, false);

const badCap = structuredClone(base);
badCap.skills[0].requiredCapabilities = ['lib.nonexistent_package'];
assert.equal((await validateMasterManifest(badCap, packRoot, libraryManifest)).ok, false);

const badCodex = structuredClone(base);
badCodex.skills[0].minCodexVersion = '99.0.0';
assert.equal((await validateMasterManifest(badCodex, packRoot, libraryManifest)).ok, false);

const traversal = structuredClone(base);
traversal.skills[0].files[0].path = '../evil.txt';
assert.equal((await validateMasterManifest(traversal, packRoot, libraryManifest)).ok, false);

const tmpPack = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-pack-build-'));
await fs.cp(packRoot, tmpPack, { recursive: true });
const prev = JSON.parse(await fs.readFile(path.join(tmpPack, 'manifest.json'), 'utf8'));
await fs.appendFile(path.join(tmpPack, 'excel', 'SKILL.md'), '\n<!-- change -->', 'utf8');
let bumped = false;
try {
  await buildMasterManifest(tmpPack, { previous: prev });
} catch (e) {
  assert.match(e.message, /VERSION_BUMP_REQUIRED/);
  bumped = true;
}
assert.equal(bumped, true);

const ws = path.join(tmpPack, 'ws');
const codexHome = path.join(tmpPack, 'codex');
const dataRoot = path.join(tmpPack, 'data');
await fs.mkdir(path.join(ws, '.agents', 'skills'), { recursive: true });
await fs.mkdir(path.join(codexHome, 'skills'), { recursive: true });
const deferred = await provisionLinSuMiSkills({
  packRoot: tmpPack,
  workspace: ws,
  codexHome,
  dataRoot,
  allowMutate: false,
});
assert.equal(deferred.deferred, true);

const untrusted = await verifyManifestWithPinnedKeys(
  {
    signingKeyId: 'missing-key',
    channel: 'stable',
    version: '1.0.0',
    releaseId: 'x',
    sha256: '0'.repeat(64),
    artifactSize: 1,
    artifactUrl: 'https://example.invalid/x.zip',
    updateType: 'skills',
    signature: 'invalid',
  },
  mcpRoot,
);
assert.equal(untrusted.ok, false);

assert.ok(compareSemver(CODEX_SDK_PIN, '0.164.0') === 0);

console.log(JSON.stringify({ ok: true, tests: 'skill-manifest-extended' }));
