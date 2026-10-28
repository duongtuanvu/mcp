#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pythonExe, defaultLinSuMiDataRoot } from './paths.mjs';
import fs from 'node:fs/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const dataRoot = defaultLinSuMiDataRoot(process.env.LINSUMI_MCP_ROOT);
  const py = pythonExe(dataRoot);
  if (!(await fs.stat(py).catch(() => null))) {
    console.error(JSON.stringify({ pass: false, error: 'PYTHON_VENV_MISSING', hint: 'Run bootstrap with LINSUMI_ALLOW_RUNTIME_INSTALL=1' }));
    process.exitCode = 1;
    return;
  }
  const script = path.join(root, 'runtime', 'python', 'smoke_runner.py');
  const r = spawnSync(py, [script], { encoding: 'utf8', cwd: root, windowsHide: true });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  process.exitCode = r.status === 0 ? 0 : 1;
}

main();
