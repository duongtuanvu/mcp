import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runnerRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveRunnerRoot(from = runnerRoot) {
  return from;
}

export function resolvePackRoot(installRoot = null) {
  if (installRoot) return path.join(path.resolve(installRoot), 'extensions', 'ai-runner-v4', 'skill-packs');
  return path.join(runnerRoot, 'skill-packs');
}

export function resolveRuntimeRoot(root = runnerRoot) {
  return path.join(root, 'runtime');
}

export function defaultLinSuMiDataRoot(linsumiInstallRoot) {
  if (process.env.LINSUMI_V4_LIBRARY_DIR) return path.resolve(process.env.LINSUMI_V4_LIBRARY_DIR);
  if (linsumiInstallRoot) {
    return path.join(path.resolve(linsumiInstallRoot), 'runtime', 'library-runtime');
  }
  return path.join('C:', 'LinSuMi-Test', 'library-runtime-v4');
}

export function bundledPythonRoot(installRoot) {
  if (!installRoot) return null;
  return path.join(path.resolve(installRoot), 'runtime', 'bundled', 'python-win64');
}

export function bundledEmbedPython(installRoot) {
  const root = bundledPythonRoot(installRoot);
  return root ? path.join(root, 'embed', 'python.exe') : null;
}

export function bundledWheelsDir(installRoot) {
  const root = bundledPythonRoot(installRoot);
  return root ? path.join(root, 'wheels') : null;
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

export function skillPackLkgDir(dataRoot) {
  return path.join(dataRoot, 'skill-packs-lkg');
}

export function masterSkillManifestPath(packRoot) {
  return path.join(path.resolve(packRoot), 'manifest.json');
}

export function resolveInstallRoot() {
  return process.env.LINSUMI_MCP_ROOT ? path.resolve(process.env.LINSUMI_MCP_ROOT) : null;
}

export function resolveInstallationPaths(options = {}) {
  const installRoot = path.resolve(options.installRoot || process.env.LINSUMI_MCP_ROOT || path.join(runnerRoot, '../..'));
  return {
    installRoot,
    dataRoot: path.resolve(options.dataRoot || process.env.LINSUMI_V4_LIBRARY_DIR || defaultLinSuMiDataRoot(installRoot)),
    workspace: path.resolve(options.workspace || process.env.LINSUMI_CODEX_WORKSPACE || path.join(installRoot, 'runtime', 'codex-workspace')),
    codexHome: path.resolve(options.codexHome || process.env.LINSUMI_CODEX_HOME || path.join(installRoot, 'runtime', 'codex-home')),
  };
}
