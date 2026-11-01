#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packaging = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(packaging, '..');
if (root.toLowerCase() === 'd:\\mcp') throw new Error('PROTECTED_PRODUCTION_ROOT');
const stage = path.resolve(packaging, 'stage-v4');
if (!stage.startsWith(packaging + path.sep)) throw new Error('INVALID_STAGE_PATH');
const built = spawnSync(process.execPath, [path.join(packaging, 'stage-v4-source.mjs')], { cwd: root, stdio: 'inherit', windowsHide: true });
if (built.status !== 0) throw new Error('V4_SOURCE_STAGE_FAILED');
// The portable V4 package must run the real local MCP without npm/network at setup.
for(const component of ['mcp-local','mcp-aggregator']){
  const source=path.join(root,component,'node_modules');
  await fs.access(path.join(source,component==='mcp-local'?'tsx/package.json':'playwright-core/package.json'));
  await fs.cp(source,path.join(stage,component,'node_modules'),{recursive:true,dereference:true});
}
const modules = path.join(root, 'extensions', 'ai-runner-v4', 'node_modules', '@openai');
const target = path.join(stage, 'extensions', 'ai-runner-v4', 'node_modules', '@openai');
await fs.mkdir(target, { recursive: true });
for (const name of ['codex-sdk', 'codex', 'codex-win32-x64']) {
  const pkg = JSON.parse(await fs.readFile(path.join(modules, name, 'package.json'), 'utf8'));
  if (pkg.version !== '0.164.0' && pkg.version !== '0.164.0-win32-x64') throw new Error(`CODEX_VERSION_MISMATCH:${name}:${pkg.version}`);
  await fs.cp(path.join(modules, name), path.join(target, name), { recursive: true });
}
const binary = path.join(target, 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe');
if (!(await fs.stat(binary)).isFile()) throw new Error('CODEX_BINARY_MISSING');
const pyBundle = path.join(packaging, 'artifacts', 'python-win64');
const pyTarget = path.join(stage, 'runtime', 'bundled', 'python-win64');
try {
  await fs.access(path.join(pyBundle, 'wheels.lock.json'));
  await fs.mkdir(path.dirname(pyTarget), { recursive: true });
  await fs.cp(pyBundle, pyTarget, { recursive: true });
} catch {
  throw new Error('PYTHON_BUNDLE_MISSING: run build-python-bundle.mjs before stage-v4');
}
await fs.mkdir(path.join(stage, 'packaging'), { recursive: true });
for (const name of ['setup-v4.ps1', 'uninstall-v4.ps1']) await fs.copyFile(path.join(packaging, name), path.join(stage, 'packaging', name));
// Documentation in the distributed EXE is for end users only; internal
// packaging/README-V4.md remains available to developers in the source.
await fs.copyFile(path.join(packaging,'USER-GUIDE.md'),path.join(stage,'README.md'));
const required = [
  'mcp-local/node_modules/tsx/package.json',
  'mcp-aggregator/node_modules/playwright-core/package.json',
  'extensions/ai-runner-v4/client/pc-agent.mjs',
  'extensions/ai-runner-v4/client/pc-agent-core.mjs',
  'extensions/ai-runner-v4/runtime/library-manifest.json',
  'extensions/ai-runner-v4/spikes/lib/codex-runtime.mjs',
  'extensions/ai-runner-v4/spikes/lib/gateway.mjs',
  'extensions/ai-runner-v4/spikes/lib/paths.mjs',
  'extensions/ai-runner-v4/spikes/lib/tool-profiles.mjs',
  'extensions/ai-runner-v4/spikes/lib/mcp-tool-filter-proxy.mjs',
  'extensions/ai-runner-v4/runtime/capability-doctor.mjs',
  'extensions/ai-runner-v4/runtime/skill-installer.mjs',
  'extensions/ai-runner-v4/runtime/python/bootstrap-venv.mjs',
  'extensions/hybrid/v4-pc-agent.mjs',
  'extensions/hybrid/update-helper.mjs',
  'extensions/hybrid/gui-agent.mjs',
  'extensions/ai-runner-v4/runtime/trusted-release-keys.json',
  'mcp-aggregator/server.mjs',
  'mcp-gateway/server.mjs',
];
for (const skill of ['excel', 'word', 'pdf', 'powerpoint', 'image', 'data-analysis', 'coding', 'database', 'desktop', 'browser']) {
  required.push(`extensions/ai-runner-v4/skill-packs/${skill}/SKILL.md`);
}
required.push('extensions/ai-runner-v4/skill-packs/manifest.json');
for (const relative of required) {
  await fs.access(path.join(stage, relative));
}
console.log(JSON.stringify({ stage, codexSdk: '0.164.0', codexCli: '0.164.0', bundledBinary: true }));
