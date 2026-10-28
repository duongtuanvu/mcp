#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultLinSuMiDataRoot, pythonExe, pythonVenvDir } from '../paths.mjs';

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(' ')} failed: ${result.stderr || result.stdout || result.error?.message}`,
    );
  }
  return result.stdout;
}

export async function ensurePythonVenv({ dataRoot, allowInstall = false, installRoot = null } = {}) {
  const root = dataRoot || defaultLinSuMiDataRoot(installRoot);
  const venv = pythonVenvDir(root);
  const py = pythonExe(root);
  const req = path.join(path.dirname(fileURLToPath(import.meta.url)), 'requirements.txt');

  const readyMarker = path.join(venv, '.linsumi-venv-ready');
  if (await fs.stat(py).then(() => true).catch(() => false)) {
    if (await fs.stat(readyMarker).then(() => true).catch(() => false)) {
      return { venv, python: py, created: false };
    }
  }
  if (!allowInstall) {
    return { venv, python: py, created: false, missing: true };
  }

  const launcher = process.env.LINSUMI_PYTHON || 'python';
  run(launcher, ['-m', 'venv', venv]);
  run(py, ['-m', 'pip', 'install', '--upgrade', 'pip']);
  run(py, ['-m', 'pip', 'install', '-r', req]);
  await fs.writeFile(readyMarker, new Date().toISOString());
  return { venv, python: py, created: true };
}

if (process.argv[1]?.endsWith('bootstrap-venv.mjs')) {
  const allow = process.argv.includes('--install');
  ensurePythonVenv({ allowInstall: allow, installRoot: process.env.LINSUMI_MCP_ROOT })
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
