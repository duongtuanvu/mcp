// Static inspection only. Never spawn an AI CLI, load credentials or make requests.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const aiRuntimeManifest = JSON.parse(await fs.readFile(path.join(here, 'ai-runtime-manifest.json'), 'utf8'));
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const runnerPath = root => path.join(root, 'extensions', 'ai-runner-v4');
function matches(values, target) {
  return !values || (!values.includes(`!${target}`) && (values.includes(target) || values.every(v => v.startsWith('!'))));
}
export function windowsPackage(pkg) { return matches(pkg.os, 'win32') && matches(pkg.cpu, 'x64'); }

async function dependencyPackage(from, name) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json');
    try { return await json(candidate); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (path.dirname(dir) === dir) throw Error(`AI_DEPENDENCY_MISSING:${name}`);
  }
}

export async function validateAiRuntimeBundle(root) {
  const runner = runnerPath(root), modules = path.join(runner, 'node_modules');
  const pkg = await json(path.join(runner, 'package.json')), lock = await json(path.join(runner, 'package-lock.json'));
  for (const [name, version] of Object.entries(aiRuntimeManifest.packages)) {
    const installed = await json(path.join(modules, name, 'package.json'));
    if (installed.version !== version) throw Error(`AI_RUNTIME_VERSION_MISMATCH:${name}`);
    if (!lock.packages[`node_modules/${name}`] || lock.packages[`node_modules/${name}`].version !== version)
      throw Error(`AI_RUNTIME_LOCK_MISMATCH:${name}`);
    if (name.endsWith('-sdk') && pkg.dependencies[name] !== version) throw Error(`AI_RUNTIME_PIN_MISSING:${name}`);
  }
  for (const binary of aiRuntimeManifest.binaries) {
    const file = path.join(modules, binary), stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 1024) throw Error('AI_RUNTIME_BINARY_MISSING');
    const handle = await fs.open(file, 'r');
    try { const magic = Buffer.alloc(2); await handle.read(magic,0,2,0); if (magic.toString() !== 'MZ') throw Error('AI_RUNTIME_BINARY_INVALID'); }
    finally { await handle.close(); }
  }
  // Agent SDK 0.3.x has runtime chunks and peer dependencies. Validate the
  // entire lock-backed Windows closure, not only the two top-level SDK folders.
  for (const [relative, record] of Object.entries(lock.packages)) {
    if (!relative || record.dev || !windowsPackage(record)) continue;
    const dir = path.join(runner, relative), metadata = await json(path.join(dir, 'package.json'));
    if (metadata.version !== record.version) throw Error(`AI_DEPENDENCY_VERSION_MISMATCH:${relative}`);
    for (const name of new Set([...Object.keys(metadata.dependencies || {}), ...Object.keys(metadata.peerDependencies || {})])) {
      if (metadata.peerDependenciesMeta?.[name]?.optional || metadata.optionalDependencies?.[name]) continue;
      await dependencyPackage(dir, name);
    }
  }
  const piEntry=path.join(modules,'@earendil-works','pi-coding-agent','dist','index.js');
  const piStat=await fs.stat(piEntry);
  if(!piStat.isFile()||piStat.size<100)throw Error('PI_RUNTIME_ENTRY_MISSING');
  return { codexSdk:'0.164.0', claudeAgentSdk:'0.3.316', piSdk:'0.99.1',
    windowsX64Binaries:true, liveTested:false };
}

export async function stageAiRuntimes(sourceRoot, stageRoot, { modulesRoot = path.join(runnerPath(sourceRoot), 'node_modules') } = {}) {
  const sourceRunner = runnerPath(sourceRoot), destRunner = runnerPath(stageRoot);
  const lock = await json(path.join(sourceRunner, 'package-lock.json'));
  for (const [relative, record] of Object.entries(lock.packages)) {
    if (!relative || record.dev || !windowsPackage(record)) continue;
    const suffix = relative.replace(/^node_modules\//, '');
    const source = path.join(modulesRoot, suffix), stat = await fs.lstat(source);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error(`AI_PACKAGE_UNSAFE:${relative}`);
    const dest = path.join(destRunner, relative);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(source, dest, { recursive: true, dereference: false });
  }
  return validateAiRuntimeBundle(stageRoot);
}

export async function validateStageImports(root) {
  const missing = [];
  async function visit(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw Error('STAGE_SYMLINK');
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') await visit(file); continue; }
      if (!/\.[mc]?js$/.test(file)) continue;
      const source = await fs.readFile(file, 'utf8');
      for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.[^'"]+)['"]/g)) {
        const target = path.resolve(path.dirname(file), match[1]);
        try { await fs.access(target); } catch { missing.push(path.relative(root,file) + ' -> ' + match[1]); }
      }
    }
  }
  await visit(root);
  if (missing.length) throw Error(`STAGE_IMPORTS_MISSING:\n${missing.join('\n')}`);
  return { importsResolved: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await validateAiRuntimeBundle(path.resolve(process.argv[2] || path.join(here, '..')))));
}
