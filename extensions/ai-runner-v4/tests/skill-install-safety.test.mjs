import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
import { fileURLToPath } from 'node:url';
import { resolvePackRoot } from '../runtime/paths.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-skill-safe-'));
const workspace = path.join(tmp, 'ws');
const codexHome = path.join(tmp, 'codex-home');
const dataRoot = path.join(tmp, 'data');
const packRoot = resolvePackRoot(repoRoot);

await provisionLinSuMiSkills({ packRoot, workspace, codexHome, dataRoot, force: true });
await provisionLinSuMiSkills({ packRoot, workspace, codexHome, dataRoot, force: false });

const userSkill = path.join(workspace, '.agents', 'skills', 'excel');
await fs.writeFile(path.join(userSkill, '.linsumi-skill-owner'), 'user-custom');
await fs.appendFile(path.join(userSkill, 'SKILL.md'), '\n<!-- user edit -->');

const second = await provisionLinSuMiSkills({ packRoot, workspace, codexHome, dataRoot, force: true });
assert.ok(second.skipped.some((s) => s.name === 'excel' && s.reason === 'user_owned'));

console.log(JSON.stringify({ ok: true, skipped: second.skipped.length }));
