#!/usr/bin/env node
// Build a full signed-release *payload* from validated installer stage.
// The private signing key is NEVER loaded or bundled by this build step.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { allowedUpdatePath } from '../extensions/ai-runner-v4/lib/update-transaction.mjs';
import { crc32, readUpdateArchive } from '../extensions/ai-runner-v4/lib/update-archive.mjs';
import { validSemver, compareSemver } from '../extensions/ai-runner-v4/lib/release-protocol.mjs';
import { containsPrivateKeyMaterial } from '../extensions/ai-runner-v4/lib/release-private-key-guard.mjs';

const scriptRoot=path.dirname(fileURLToPath(import.meta.url));
const MB=1024*1024;
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
// The embedded Python bootstrap runs get-pip on every Windows build. The
// generated pip bytecode, metadata and launchers vary even when requirements
// and the Python interpreter have NOT changed. Do not force an installed
// 4.0.20 Core to snapshot/rebuild a venv for those build-only artifacts.
const PYTHON_BUNDLE='runtime/bundled/python-win64/';
// Keep build-only files already installed on older PCs in signed delta
// inventories. Deleting them provides no runtime value and would force an
// unnecessary snapshot/rollback for every existing installation.
function isP1PrunedBuildArtifact(rel) {
  const value = rel.toLowerCase();
  if (value === PYTHON_BUNDLE + 'get-pip.py' ||
      value === PYTHON_BUNDLE + 'python-embed.zip') return true;
  const nestedEsbuild = 'extensions/ai-runner-v4/node_modules/@earendil-works/pi-coding-agent/node_modules/@esbuild/';
  if (!value.startsWith(nestedEsbuild)) return false;
  const suffix = value.slice(nestedEsbuild.length);
  const platform = suffix.split('/')[0];
  return suffix.includes('/') && platform !== 'win32-x64' &&
    /^(?:aix|android|darwin|freebsd|linux|netbsd|openbsd|openharmony|sunos|win32)-(?:arm|arm64|ia32|loong64|mips64el|ppc64|riscv64|s390x|x64)$/.test(platform);
}
function isGeneratedPipArtifact(rel){
  const value=rel.toLowerCase();
  if(!value.startsWith(PYTHON_BUNDLE))return false;
  if(value.endsWith('/wheels.lock.json'))return true; // volatile builtAt
  // pip download resolves non-pinned transitive and virtualenv wheels anew on
  // every build; changing this offline cache must not rebuild a healthy venv.
  // A deliberate Python dependency update must change requirements.txt.
  if(value.startsWith(PYTHON_BUNDLE+'wheels/')&&value.endsWith('.whl'))return true;
  if(value===PYTHON_BUNDLE+'get-pip.py')return true; // build-only bootstrap
  if(value.includes('/__pycache__/')||value.endsWith('.pyc'))return true;
  if(/\/embed\/lib\/site-packages\/pip(?:\/|-.*\.dist-info\/)/.test(value))return true;
  return /\/embed\/scripts\/pip(?:3(?:\.12)?)?\.exe$/.test(value);
}


async function collect(stage,relative='',items=[]){
  for(const entry of await fs.readdir(path.join(stage,relative),{withFileTypes:true})){
    const rel=relative?relative+'/'+entry.name:entry.name;
    if(entry.isSymbolicLink())throw Error('RELEASE_SYMLINK_FORBIDDEN');
    if(entry.isDirectory())await collect(stage,rel,items);
    else if(entry.isFile()&&rel!=='runtime/linsumi-version.json'&&allowedUpdatePath(rel,'full'))items.push(rel);
    else if(!entry.isFile())throw Error('RELEASE_SPECIAL_FILE');
  }
  return items;
}

function zipFiles(files){
  let offset=0,total=0;
  const local=[],central=[];
  for(const [name,bytes] of files){
    const n=Buffer.from(name,'utf8');
    if(n.length>65535||bytes.length>512*MB)throw Error('RELEASE_FILE_TOO_LARGE');
    total+=bytes.length;
    if(total>2*1024*MB)throw Error('RELEASE_EXPANDED_TOO_LARGE');
    const compressed=deflateRawSync(bytes,{level:6});
    // The runtime reader deliberately rejects >200x compression ratios.
    const stored=compressed.length>=bytes.length||
      bytes.length>Math.max(MB,compressed.length*200);
    const packed=stored?bytes:compressed,method=stored?0:8;
    const crc=crc32(bytes);
    const l=Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(method,8);
    l.writeUInt32LE(crc,14);l.writeUInt32LE(packed.length,18);
    l.writeUInt32LE(bytes.length,22);l.writeUInt16LE(n.length,26);
    local.push(l,n,packed);
    const c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x314,4);c.writeUInt16LE(20,6);
    c.writeUInt16LE(0x800,8);c.writeUInt16LE(method,10);
    c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);
    c.writeUInt32LE(bytes.length,24);c.writeUInt16LE(n.length,28);
    c.writeUInt32LE((0x81a4<<16)>>>0,38);c.writeUInt32LE(offset,42);
    central.push(c,n);
    offset+=l.length+n.length+packed.length;
  }
  if(files.length>50000||files.length===0||files.length>65535)throw Error('RELEASE_FILE_COUNT');
  const directory=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);
  end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);
  end.writeUInt32LE(offset,16);
  const zip=Buffer.concat([...local,directory,end]);
  if(zip.length>1024*MB)throw Error('RELEASE_ZIP_TOO_LARGE');
  return zip;
}

export async function makeUpdateArtifact({
  stage,dist,version,signingKeyId,releaseId=randomUUID(),
  artifactBaseUrl='https://ai.linhsumi.io.vn',baseVersion=null,baseInventory=null,
}){
  if(!validSemver(version)||!/^[0-9a-f-]{36}$/i.test(releaseId))throw Error('RELEASE_VERSION_OR_ID_INVALID');
  if(!/^[a-z0-9][a-z0-9_-]{5,79}$/i.test(signingKeyId||'')||
    /staging|test/i.test(signingKeyId))throw Error('PRODUCTION_SIGNING_KEY_ID_REQUIRED');
  if(baseVersion && (!validSemver(baseVersion) || compareSemver(baseVersion,version)>=0 || !baseInventory || baseInventory.version!==baseVersion || !baseInventory.files || typeof baseInventory.files!=='object'))throw Error('PATCH_BASELINE_REQUIRED');
  const master=JSON.parse(await fs.readFile(path.join(stage,
    'extensions/ai-runner-v4/skill-packs/manifest.json'),'utf8'));
  if(!validSemver(master.packVersion))throw Error('SKILL_PACK_VERSION_INVALID');
  const inventory={version,files:{}};
  // Only preserve already installed pip artifacts when source requirements
  // and the embedded Python interpreter are byte-identical to the base.
  // Other Python runtime changes still receive normal signed OTA treatment.
  const requirementsRel='extensions/ai-runner-v4/runtime/python/requirements.txt';
  const pythonExeRel=PYTHON_BUNDLE+'embed/python.exe';
  const sourceReq=await fs.readFile(path.join(stage,...requirementsRel.split('/'))).catch(()=>null);
  const pythonExe=await fs.readFile(path.join(stage,...pythonExeRel.split('/'))).catch(()=>null);
  const stablePython=Boolean(baseVersion&&sourceReq&&pythonExe&&
    baseInventory.files[requirementsRel]===digest(sourceReq)&&
    baseInventory.files[pythonExeRel]===digest(pythonExe));
  let ignoredGeneratedPython=0;
  const entries=[];
  for(const rel of (await collect(stage)).sort()){
    const data=await fs.readFile(path.join(stage,...rel.split('/')));
    if(containsPrivateKeyMaterial(data,rel))
      throw Error('RELEASE_PRIVATE_KEY_IN_ARTIFACT:' + rel);
    inventory.files[rel]=digest(data);
    if(stablePython&&isGeneratedPipArtifact(rel)){
      // The delta payload intentionally retains this base-version file.
      if(baseInventory.files[rel])inventory.files[rel]=baseInventory.files[rel];
      else delete inventory.files[rel]; // newly resolved wheel is NOT installed by this patch
      ignoredGeneratedPython++;
      continue;
    }
    if(!baseVersion || baseInventory.files[rel]!==inventory.files[rel])entries.push([rel,data]);
  }
  if(stablePython){
    // Preserve old wheel/pip artifacts that were not fetched by this build.
    // The signed delta must describe the *installed* inventory, not the new
    // build cache, otherwise later cumulative baselines become inconsistent.
    for(const [rel,sha] of Object.entries(baseInventory.files)){
      if(isGeneratedPipArtifact(rel)&&!Object.hasOwn(inventory.files,rel)){
        inventory.files[rel]=sha;
        ignoredGeneratedPython++;
      }
    }
  }
  if (baseVersion) {
    for (const [rel, sha] of Object.entries(baseInventory.files)) {
      if (isP1PrunedBuildArtifact(rel) && !Object.hasOwn(inventory.files, rel)) {
        inventory.files[rel] = sha;
      }
    }
  }
  const deleteFiles=baseVersion?Object.keys(baseInventory.files).filter(rel=>
    !Object.hasOwn(inventory.files,rel)&&
    !(stablePython&&isGeneratedPipArtifact(rel))&&
    rel!=='runtime/linsumi-version.json'&&allowedUpdatePath(rel,'patch')).sort():[];
  if(baseVersion && !entries.length && !deleteFiles.length)throw Error('RELEASE_NO_RUNTIME_CHANGES');
  const patch={type:baseVersion?'patch':'full',version,releaseId,packVersion:master.packVersion,
    ...(baseVersion?{baseVersion,deleteFiles}:{}),files:entries.map(([rel])=>rel)};
  const zip=zipFiles([['patch-manifest.json',Buffer.from(JSON.stringify(patch))],...entries]);
  const parsed=readUpdateArchive(zip);
  if(parsed.size!==entries.length+1)throw Error('RELEASE_ZIP_SELF_CHECK_FAILED');
  const manifest={
    releaseId,version,channel:'stable',platform:'win32',architecture:'x64',
    publishedAt:Math.floor(Date.now()/1000),minimumSupportedVersion:'4.0.0',
    artifactUrl:artifactBaseUrl.replace(/\/$/,'')+'/updates/'+releaseId+'.zip',
    artifactSize:zip.length,sha256:digest(zip),signingKeyId,
    rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[],...(baseVersion?{baseVersion}:{})},
    updateType:baseVersion?'patch':'full',healthChecks:['doctor'],rollbackPolicy:{automatic:true},
    packVersion:master.packVersion,
  };
  await fs.mkdir(dist,{recursive:true});
  const suffix=baseVersion?'-'+baseVersion:'';
  const archivePath=path.join(dist,'LinSuMi-Update'+suffix+'.zip');
  const manifestPath=path.join(dist,'LinSuMi-Update-unsigned'+suffix+'.json');
  await fs.writeFile(archivePath,zip);
  await fs.writeFile(manifestPath,JSON.stringify(manifest,null,2));
  const changedBundledPythonPaths=[
    ...entries.map(([rel])=>rel).filter(rel=>rel.startsWith(PYTHON_BUNDLE)),
    ...deleteFiles.filter(rel=>rel.startsWith(PYTHON_BUNDLE)),
  ];
  return {archivePath,manifestPath,fileCount:entries.length,deleteCount:deleteFiles.length,
    changedBundledPythonFiles:changedBundledPythonPaths.length,
    changedBundledPythonPaths,
    ignoredGeneratedPython,size:zip.length,releaseId,version,inventory};
}

if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(fileURLToPath(import.meta.url))){
  const output=await makeUpdateArtifact({
    stage:path.join(scriptRoot,'stage-v4'),
    dist:path.join(scriptRoot,'dist'),
    version:process.env.LINSUMI_RELEASE_VERSION,
    signingKeyId:process.env.LINSUMI_STABLE_SIGNING_KEY_ID,
  });
  console.log(JSON.stringify(output));
}
