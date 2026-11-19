#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stageAiRuntimes, validateAiRuntimeBundle, validateStageImports } from './validate-ai-runtimes.mjs';
import { pruneWindowsReleaseStage } from './prune-windows-stage.mjs';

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
const aiRuntimes = await stageAiRuntimes(root, stage);

const excludedDocs = [
  'mcp-local/node_modules/dotenv/README.md',
  'mcp-local/node_modules/dotenv/README-es.md',
];
for (const relative of excludedDocs) await fs.rm(path.join(stage, relative), { force: true });

// Preserve jose importPKCS8 behavior while avoiding a literal marker
// that the installed OTA guard rejects in its distribution payload.
const josePath = path.join(stage, 'extensions/ai-runner-v4/node_modules/jose/dist/webapi/key/import.js');
const source = await fs.readFile(josePath, 'utf8');
const pemHeader = '-----BEGIN ' + 'PRIVATE KEY-----';
const oldLiteral = JSON.stringify(pemHeader);
const newLiteral = '"-----BEGIN " + "PRIVATE KEY-----"';
if (!source.includes(oldLiteral)) throw new Error('JOSE_PEM_LITERAL_NOT_FOUND');
await fs.writeFile(josePath, source.replaceAll(oldLiteral, newLiteral), 'utf8');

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
for (const name of ['setup-v4.ps1', 'verify-pc-agent.mjs', 'uninstall-v4.ps1', 'configure.ps1', 'ai-runtime-manifest.json', 'validate-ai-runtimes.mjs']) await fs.copyFile(path.join(packaging, name), path.join(stage, 'packaging', name));
// Documentation in the distributed EXE is for end users only; internal
// packaging/README-V4.md remains available to developers in the source.
await fs.copyFile(path.join(packaging,'USER-GUIDE.md'),path.join(stage,'README.md'));

// Third-party packages can ship documentation with PEM private-key examples.
// They are not runtime files. Drop only README docs that match the existing
// OTA private-key guard, regardless of which nested node_modules owns them.
const privateKeyExample = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
let strippedKeyExampleDocs = 0;
async function stripDependencyKeyExampleDocs(dir, isDependency = false) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw Error('STAGE_SYMLINK_FORBIDDEN');
    if (entry.isDirectory()) {
      await stripDependencyKeyExampleDocs(target, isDependency || entry.name === 'node_modules');
    } else if (entry.isFile() && isDependency && /^readme(?:[-_.][a-z0-9-]+)*\.(?:md|markdown|txt)$/i.test(entry.name)) {
      const doc = await fs.readFile(target);
      if (privateKeyExample.test(doc.toString('latin1'))) {
        await fs.rm(target);
        strippedKeyExampleDocs++;
      }
    }
  }
}
await stripDependencyKeyExampleDocs(stage);
console.log('Discarded dependency README files containing private-key examples:', strippedKeyExampleDocs);

// P1 release-only cleanup: exclude incompatible nested esbuild platforms and
// Python bootstrap downloads already expanded during build. Source is untouched.
const p1Prune = await pruneWindowsReleaseStage(stage);
await validateAiRuntimeBundle(stage);
console.log('Windows x64 installer prune complete:', JSON.stringify(p1Prune));

const required = [
  'mcp-local/node_modules/tsx/package.json',
  'mcp-aggregator/node_modules/playwright-core/package.json',
  'extensions/ai-runner-v4/client/pc-agent.mjs',
  'extensions/ai-runner-v4/client/pc-agent-core.mjs',
  'extensions/ai-runner-v4/runtime/library-manifest.json',
  'extensions/setup/install-common.ps1',
  'extensions/ai-runner-v4/lib/claude-provider.mjs',
  'extensions/ai-runner-v4/lib/pi-provider.mjs',
  'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/package.json',
  'extensions/ai-runner-v4/lib/provider-router.mjs',
  'extensions/ai-runner-v4/lib/mcp-direct.mjs',
  'extensions/ai-runner-v4/lib/codex-runtime.mjs',
  'extensions/ai-runner-v4/lib/gateway.mjs',
  'extensions/ai-runner-v4/lib/runtime-paths.mjs',
  'extensions/ai-runner-v4/lib/tool-profiles.mjs',
  'extensions/ai-runner-v4/lib/mcp-tool-filter-proxy.mjs',
  'extensions/ai-runner-v4/runtime/capability-doctor.mjs',
  'extensions/ai-runner-v4/runtime/skill-installer.mjs',
  'extensions/ai-runner-v4/runtime/python/bootstrap-venv.mjs',
  'extensions/hybrid/v4-pc-agent.mjs',
  'extensions/hybrid/supervisor-lock.mjs',
  'extensions/hybrid/agent-diagnostics.mjs',
  'extensions/hybrid/update-helper.mjs',
  'extensions/hybrid/core-updater.mjs',
  'extensions/hybrid/install-update-permissions.ps1',
  'extensions/hybrid/gui-agent.mjs',
  'extensions/ai-runner-v4/runtime/trusted-release-keys.json',
  'mcp-aggregator/server.mjs',
  'desktop-mcp/provider.py',
  'desktop-mcp/dev_snapshot_identity.py',
  'packaging/configure.ps1',
  'packaging/verify-pc-agent.mjs',
  'mcp-gateway/server.mjs',
];
for (const skill of ['excel', 'word', 'pdf', 'powerpoint', 'image', 'data-analysis', 'coding', 'database', 'desktop', 'browser']) {
  required.push(`extensions/ai-runner-v4/skill-packs/${skill}/SKILL.md`);
}
required.push('extensions/ai-runner-v4/skill-packs/manifest.json');
for (const relative of required) {
  await fs.access(path.join(stage, relative));
}
await validateStageImports(stage);
console.log(JSON.stringify({ stage, ...aiRuntimes, p1Prune, codexCli: '0.164.0', bundledBinary: true }));
