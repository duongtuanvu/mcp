import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { artifactFixture, installFixture } from './phase7-fixtures.mjs';

const mcpRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const helper = path.join(mcpRoot, 'extensions', 'hybrid', 'update-helper.mjs');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-skills-patch-'));
const installRoot = await installFixture();
const rel = 'extensions/ai-runner-v4/skill-packs/excel/SKILL.md';
const skillFile = path.join(installRoot, rel);
await fs.mkdir(path.dirname(skillFile), { recursive: true });
const original = await fs.readFile(skillFile, 'utf8');
await fs.writeFile(skillFile, original, 'utf8');
await fs.mkdir(path.join(tmp, 'patch'), { recursive: true });
const patched = original + '\n<!-- Admin patched body -->\n';
const patchSkillFile = path.join(tmp, 'patch', ...rel.split('/'));
await fs.mkdir(path.dirname(patchSkillFile), { recursive: true });
await fs.writeFile(patchSkillFile, patched, 'utf8');
const patchManifest = {
  type: 'skills',
  version: '4.0.1',
  releaseId: 'test-skills-1',
  packVersion: '1.0.1',
  files: [rel],
};
await fs.writeFile(path.join(tmp, 'patch', 'patch-manifest.json'), JSON.stringify(patchManifest), 'utf8');
const zipPath = path.join(tmp, 'patch.zip');
if (process.platform === 'win32') {
  spawnSync('powershell.exe', [
    '-NoProfile', '-Command',
    `Set-Location '${tmp.replace(/'/g, "''")}\\patch'; Compress-Archive -Path patch-manifest.json,extensions -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
  ], { stdio: 'inherit' });
} else {
  spawnSync('zip', ['-rq', zipPath, '.'], { cwd: path.join(tmp, 'patch'), stdio: 'inherit' });
}
await fs.mkdir(path.join(installRoot, 'runtime'), { recursive: true });
await fs.writeFile(
  path.join(installRoot, 'runtime', 'linsumi-version.json'),
  JSON.stringify({ version: '4.0.0', releaseId: null }),
  'utf8',
);

// The helper now requires the same authenticated manifest as the agent.
const signed = await artifactFixture(installRoot, { type: 'skills', files: { [rel]: patched } });
const signedPath = path.join(tmp, 'signed-release.json');
await fs.writeFile(signedPath, JSON.stringify(signed.manifest));
const apply = spawnSync(process.execPath, [helper, '--apply', signed.artifactPath, installRoot, signedPath, 'staging'], { encoding: 'utf8' });
assert.equal(apply.status, 0, apply.stderr || apply.stdout);
assert.equal(await fs.readFile(skillFile, 'utf8'), patched);

const rollback = spawnSync(process.execPath, [helper, '--rollback', installRoot], { encoding: 'utf8' });
assert.equal(rollback.status, 0, rollback.stderr || rollback.stdout);
assert.equal(await fs.readFile(skillFile, 'utf8'), original);

console.log(JSON.stringify({ ok: true, tests: 'skill-update-rollback' }));
