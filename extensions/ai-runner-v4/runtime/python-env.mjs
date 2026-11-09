import path from 'node:path';
import { resolveInstallationPaths, pythonExe, pythonVenvDir } from './paths.mjs';

/** Codex/MCP-facing env fragment: isolated Python, no global PATH mutation. */
export function buildLinSuMiPythonEnv({ installRoot, codexHome, baseEnv = process.env }) {
  const { dataRoot } = resolveInstallationPaths({ installRoot, dataRoot: baseEnv.LINSUMI_V4_LIBRARY_DIR });
  const py = pythonExe(dataRoot);
  const scripts = path.join(pythonVenvDir(dataRoot), process.platform === 'win32' ? 'Scripts' : 'bin');
  const env = {
    SystemRoot: baseEnv.SystemRoot || 'C:\\Windows',
    SystemDrive: baseEnv.SystemDrive || 'C:',
    TEMP: baseEnv.TEMP || path.join(codexHome, 'tmp'),
    TMP: baseEnv.TMP || path.join(codexHome, 'tmp'),
    PATH: baseEnv.PATH || '',
    CODEX_HOME: codexHome,
    LINSUMI_PYTHON: py,
    LINSUMI_V4_LIBRARY_DIR: dataRoot,
  };
  if (installRoot) env.LINSUMI_MCP_ROOT = path.resolve(installRoot);
  // Prepend venv scripts for Codex shell only (not written to machine PATH).
  env.PATH = [scripts, env.PATH].filter(Boolean).join(path.delimiter);
  return env;
}
