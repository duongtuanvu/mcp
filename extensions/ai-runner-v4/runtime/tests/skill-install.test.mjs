import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { provisionLinSuMiSkills, listInstalledSkillPaths } from '../skill-installer.mjs';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-skill-install-'));
const workspace = path.join(tmp, 'ws');
const codexHome = path.join(tmp, 'codex-home');
await provisionLinSuMiSkills({ workspace, codexHome, force: true });
const paths = await listInstalledSkillPaths(workspace, codexHome);
assert.ok(paths.length >= 20, 'expected workspace + codexHome skill paths');
assert.ok(paths.some((p) => p.includes('.agents') && p.includes('excel')));
console.log(JSON.stringify({ ok: true, paths: paths.length }));
