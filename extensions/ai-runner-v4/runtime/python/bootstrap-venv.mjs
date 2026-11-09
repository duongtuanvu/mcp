#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { noLinks, within, readJson, acquireMaintenanceLock, checkedRoot } from '../../lib/safe-files.mjs';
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
  if (allowInstall && installRoot) await checkedRoot(installRoot);
  const root = dataRoot || defaultLinSuMiDataRoot(installRoot);
  await noLinks(root);
  const venv = pythonVenvDir(root);
  const py = pythonExe(root);
  const req = path.join(path.dirname(fileURLToPath(import.meta.url)), 'requirements.txt');
  const readyMarker = path.join(venv, '.linsumi-venv-ready');
  await noLinks(readyMarker);
  await noLinks(py);

  if ((await exists(py)) && (await exists(readyMarker))) {
    return { venv, python: py, created: false };
  }
  if (!allowInstall) {
    return { venv, python: py, created: false, missing: true };
  }

  const bundled = installRoot ? bundledEmbedPython(installRoot) : null;
  const wheels = installRoot ? bundledWheelsDir(installRoot) : null;
  if (wheels) {
    const lock = await readJson(path.join(path.dirname(wheels), 'wheels.lock.json'));
    if (!Array.isArray(lock?.wheels) || !lock.wheels.length) throw Error('OFFLINE_WHEEL_LOCK_MISSING');
    const lockedNames = new Set(lock.wheels.map(e => e.file));
    if (lock.platform !== `${process.platform}-${process.arch}` || lockedNames.size !== lock.wheels.length || (await fs.readdir(wheels)).some(name => !lockedNames.has(name))) throw Error('OFFLINE_WHEEL_INVENTORY_MISMATCH');
    for (const entry of lock.wheels) {
      if (!entry.file.endsWith('.whl') || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw Error('OFFLINE_WHEEL_LOCK_INVALID');
      const bytes = await fs.readFile(await noLinks(within(wheels, entry.file)));
      if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw Error('OFFLINE_WHEEL_HASH_MISMATCH');
    }
  }
  const launcher =
    (bundled && (await exists(bundled)) && bundled) ||
    (!installRoot && process.env.LINSUMI_PYTHON) ||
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

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const allow = process.argv.includes('--install');
  const cli = async () => {
    const root = process.env.LINSUMI_MCP_ROOT;
    const unlock = allow ? await acquireMaintenanceLock(root) : null;
    try { return await ensurePythonVenv({ allowInstall: allow, installRoot: root }); }
    finally { await unlock?.(); }
  };
  cli()
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
