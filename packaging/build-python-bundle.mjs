#!/usr/bin/env node
/**
 * Build-time only: download embeddable CPython + offline wheels for V4 ZIP.
 * Artifacts live under packaging/artifacts/python-win64 (gitignored).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packaging = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(packaging, '..');
const manifest = JSON.parse(await fs.readFile(path.join(packaging, 'python-runtime.manifest.json'), 'utf8'));
const outRoot = path.join(packaging, 'artifacts', 'python-win64');
const embedDir = path.join(outRoot, 'embed');
const wheelsDir = path.join(outRoot, 'wheels');
const reqFile = path.resolve(packaging, manifest.requirementsFile);

async function sha256File(file) {
  const data = await fs.readFile(file);
  return createHash('sha256').update(data).digest('hex');
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Download failed ${url}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buf);
  return sha256File(dest);
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr || r.stdout}`);
  return r.stdout;
}

await fs.mkdir(outRoot, { recursive: true });
const zipPath = path.join(outRoot, 'python-embed.zip');
let zipHash = (await fs.stat(zipPath).catch(() => null)) ? await sha256File(zipPath) : null;
if (!zipHash || (manifest.python.embedZipSha256 !== 'PLACEHOLDER_AFTER_FIRST_BUILD' && zipHash !== manifest.python.embedZipSha256)) {
  zipHash = await download(manifest.python.embedZipUrl, zipPath);
  console.log('Downloaded embed zip sha256=' + zipHash);
}

// Extract embed (PowerShell Expand-Archive)
await fs.rm(embedDir, { recursive: true, force: true });
await fs.mkdir(embedDir, { recursive: true });
run('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${embedDir.replace(/'/g, "''")}' -Force`]);

// Enable venv/pip: patch *_pth
const pthFiles = (await fs.readdir(embedDir)).filter((f) => f.endsWith('._pth'));
for (const pth of pthFiles) {
  const p = path.join(embedDir, pth);
  const text = ['python312.zip', '.', 'Lib/site-packages', 'Scripts', 'import site', ''].join('\n');
  await fs.writeFile(p, text);
}

const embedPy = path.join(embedDir, 'python.exe');
await fs.access(embedPy);

// get-pip into embed (online at build time only)
const getPip = path.join(outRoot, 'get-pip.py');
if (!(await fs.stat(getPip).catch(() => null))) {
  await download('https://bootstrap.pypa.io/get-pip.py', getPip);
}
run(embedPy, [getPip, '--no-warn-script-location'], { cwd: embedDir });
run(embedPy, ['-m', 'pip', '--version']).trim();

await fs.mkdir(wheelsDir, { recursive: true });
run(path.join(embedDir, 'python.exe'), ['-m', 'pip', 'download', '-r', reqFile, '-d', wheelsDir, '--only-binary', ':all:'], {
  cwd: root,
  env: { ...process.env, PIP_DISABLE_PIP_VERSION_CHECK: '1' },
});
run(path.join(embedDir, 'python.exe'), ['-m', 'pip', 'download', 'virtualenv', '-d', wheelsDir], {
  cwd: root,
  env: { ...process.env, PIP_DISABLE_PIP_VERSION_CHECK: '1' },
});

const wheelLock = [];
for (const name of await fs.readdir(wheelsDir)) {
  if (!name.endsWith('.whl')) continue;
  wheelLock.push({ file: name, sha256: await sha256File(path.join(wheelsDir, name)) });
}
wheelLock.sort((a, b) => a.file.localeCompare(b.file));
const lock = {
  builtAt: new Date().toISOString(),
  pythonVersion: manifest.python.version,
  platform: manifest.platform,
  embedZipSha256: zipHash,
  wheels: wheelLock,
};
await fs.writeFile(path.join(outRoot, 'wheels.lock.json'), JSON.stringify(lock, null, 2));
console.log(JSON.stringify({ ok: true, wheels: wheelLock.length, outRoot, embedPy }, null, 2));
