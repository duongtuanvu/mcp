import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLinSuMiPythonEnv } from '../runtime/python-env.mjs';
import { ensurePythonVenv } from '../runtime/python/bootstrap-venv.mjs';
import { runLibrarySmokeSync } from '../runtime/evaluate-report.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const installRoot = process.env.LINSUMI_MCP_ROOT ? path.resolve(process.env.LINSUMI_MCP_ROOT) : repoRoot;
const embed = path.join(installRoot, 'runtime', 'bundled', 'python-win64', 'embed', 'python.exe');
try {
  await fs.access(embed);
} catch {
  console.log(JSON.stringify({ ok: true, skipped: true, reason: 'no bundled python at install root' }));
  process.exit(0);
}

const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-codex-env-'));
process.env.LINSUMI_V4_LIBRARY_DIR = dataRoot;
const codexHome = path.join(dataRoot, 'codex-home');
await ensurePythonVenv({ dataRoot, allowInstall: true, installRoot });

const env = buildLinSuMiPythonEnv({ installRoot, codexHome, baseEnv: { PATH: '', SystemRoot: 'C:\\Windows' } });
assert.ok(env.LINSUMI_PYTHON?.endsWith('python.exe'));
assert.ok(env.PATH.includes('Scripts'));
assert.equal(env.LINSUMI_MCP_ROOT, path.resolve(installRoot));

const smoke = runLibrarySmokeSync(dataRoot);
assert.equal(smoke.status, 0, smoke.stderr || smoke.stdout);

console.log(JSON.stringify({ ok: true, python: env.LINSUMI_PYTHON }));
