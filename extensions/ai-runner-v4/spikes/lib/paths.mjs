import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SPIKE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(SPIKE_ROOT, '../../..');

export const DEFAULT_CODEX_HOME = process.env.LINSUMI_CODEX_HOME
  || path.join('C:', 'LinSuMi-Test', 'codex-home-v4-poc');
export const DEFAULT_WORKSPACE = process.env.LINSUMI_CODEX_WORKSPACE
  || path.join('C:', 'LinSuMi-Test', 'codex-poc-workspace');
export const REPORT_DIR = process.env.LINSUMI_CODEX_POC_REPORT_DIR
  || path.join('C:', 'LinSuMi-Test', 'codex-poc-reports');

/** LinSuMi install root (gateway secrets). Never assume repo checkout. */
export function resolveLinsumiRoot() {
  const candidates = [
    process.env.LINSUMI_MCP_ROOT,
    process.env.MCP_V2_ROOT,
    'D:\\mcp',
    REPO_ROOT,
  ].filter(Boolean);
  for (const root of candidates) {
    const normalized = path.resolve(root);
    const tokenPath = path.join(normalized, 'mcp-gateway', 'secrets', 'gateway-token');
    const portPath = path.join(normalized, 'mcp-gateway', 'gateway-port.json');
    if (fs.existsSync(tokenPath) || fs.existsSync(portPath)) {
      return normalized;
    }
  }
  return path.resolve(candidates[0] || REPO_ROOT);
}

export { SPIKE_ROOT, REPO_ROOT };
