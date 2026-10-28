#!/usr/bin/env node
import path from 'node:path';
import { runCapabilityDoctor } from './capability-doctor.mjs';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE } from '../spikes/lib/paths.mjs';

const installRoot = process.argv[2] || process.env.LINSUMI_MCP_ROOT;
if (!installRoot) {
  console.error('Usage: node runtime/provision-all.mjs <installRoot>');
  process.exit(1);
}
if (path.resolve(installRoot).toLowerCase() === 'd:\\mcp') {
  console.error('Production D:\\mcp is protected');
  process.exit(1);
}

const allowInstall = process.env.LINSUMI_ALLOW_RUNTIME_INSTALL === '1';
const report = await runCapabilityDoctor({
  installRoot: path.resolve(installRoot),
  workspace: process.env.LINSUMI_CODEX_WORKSPACE || path.join(installRoot, 'runtime', 'codex-workspace'),
  codexHome: process.env.LINSUMI_CODEX_HOME || path.join(installRoot, 'runtime', 'codex-home'),
  allowInstall,
  provisionSkills: true,
});
console.log(JSON.stringify({ ok: true, requiredMissing: report.capabilities.filter((c) => c.status === 'MISSING').map((c) => c.id) }, null, 2));
