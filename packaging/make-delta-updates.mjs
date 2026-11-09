#!/usr/bin/env node
// Generate cumulative patch ZIPs from each supported PC baseline to this release.
// The actual files in a ZIP come only from staged SHA-256 differences.
import fs from 'node:fs/promises';
import path from 'node:path';
import { appendFileSync } from 'node:fs';
import { makeUpdateArtifact } from './make-update-artifact.mjs';

const dist = path.resolve(process.env.UPDATE_DIST || 'packaging/dist');
const stage = path.resolve('packaging/stage-v4');
const bases = path.join(dist, 'baselines');
const versions = (await fs.readdir(bases)).filter(n => /^\d+\.\d+\.\d+\.json$/.test(n)).sort();
if (!versions.length) throw Error('DELTA_BASELINES_EMPTY');
const version = process.env.LINSUMI_RELEASE_VERSION;
const signingKeyId = process.env.LINSUMI_STABLE_SIGNING_KEY_ID;
const published = [];
let currentInventory = null;
for (const file of versions) {
  const baseline = JSON.parse(await fs.readFile(path.join(bases, file), 'utf8'));
  try {
    const built = await makeUpdateArtifact({
      stage, dist, version, signingKeyId,
      baseVersion: baseline.version, baseInventory: baseline,
    });
    // Existing 4.0.20/4.0.21 updater snapshots python-venv and refuses
    // legitimate virtualenv links. Do not issue a runtime-mutating delta to
    // those legacy clients. Publish a code-only bridge release first.
    if (['4.0.20','4.0.21'].includes(baseline.version) && built.changedBundledPythonFiles>0)
      throw Error('LEGACY_CORE_PYTHON_DELTA_UNSAFE:'+baseline.version+':'+
        built.changedBundledPythonFiles+':'+built.changedBundledPythonPaths.join(','));
    published.push({ baseVersion: baseline.version, releaseId: built.releaseId,
      archive: path.basename(built.archivePath), manifest: path.basename(built.manifestPath),
      changedFiles: built.fileCount, deletedFiles: built.deleteCount,
      ignoredGeneratedPython: built.ignoredGeneratedPython,
      changedBundledPythonFiles: built.changedBundledPythonFiles,
      changedBundledPythonPaths: built.changedBundledPythonPaths,
      size: built.size });
    currentInventory = built.inventory;
  } catch (e) {
    if (e.message !== 'RELEASE_NO_RUNTIME_CHANGES') throw e;
    // A packaging-only push need not issue an OTA release.
    console.log('DELTA_UNCHANGED_BASE:', baseline.version);
  }
}
if (!currentInventory) {
  // Build an inventory even if all eligible bases are unchanged, so future
  // releases can diff against a stable 4.0.x reference.
  const full = await makeUpdateArtifact({stage,dist,version,signingKeyId});
  currentInventory = full.inventory;
  await fs.rm(full.archivePath);
  await fs.rm(full.manifestPath);
}
await fs.writeFile(path.join(dist, 'LinSuMi-Stage-Inventory.json'),
  JSON.stringify(currentInventory));
await fs.writeFile(path.join(dist, 'LinSuMi-Patches.json'),
  JSON.stringify(published, null, 2));
console.log(JSON.stringify({version, patches:published},null,2));
if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
  'patch_count='+published.length+'\n');
