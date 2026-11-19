import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pruneWindowsReleaseStage } from './prune-windows-stage.mjs';

const esbuildRelative = 'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/node_modules/@esbuild';
const pythonRelative = 'runtime/bundled/python-win64';

async function fixture(t, { withoutWindows = false } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-prune-p1-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const esbuild = path.join(root, esbuildRelative);
  await fs.mkdir(esbuild, { recursive: true });
  const addPackage = async (name, osName, cpu) => {
    const dest = path.join(esbuild, name);
    await fs.mkdir(dest, { recursive: true });
    await fs.writeFile(path.join(dest, 'package.json'), JSON.stringify({
      name: '@esbuild/' + name, os: [osName], cpu: [cpu],
    }));
    await fs.writeFile(path.join(dest, 'native.bin'), 'binary fixture');
  };
  if (!withoutWindows) await addPackage('win32-x64', 'win32', 'x64');
  await addPackage('linux-x64', 'linux', 'x64');
  await addPackage('darwin-arm64', 'darwin', 'arm64');
  await addPackage('win32-arm64', 'win32', 'arm64');
  const python = path.join(root, pythonRelative);
  await fs.mkdir(path.join(python, 'embed'), { recursive: true });
  await fs.writeFile(path.join(python, 'embed', 'python.exe'), 'python fixture');
  await fs.writeFile(path.join(python, 'wheels.lock.json'), '{}');
  await fs.writeFile(path.join(python, 'python-embed.zip'), 'expanded build artifact');
  await fs.writeFile(path.join(python, 'get-pip.py'), 'build-time pip bootstrap');
  return { root, esbuild, python };
}

test('P1 removes only incompatible nested esbuild and Python build files', async t => {
  const { root, esbuild, python } = await fixture(t);
  const result = await pruneWindowsReleaseStage(root);
  assert.deepEqual(result, { prunedEsbuildPackages: 3, removedPythonBuildFiles: 2 });
  assert.deepEqual(await fs.readdir(esbuild), ['win32-x64']);
  await fs.access(path.join(esbuild, 'win32-x64', 'native.bin'));
  await fs.access(path.join(python, 'embed', 'python.exe'));
  await fs.access(path.join(python, 'wheels.lock.json'));
  for (const file of ['get-pip.py', 'python-embed.zip']) {
    await assert.rejects(fs.access(path.join(python, file)), { code: 'ENOENT' });
  }
  assert.deepEqual(await pruneWindowsReleaseStage(root),
    { prunedEsbuildPackages: 0, removedPythonBuildFiles: 0 });
});

test('P1 fails closed if Windows x64 esbuild is missing; no files removed', async t => {
  const { root, esbuild, python } = await fixture(t, { withoutWindows: true });
  await assert.rejects(pruneWindowsReleaseStage(root), /P1_ESBUILD_WINDOWS_BINARY_MISSING/);
  await fs.access(path.join(esbuild, 'linux-x64', 'native.bin'));
  await fs.access(path.join(python, 'get-pip.py'));
});

test('P1 fails closed on invalid platform metadata; no partial pruning', async t => {
  const { root, esbuild, python } = await fixture(t);
  await fs.writeFile(path.join(esbuild, 'darwin-arm64', 'package.json'), '{invalid-json');
  await assert.rejects(pruneWindowsReleaseStage(root), /P1_ESBUILD_METADATA_INVALID/);
  await fs.access(path.join(esbuild, 'linux-x64', 'native.bin'));
  await fs.access(path.join(python, 'python-embed.zip'));
});

test('P1 fails closed when Python runtime or wheel lock is absent', async t => {
  const { root, esbuild, python } = await fixture(t);
  await fs.rm(path.join(python, 'wheels.lock.json'));
  await assert.rejects(pruneWindowsReleaseStage(root), /P1_PYTHON_WHEEL_LOCK_MISSING/);
  await fs.access(path.join(esbuild, 'linux-x64', 'native.bin'));
  await fs.access(path.join(python, 'get-pip.py'));
});

test('P1 never removes other SDK binaries, sources or runtime content', async t => {
  const { root } = await fixture(t);
  const source = path.join(root, 'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/dist/index.js');
  const codex = path.join(root, 'extensions/ai-runner-v4/node_modules/@openai/codex-win32-x64/bin/codex.exe');
  for (const file of [source, codex]) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'runtime fixture');
  }
  await pruneWindowsReleaseStage(root);
  for (const file of [source, codex]) {
    assert.equal(await fs.readFile(file, 'utf8'), 'runtime fixture');
  }
});
