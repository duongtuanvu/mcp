// V4 source staging is isolated from the V2 packaging/stage directory.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkedRoot, noLinks } from '../extensions/ai-runner-v4/lib/safe-files.mjs';

const root = await checkedRoot(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const stage = path.join(root, 'packaging', 'stage-v4');
// Ship only the actual runtime and avoid old PoC/test scripts, while keeping
// the spikes/lib files still imported by production CodexProvider.
const excludedDirs = new Set(['.git', 'node_modules', 'secrets', 'logs', 'profiles', 'browser-profile', 'test', 'tests', 'fixtures', '__pycache__', '.pytest_cache', '.wrangler', 'coverage', 'backups', 'cache', 'bin']);
const privateFiles = new Set(['device.json', 'device-info.json', 'settings.json', 'databases.json', 'gateway-token', 'gateway-port.json', 'clients.json', 'oauth-config.json', 'oauth-clients.json', 'oauth-refresh.json', 'activation-code.txt']);
// The current CodexProvider still imports codex-runtime.mjs from spikes/lib.
// Keep its complete transitive runtime dependency set in EXE releases.
const requiredSpikeFiles = new Set([
  'extensions/ai-runner-v4/spikes/lib/codex-runtime.mjs',
  'extensions/ai-runner-v4/spikes/lib/paths.mjs',
  'extensions/ai-runner-v4/spikes/lib/gateway.mjs',
  'extensions/ai-runner-v4/spikes/lib/tool-profiles.mjs',
  'extensions/ai-runner-v4/spikes/lib/mcp-tool-filter-proxy.mjs',
]);
async function copy(relative) {
  const source = path.join(root, relative), dest = path.join(stage, relative);
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw Error('PACKAGE_SYMLINK');
  const name = path.basename(source).toLowerCase(), rel = relative.replaceAll('\\', '/');
  if (stat.isDirectory()) {
    if (excludedDirs.has(name) || (['runtime', 'python'].includes(name) && !rel.startsWith('extensions/ai-runner-v4/runtime'))) return;
    for (const item of await fs.readdir(source)) await copy(path.join(relative, item));
  } else if (stat.isFile()) {
    if (rel.startsWith('extensions/ai-runner-v4/spikes/') && !requiredSpikeFiles.has(rel)) return;
    if (privateFiles.has(name) || /\.(pem|key|pfx|p12|token|zip|exe|pyc|log|bak)$/.test(name) || name === '.env' || (name.startsWith('.env.') && name !== '.env.example') || name.endsWith('.test.mjs') || /^(test_|diag_)/.test(name) || (rel.startsWith('desktop-mcp/') && /^dev_.*\.py$/i.test(name))) return;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(source, dest);
  }
}
await noLinks(stage);
await fs.rm(stage, { recursive: true, force: true });
await fs.mkdir(stage, { recursive: true });
for (const dir of ['mcp-gateway', 'mcp-local', 'mcp-aggregator', 'desktop-mcp', 'installer', 'extensions']) await copy(dir);
// Windows EXE ships the V4 PowerShell entrypoint from packaging/, not the
// obsolete root setup.cmd/setup-v2.cmd or Linux/developer launch scripts.
const obsoleteRootLaunchers=new Set(['setup.cmd','setup-v2.cmd','setup-parallel-test.cmd','start-v2.cmd']);
for (const name of await fs.readdir(root)) {
  if (name.toLowerCase().endsWith('.cmd') && !obsoleteRootLaunchers.has(name.toLowerCase())) await copy(name);
}
for (const rel of ['cloud-monitor/client', 'cloud-monitor/src/claim-protocol.mjs', 'cloud-monitor/src/activity-protocol.mjs', 'cloud-monitor/public/action-context.mjs']) await copy(rel);
console.log('V4 source stage prepared');
