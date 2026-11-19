import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { makeUpdateArtifact } from './make-update-artifact.mjs';
import { readUpdateArchive } from '../extensions/ai-runner-v4/lib/update-archive.mjs';
import { signReleaseManifest } from '../extensions/ai-runner-v4/lib/release-sign-node.mjs';
import { verifyReleaseSignature } from '../extensions/ai-runner-v4/lib/release-protocol.mjs';
import { classifyChangedFiles } from './classify-release-changes.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');
const write = async (root, rel, data) => {
  const filename = path.join(root, ...rel.split('/'));
  await fs.mkdir(path.dirname(filename), { recursive: true });
  await fs.writeFile(filename, data);
};

test('FE-only and Cloud-only changes never trigger PC release', () => {
  for (const files of [
    ['cloud-monitor/frontend/src/ReactViews.jsx'],
    ['cloud-monitor/public/ui-v4-responsive.css'],
    ['cloud-monitor/src/admin-dashboard-api.mjs'],
    ['cloud-monitor/test/react-frontend.test.mjs'],
    ['README.md','docs/v4/PRODUCTION-AUTO-UPDATE.md'],
  ]) assert.equal(classifyChangedFiles(files).pcChanged,false, files.join(','));
});

test('PC runtime and shared Cloud/PC dependencies trigger PC delta', () => {
  for (const file of [
    'extensions/hybrid/service-host.mjs',
    'extensions/ai-runner-v4/client/pc-agent-core.mjs',
    'mcp-gateway/server.mjs',
    'mcp-local/src/tools/gitTools.ts',
    'cloud-monitor/client/activity-tracker.mjs',
    'cloud-monitor/src/claim-protocol.mjs',
    'cloud-monitor/public/action-context.mjs',
    'packaging/setup-v4.ps1',
  ]) assert.equal(classifyChangedFiles([file]).pcChanged,true,file);
});

test('delta includes changed/new files, excludes unchanged, lists removed files', async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-delta-test-'));
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
  const stage=path.join(tmp,'stage'),dist=path.join(tmp,'dist');
  const master=JSON.stringify({packVersion:'1.0.0'});
  await write(stage,'extensions/ai-runner-v4/skill-packs/manifest.json', master);
  await write(stage,'extensions/hybrid/service-host.mjs','export const v=2;');
  await write(stage,'extensions/hybrid/new-component.mjs','export const added=true;');
  await write(stage,'extensions/secrets/device.json','DO_NOT_PACKAGE');
  const baseline={version:'4.0.20',files:{
    'extensions/ai-runner-v4/skill-packs/manifest.json':hash(master),
    'extensions/hybrid/service-host.mjs':hash('export const v=1;'),
    'mcp-gateway/removed-file.mjs':hash('obsolete'),
  }};
  const built=await makeUpdateArtifact({stage,dist,version:'4.0.22',signingKeyId:'linsumi-prod-2026',baseVersion:'4.0.20',baseInventory:baseline});
  const manifest=JSON.parse(await fs.readFile(built.manifestPath,'utf8'));
  const zip=readUpdateArchive(await fs.readFile(built.archivePath));
  const patch=JSON.parse(zip.get('patch-manifest.json'));
  assert.equal(manifest.updateType,'patch');
  assert.equal(manifest.rolloutPolicy.baseVersion,'4.0.20');
  assert.equal(patch.baseVersion,'4.0.20');
  assert.deepEqual(patch.files.sort(),['extensions/hybrid/new-component.mjs','extensions/hybrid/service-host.mjs']);
  assert.deepEqual(patch.deleteFiles,['mcp-gateway/removed-file.mjs']);
  assert.equal(zip.has('extensions/ai-runner-v4/skill-packs/manifest.json'),false);
  assert.equal(zip.has('extensions/secrets/device.json'),false);
  assert.equal(built.inventory.files['extensions/hybrid/new-component.mjs'],hash('export const added=true;'));
});

test('base version is authenticated by legacy-compatible signed rollout policy', async t => {
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-delta-sign-'));
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
  const stage=path.join(tmp,'stage'),dist=path.join(tmp,'out');
  const master=JSON.stringify({packVersion:'1.0.0'});
  await write(stage,'extensions/ai-runner-v4/skill-packs/manifest.json', master);
  await write(stage,'extensions/hybrid/service-host.mjs','updated');
  const built=await makeUpdateArtifact({
    stage,dist,version:'4.0.22',signingKeyId:'linsumi-prod-2026',
    baseVersion:'4.0.20',
    baseInventory:{version:'4.0.20',files:{'extensions/hybrid/service-host.mjs':hash('old')}},
  });
  const manifest=JSON.parse(await fs.readFile(built.manifestPath,'utf8'));
  const keyPair=generateKeyPairSync('ed25519');
  const signed=signReleaseManifest(manifest,keyPair.privateKey.export({format:'pem',type:'pkcs8'}));
  const publicJwk=keyPair.publicKey.export({format:'jwk'});
  assert.equal((await verifyReleaseSignature(signed,publicJwk)).ok,true);
  const tampered={...signed,rolloutPolicy:{...signed.rolloutPolicy,baseVersion:'4.0.21'}};
  assert.equal((await verifyReleaseSignature(tampered,publicJwk)).ok,false);
});

test('patch rejects unknown/mismatched baselines',async t=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-delta-bad-'));
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
  await assert.rejects(makeUpdateArtifact({
    stage:tmp,dist:tmp,version:'4.0.22',signingKeyId:'linsumi-prod-2026',
    baseVersion:'4.0.20',baseInventory:{version:'4.0.19',files:{}}
  }),/PATCH_BASELINE_REQUIRED/);
});

test('code-only OTA retains generated pip artifacts from the installed baseline',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pip-drift-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'dist');
 const master=JSON.stringify({packVersion:'1.0.0'});
 const req='openpyxl==3.1.5\n';
 const python='CPython 3.12.7 embedded executable';
 const pipSource='runtime/bundled/python-win64/embed/Lib/site-packages/pip/__pycache__/main.cpython-312.pyc';
 const pipMetadata='runtime/bundled/python-win64/embed/Lib/site-packages/pip-26.3.dist-info/RECORD';
 const pipExe='runtime/bundled/python-win64/embed/Scripts/pip.exe';
 const wheelLock='runtime/bundled/python-win64/wheels.lock.json';
 const requirementFile='extensions/ai-runner-v4/runtime/python/requirements.txt';
 const pythonFile='runtime/bundled/python-win64/embed/python.exe';
 for(const [rel,value] of [
  ['extensions/ai-runner-v4/skill-packs/manifest.json',master],
  [requirementFile,req],[pythonFile,python],
  [pipSource,'new-bytecode'],[pipMetadata,'new-metadata'],
  [pipExe,'new-pip-launcher'],[wheelLock,'new-timestamp'],
  ['extensions/hybrid/core-updater.mjs','new updater code'],
 ])await write(stage,rel,value);
 const baseline={version:'4.0.20',files:{
  ['extensions/ai-runner-v4/skill-packs/manifest.json']:hash(master),
  [requirementFile]:hash(req),[pythonFile]:hash(python),
  [pipSource]:hash('old-bytecode'),[pipMetadata]:hash('old-metadata'),
  [pipExe]:hash('old-pip-launcher'),[wheelLock]:hash('old-timestamp'),
  ['extensions/hybrid/core-updater.mjs']:hash('old updater code'),
 }};
 const result=await makeUpdateArtifact({stage,dist,version:'4.0.24',signingKeyId:'linsumi-prod-2026',
   baseVersion:'4.0.20',baseInventory:baseline});
 const zip=readUpdateArchive(await fs.readFile(result.archivePath));
 const patch=JSON.parse(zip.get('patch-manifest.json'));
 assert.deepEqual(patch.files,['extensions/hybrid/core-updater.mjs']);
 assert.deepEqual(patch.deleteFiles,[]);
 assert.equal(result.ignoredGeneratedPython,4);
 assert.equal(result.changedBundledPythonFiles,0);
 for(const rel of [pipSource,pipMetadata,pipExe,wheelLock]){
   assert.equal(zip.has(rel),false);
   assert.equal(result.inventory.files[rel],baseline.files[rel]);
 }
});

test('unlocked wheel cache drift is not included in legacy code-only delta',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-wheel-drift-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'dist');
 const master=JSON.stringify({packVersion:'1.0.0'});
 const req='openpyxl==3.1.5\\n';
 const py='unchanged pinned CPython embedded runtime';
 const requirementFile='extensions/ai-runner-v4/runtime/python/requirements.txt';
 const pythonFile='runtime/bundled/python-win64/embed/python.exe';
 const prefix='runtime/bundled/python-win64/';
 const oldWheel=prefix+'wheels/filelock-4.2.7-py3-none-any.whl';
 const newWheel=prefix+'wheels/filelock-4.2.9-py3-none-any.whl';
 const removedWheel=prefix+'wheels/platformdirs-4.14.3-py3-none-any.whl';
 const getPip=prefix+'get-pip.py';
 const wheelLock=prefix+'wheels.lock.json';
 const sourceCode='extensions/hybrid/core-updater.mjs';
 for(const [rel,contents] of [
  ['extensions/ai-runner-v4/skill-packs/manifest.json',master],
  [requirementFile,req],[pythonFile,py],
  [newWheel,'new-wheel-bytes'],[getPip,'new-get-pip'],
  [wheelLock,'new-builtAt'],[sourceCode,'new-source'],
 ])await write(stage,rel,contents);
 const baseline={version:'4.0.20',files:{
  ['extensions/ai-runner-v4/skill-packs/manifest.json']:hash(master),
  [requirementFile]:hash(req),[pythonFile]:hash(py),
  [oldWheel]:hash('old-wheel-bytes'),[removedWheel]:hash('removed-wheel-bytes'),
  [getPip]:hash('old-get-pip'),[wheelLock]:hash('old-builtAt'),
  [sourceCode]:hash('old-source'),
 }};
 const built=await makeUpdateArtifact({stage,dist,version:'4.0.28',
  signingKeyId:'linsumi-prod-2026',baseVersion:'4.0.20',baseInventory:baseline});
 const archive=readUpdateArchive(await fs.readFile(built.archivePath));
 const patch=JSON.parse(archive.get('patch-manifest.json'));
 assert.deepEqual(patch.files,[sourceCode]);
 assert.deepEqual(patch.deleteFiles,[]);
 assert.equal(built.changedBundledPythonFiles,0);
 assert.deepEqual(built.changedBundledPythonPaths,[]);
 for(const rel of [newWheel,getPip,wheelLock,oldWheel,removedWheel]){
  assert.equal(archive.has(rel),false,rel);
 }
 assert.ok(!Object.hasOwn(built.inventory.files,newWheel));
 for(const rel of [oldWheel,removedWheel,getPip,wheelLock])
  assert.equal(built.inventory.files[rel],baseline.files[rel],rel);
});

test('real Python dependency changes are not suppressed by the pip drift guard',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-python-change-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'dist');
 const reqPath='extensions/ai-runner-v4/runtime/python/requirements.txt';
 const pythonPath='runtime/bundled/python-win64/embed/python.exe';
 const generated='runtime/bundled/python-win64/embed/Lib/site-packages/pip/__pycache__/main.cpython-312.pyc';
 const master=JSON.stringify({packVersion:'1.0.0'});
 for(const [rel,value] of [
  ['extensions/ai-runner-v4/skill-packs/manifest.json',master],
  [reqPath,'openpyxl==3.1.6\n'],[pythonPath,'same-python'],[generated,'new-bytecode'],
 ])await write(stage,rel,value);
 const built=await makeUpdateArtifact({stage,dist,version:'4.0.24',signingKeyId:'linsumi-prod-2026',
  baseVersion:'4.0.20',baseInventory:{version:'4.0.20',files:{
   ['extensions/ai-runner-v4/skill-packs/manifest.json']:hash(master),
   [reqPath]:hash('openpyxl==3.1.5\n'),[pythonPath]:hash('same-python'),[generated]:hash('old-bytecode'),
  }}});
 const patch=JSON.parse(readUpdateArchive(await fs.readFile(built.archivePath)).get('patch-manifest.json'));
 assert.ok(patch.files.includes(reqPath));
 assert.ok(patch.files.includes(generated));
 assert.equal(built.ignoredGeneratedPython,0);
 assert.equal(built.changedBundledPythonFiles,1);
});

test('P1 signed OTA retains legacy non-Windows bundles and Python build-only files', async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-p1-ota-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const stage = path.join(tmp, 'stage'), dist = path.join(tmp, 'dist');
  const master = JSON.stringify({ packVersion: '1.0.0' });
  const sourceFile = 'extensions/hybrid/core-updater.mjs';
  const foreign = 'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/node_modules/@esbuild/linux-x64/bin/esbuild';
  const pythonZip = 'runtime/bundled/python-win64/python-embed.zip';
  const getPip = 'runtime/bundled/python-win64/get-pip.py';
  const req = 'extensions/ai-runner-v4/runtime/python/requirements.txt';
  const py = 'runtime/bundled/python-win64/embed/python.exe';
  await write(stage, 'extensions/ai-runner-v4/skill-packs/manifest.json', master);
  await write(stage, sourceFile, 'changed service');
  await write(stage, req, 'openpyxl==3.1.5\n');
  await write(stage, py, 'same bundled interpreter');
  const baseline = {
    version: '4.0.47',
    files: {
      'extensions/ai-runner-v4/skill-packs/manifest.json': hash(master),
      [sourceFile]: hash('old service'),
      [req]: hash('openpyxl==3.1.5\n'),
      [py]: hash('same bundled interpreter'),
      [foreign]: hash('legacy Linux binary'),
      [pythonZip]: hash('legacy build-only Python archive'),
      [getPip]: hash('legacy build-only bootstrap'),
    },
  };
  const result = await makeUpdateArtifact({
    stage, dist, version: '4.0.48', signingKeyId: 'linsumi-prod-2026',
    baseVersion: '4.0.47', baseInventory: baseline,
  });
  const archive = readUpdateArchive(await fs.readFile(result.archivePath));
  const patch = JSON.parse(archive.get('patch-manifest.json'));
  assert.deepEqual(patch.files, [sourceFile]);
  assert.deepEqual(patch.deleteFiles, []);
  assert.equal(result.changedBundledPythonFiles, 0);
  for (const rel of [foreign, pythonZip, getPip]) {
    assert.equal(result.inventory.files[rel], baseline.files[rel]);
    assert.equal(archive.has(rel), false);
  }
});

test('P1 signed full OTA does not include build-only files absent from stage', async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-p1-full-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const stage = path.join(tmp, 'stage'), dist = path.join(tmp, 'dist');
  await write(stage, 'extensions/ai-runner-v4/skill-packs/manifest.json',
    JSON.stringify({ packVersion: '1.0.0' }));
  await write(stage, 'extensions/hybrid/core-updater.mjs', 'updated');
  const result = await makeUpdateArtifact({
    stage, dist, version: '4.0.48', signingKeyId: 'linsumi-prod-2026',
  });
  const archive = readUpdateArchive(await fs.readFile(result.archivePath));
  const names = [...archive.keys()];
  assert.equal(names.some(name => name.includes('/@esbuild/linux-x64/')), false);
  assert.equal(names.some(name => name.endsWith('/python-embed.zip')), false);
  assert.equal(names.some(name => name.endsWith('/get-pip.py')), false);
});
