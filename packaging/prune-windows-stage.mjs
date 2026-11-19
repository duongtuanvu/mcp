// Windows x64 installer-only pruning. Never mutate dependency source trees.
import fs from 'node:fs/promises';
import path from 'node:path';
import { windowsPackage } from './validate-ai-runtimes.mjs';

const ESBUILD_RELATIVE = 'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/node_modules/@esbuild';
const PYTHON_RELATIVE = 'runtime/bundled/python-win64';

async function requireFile(filename, code) {
  let stat;
  try {
    stat = await fs.lstat(filename);
  } catch (error) {
    if (error.code === 'ENOENT') throw Error(`${code}: missing ${filename}`);
    throw error;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error(`${code}: unsafe ${filename}`);
  return stat;
}

export async function pruneWindowsReleaseStage(stageRoot) {
  const stage = path.resolve(stageRoot);
  const esbuildRoot = path.join(stage, ESBUILD_RELATIVE);
  let entries;
  try {
    entries = await fs.readdir(esbuildRoot, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') throw Error(`P1_ESBUILD_ROOT_MISSING: ${esbuildRoot}`);
    throw error;
  }
  if (!entries.length) throw Error('P1_ESBUILD_EMPTY: no platform packages');

  // Preflight all packages before deletion. Unknown or unsafe metadata must never
  // be used to infer that a runtime dependency is removable.
  const foreignPackages = [];
  let windowsX64Found = false;
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      throw Error(`P1_ESBUILD_ENTRY_UNSAFE: ${entry.name}`);
    }
    const folder = path.join(esbuildRoot, entry.name);
    const metadataFile = path.join(folder, 'package.json');
    await requireFile(metadataFile, 'P1_ESBUILD_METADATA_MISSING');
    let metadata;
    try {
      metadata = JSON.parse(await fs.readFile(metadataFile, 'utf8'));
    } catch (error) {
      throw Error(`P1_ESBUILD_METADATA_INVALID: ${entry.name}: ${error.message}`);
    }
    if (metadata.name !== `@esbuild/${entry.name}` ||
        !Array.isArray(metadata.os) || !metadata.os.length ||
        !Array.isArray(metadata.cpu) || !metadata.cpu.length ||
        [...metadata.os, ...metadata.cpu].some(value => typeof value !== 'string')) {
      throw Error(`P1_ESBUILD_METADATA_INVALID: ${entry.name}: unsupported os/cpu metadata`);
    }
    const compatible = windowsPackage(metadata);
    if (entry.name === 'win32-x64') {
      if (!compatible) throw Error('P1_ESBUILD_WINDOWS_METADATA_INVALID: win32-x64');
      windowsX64Found = true;
    }
    if (!compatible) foreignPackages.push(folder);
  }
  if (!windowsX64Found) throw Error('P1_ESBUILD_WINDOWS_BINARY_MISSING: win32-x64');

  const pythonRoot = path.join(stage, PYTHON_RELATIVE);
  await requireFile(path.join(pythonRoot, 'embed', 'python.exe'), 'P1_PYTHON_RUNTIME_MISSING');
  await requireFile(path.join(pythonRoot, 'wheels.lock.json'), 'P1_PYTHON_WHEEL_LOCK_MISSING');
  const buildArtifacts = [];
  for (const name of ['python-embed.zip', 'get-pip.py']) {
    const filename = path.join(pythonRoot, name);
    const stat = await fs.lstat(filename).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stat) continue; // Safe to re-run on an already-pruned stage.
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw Error(`P1_PYTHON_BUILD_ARTIFACT_UNSAFE: ${name}`);
    }
    buildArtifacts.push(filename);
  }

  for (const folder of foreignPackages) await fs.rm(folder, { recursive: true });
  for (const filename of buildArtifacts) await fs.rm(filename);
  await requireFile(path.join(esbuildRoot, 'win32-x64', 'package.json'), 'P1_ESBUILD_WINDOWS_BINARY_MISSING');
  await requireFile(path.join(pythonRoot, 'embed', 'python.exe'), 'P1_PYTHON_RUNTIME_MISSING');
  return {
    prunedEsbuildPackages: foreignPackages.length,
    removedPythonBuildFiles: buildArtifacts.length,
  };
}
