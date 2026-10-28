#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bundledEmbedPython,
  bundledWheelsDir,
  defaultLinSuMiDataRoot,
  pythonExe,
  pythonVenvDir,
} from '../paths.mjs';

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

async function exists(p) {
  try {
    await fs.stat(p);
    return true;
  } catch {
    return false;
  }
}

export async function ensurePythonVenv({ dataRoot, allowInstall = false, installRoot = null } = {}) {
  const root = dataRoot || defaultLinSuMiDataRoot(installRoot);
  const venv = pythonVenvDir(root);
  const py = pythonExe(root);
  const req = path.join(path.dirname(fileURLToPath(import.meta.url)), 'requirements.txt');
  const readyMarker = path.join(venv, '.linsumi-venv-ready');

  if ((await exists(py)) && (await exists(readyMarker))) {
    return { venv, python: py, created: false };
  }
  if (!allowInstall) {
    return { venv, python: py, created: false, missing: true };
  }

  const bundled = installRoot ? bundledEmbedPython(installRoot) : null;
  const wheels = installRoot ? bundledWheelsDir(installRoot) : null;
  const launcher =
    (bundled && (await exists(bundled)) && bundled) ||
    process.env.LINSUMI_PYTHON ||
    null;

  if (!launcher) throw new Error('BUNDLED_PYTHON_MISSING');

  if (!(await exists(venv))) {
    const venvTry = spawnSync(launcher, ['-m', 'venv', venv], { encoding: 'utf8', windowsHide: true });
    if (venvTry.status !== 0) {
      if (!wheels || !(await exists(wheels))) throw new Error('VENV_UNAVAILABLE');
      run(launcher, ['-m', 'pip', 'install', '--no-index', '--find-links', wheels, 'virtualenv']);
      run(launcher, ['-m', 'virtualenv', venv]);
    }
  }

  if (wheels && (await exists(wheels))) {
    run(py, ['-m', 'pip', 'install', '--no-index', '--find-links', wheels, '-r', req]);
  } else if (process.env.LINSUMI_ALLOW_ONLINE_PIP === '1') {
    run(py, ['-m', 'pip', 'install', '-r', req]);
  } else {
    throw new Error('OFFLINE_WHEELS_MISSING');
  }

  await fs.writeFile(readyMarker, new Date().toISOString());
  return { venv, python: py, created: true, offline: Boolean(wheels) };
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
