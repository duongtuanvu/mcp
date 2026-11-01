import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveInstallationPaths } from '../runtime/paths.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const DEFAULT_CODEX_HOME = resolveInstallationPaths().codexHome;
export const DEFAULT_WORKSPACE = resolveInstallationPaths().workspace;

/** LinSuMi install root (gateway secrets). Never assume repo checkout. */
export function resolveLinsumiRoot() {
  const candidates = [
    process.env.LINSUMI_MCP_ROOT,
    process.env.MCP_V2_ROOT,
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

