#!/usr/bin/env node
import path from 'node:path';
import { runCapabilityDoctor } from './capability-doctor.mjs';

const installRoot = process.argv[2] || process.env.LINSUMI_MCP_ROOT;
if (!installRoot) {
  console.error('Usage: node runtime/provision-all.mjs <installRoot>');
  process.exit(1);
}
if (path.resolve(installRoot).toLowerCase() === 'd:\\mcp') {
  console.error('Production D:\\mcp is protected');
  process.exit(1);
}

process.env.LINSUMI_MCP_ROOT = path.resolve(installRoot);
process.env.LINSUMI_ALLOW_RUNTIME_INSTALL = '1';
if (!process.env.LINSUMI_CODEX_HOME) {
  process.env.LINSUMI_CODEX_HOME = path.join(installRoot, 'runtime', 'codex-home');
}
if (!process.env.LINSUMI_CODEX_WORKSPACE) {
  process.env.LINSUMI_CODEX_WORKSPACE = path.join(installRoot, 'runtime', 'codex-workspace');
}

const report = await runCapabilityDoctor({
  installRoot: path.resolve(installRoot),
  workspace: process.env.LINSUMI_CODEX_WORKSPACE,
  codexHome: process.env.LINSUMI_CODEX_HOME,
  allowInstall: true,
  provisionSkills: true,
});
console.log(JSON.stringify({ ok: report.ok, requiredMissing: report.requiredMissing, requiredDegraded: report.requiredDegraded }, null, 2));
if (!report.ok) process.exit(1);
