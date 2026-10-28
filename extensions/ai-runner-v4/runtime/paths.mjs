import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runnerRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveRunnerRoot(from = runnerRoot) {
  return from;
}

export function resolvePackRoot(root = runnerRoot) {
  return path.join(root, 'skill-packs');
}

export function resolveRuntimeRoot(root = runnerRoot) {
  return path.join(root, 'runtime');
}

export function defaultLinSuMiDataRoot(linsumiInstallRoot) {
  if (process.env.LINSUMI_V4_LIBRARY_DIR) return path.resolve(process.env.LINSUMI_V4_LIBRARY_DIR);
  if (linsumiInstallRoot) return path.join(path.resolve(linsumiInstallRoot), 'runtime', 'library-runtime');
  return path.join('C:', 'LinSuMi-Test', 'library-runtime-v4');
}

export function pythonVenvDir(dataRoot) {
  return path.join(dataRoot, 'python-venv');
}

export function pythonExe(dataRoot) {
  return path.join(pythonVenvDir(dataRoot), process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
}

export function skillInstallManifestPath(dataRoot) {
  return path.join(dataRoot, 'skills-install.json');
}
