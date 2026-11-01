// PoC report locations; production paths live in lib/runtime-paths.mjs.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export { REPO_ROOT, DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE, resolveLinsumiRoot } from '../../lib/runtime-paths.mjs';
export const SPIKE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultTestRoot = process.platform === 'win32' ? path.win32.join('C:', 'LinSuMi-Test') : path.join(process.env.TMPDIR || '/tmp', 'LinSuMi-Test');
export const REPORT_DIR = process.env.LINSUMI_CODEX_POC_REPORT_DIR || path.join(defaultTestRoot, 'codex-poc-reports');
