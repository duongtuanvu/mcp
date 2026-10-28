import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { crc32 } from '../lib/update-archive.mjs';
import { signReleaseManifest } from '../lib/release-sign-node.mjs';
import { writeJson } from '../lib/safe-files.mjs';
import { buildMasterManifest } from '../runtime/skill-manifest.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const signingPem = await fs.readFile(path.join(repoRoot, 'cloud-monitor/test/fixtures/release-signing-key.pem'), 'utf8');
export function zipFiles(entries, { compress = false, modes = {} } = {}) {
  let offset = 0;
  const local = [], central = [];
  for (const [name, value] of Object.entries(entries)) {
    const bytes = Buffer.from(value), packed = compress ? deflateRawSync(bytes) : bytes, n = Buffer.from(name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(compress ? 8 : 0, 8);
    h.writeUInt32LE(crc32(bytes), 14); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(bytes.length, 22); h.writeUInt16LE(n.length, 26);
    local.push(h, n, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(0x314, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(compress ? 8 : 0, 10);
    c.writeUInt32LE(crc32(bytes), 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(bytes.length, 24); c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(((modes[name] || 0x81a4) << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    central.push(c, n); offset += h.length + n.length + packed.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(entries).length;
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

export async function installFixture({ doctor = 'healthy' } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-phase7-'));
  const runner = path.join(root, 'extensions/ai-runner-v4');
  for (const dir of ['lib', 'client', 'runtime', 'skill-packs']) await fs.cp(path.join(repoRoot, 'extensions/ai-runner-v4', dir), path.join(runner, dir), { recursive: true });
  await fs.mkdir(path.join(root, 'runtime'), { recursive: true });
  await writeJson(path.join(root, 'runtime/linsumi-version.json'), { version: '4.0.0', releaseId: null, packVersion: '1.0.0' });
  if (doctor !== 'real') {
    // Explicit unit-test double. Real Doctor is tested separately with offline Python.
    const code = `const e=process.env;console.log(JSON.stringify({ok:${doctor === 'healthy'},healthStatus:'${doctor === 'healthy' ? 'healthy' : 'failed'}',installRoot:e.LINSUMI_MCP_ROOT,dataRoot:e.LINSUMI_V4_LIBRARY_DIR,workspace:e.LINSUMI_CODEX_WORKSPACE,codexHome:e.LINSUMI_CODEX_HOME}));process.exitCode=${doctor === 'healthy' ? 0 : 1};`;
    await fs.writeFile(path.join(runner, 'runtime/capability-doctor.mjs'), code);
  }
  return root;
}

export async function artifactFixture(root, { type = 'patch', files = { 'extensions/hybrid/phase7.txt': 'new bytes' }, deleteFiles = [], version = type === 'skills' ? '4.0.0' : '4.0.1', releaseId = randomUUID(), patchOverrides = {}, ...overrides } = {}) {
  if (type === 'skills' && !files['extensions/ai-runner-v4/skill-packs/manifest.json']) {
    const prefix = 'extensions/ai-runner-v4/skill-packs/';
    const oldPack = path.join(root, prefix), preview = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-pack-fixture-'));
    const previous = JSON.parse(await fs.readFile(path.join(oldPack, 'manifest.json'), 'utf8'));
    await fs.cp(oldPack, preview, { recursive: true });
    const skillVersions = {};
    for (const [rel, value] of Object.entries(files)) {
      if (!rel.startsWith(prefix)) continue;
      const short = rel.slice(prefix.length);
      await fs.mkdir(path.dirname(path.join(preview, short)), { recursive: true });
      await fs.writeFile(path.join(preview, short), value);
      skillVersions[short.split('/')[0]] = '1.0.1';
    }
    for (const rel of deleteFiles.filter(f => f.startsWith(prefix))) {
      const short = rel.slice(prefix.length);
      await fs.rm(path.join(preview, short), { force: true });
      skillVersions[short.split('/')[0]] = '1.0.1';
    }
    const master = await buildMasterManifest(preview, { previous, packVersion: '1.0.1', skillVersions });
    files = { ...files, 'extensions/ai-runner-v4/skill-packs/manifest.json': JSON.stringify(master) };
  }
  const packVersion = type === 'skills' ? '1.0.1' : undefined;
  const patch = { type, version, releaseId, ...(packVersion ? { packVersion } : {}), files: Object.keys(files), ...(deleteFiles.length ? { deleteFiles } : {}), ...patchOverrides };
  const bytes = zipFiles({ 'patch-manifest.json': JSON.stringify(patch), ...files });
  const file = path.join(root, `${releaseId}.zip`);
  await fs.writeFile(file, bytes);
  const manifest = signReleaseManifest({ releaseId, version, channel: 'staging', platform: 'win32', architecture: 'x64', publishedAt: Math.floor(Date.now() / 1000), minimumSupportedVersion: '4.0.0', artifactUrl: 'http://127.0.0.1/artifact.zip', artifactSize: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), signingKeyId: 'linsumi-staging-test-ed25519', rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [] }, updateType: type, healthChecks: ['doctor'], rollbackPolicy: { automatic: true }, ...(packVersion ? { packVersion } : {}), ...overrides }, signingPem);
  return { artifactPath: file, manifest, bytes };
}
