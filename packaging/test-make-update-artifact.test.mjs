import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {containsPrivateKeyMaterial} from '../extensions/ai-runner-v4/lib/release-private-key-guard.mjs';
import {makeUpdateArtifact} from './make-update-artifact.mjs';
import {readUpdateArchive} from '../extensions/ai-runner-v4/lib/update-archive.mjs';

test('production full-update ZIP is self-consistent and excludes private files',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-ota-builder-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'out');
 const write=async(rel,content)=>{const target=path.join(stage,...rel.split('/'));await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,content);};
 await write('extensions/ai-runner-v4/skill-packs/manifest.json',JSON.stringify({packVersion:'1.2.3'}));
 await write('extensions/hybrid/service-host.mjs','export const service = true;\n');
 await write('extensions/secrets/device.json','private secret');
 await write('runtime/linsumi-version.json',JSON.stringify({version:'4.0.0'}));
 await write('mcp-gateway/gateway-port.json','private config');
 const output=await makeUpdateArtifact({stage,dist,version:'4.0.123',signingKeyId:'linsumi-prod-2026'});
 const archive=await fs.readFile(output.archivePath);
 const files=readUpdateArchive(archive);
 const manifest=JSON.parse(await fs.readFile(output.manifestPath,'utf8'));
 const patch=JSON.parse(files.get('patch-manifest.json').toString());
 assert.equal(manifest.version,'4.0.123');
 assert.equal(manifest.packVersion,'1.2.3');
 assert.equal(patch.type,'full');
 assert.equal(patch.version,manifest.version);
 assert.equal(patch.releaseId,manifest.releaseId);
 assert.deepEqual(patch.files.sort(),['extensions/ai-runner-v4/skill-packs/manifest.json','extensions/hybrid/service-host.mjs'].sort());
 assert.equal(files.has('extensions/secrets/device.json'),false);
 assert.equal(files.has('runtime/linsumi-version.json'),false);
 assert.equal(files.has('mcp-gateway/gateway-port.json'),false);
 assert.match(manifest.artifactUrl,/^https:\/\/ai\.linhsumi\.io\.vn\/updates\/[^/]+\.zip$/);
 assert.equal(manifest.signature,undefined,'the private signing key stays outside the build process');
});
test('stable signing key id cannot be staging or test',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-ota-negative-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 await assert.rejects(makeUpdateArtifact({stage:tmp,dist:tmp,version:'4.0.1',signingKeyId:'linsumi-staging-test-ed25519'}),/PRODUCTION_SIGNING_KEY_ID_REQUIRED/);
});

test('OTA rejects a private-key marker and identifies only the staged file path',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-ota-key-guard-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'out');
 const write=async(rel,content)=>{
  const target=path.join(stage,...rel.split('/'));
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.writeFile(target,content);
 };
 await write('extensions/ai-runner-v4/skill-packs/manifest.json',JSON.stringify({packVersion:'1.2.3'}));
 const marker='-----BEGIN '+'PRIVATE KEY-----';
 await write('extensions/hybrid/service-host.mjs','export const sample = '+JSON.stringify(marker)+';');
 await assert.rejects(
  makeUpdateArtifact({stage,dist,version:'4.0.123',signingKeyId:'linsumi-prod-2026'}),
  /RELEASE_PRIVATE_KEY_IN_ARTIFACT:extensions\/hybrid\/service-host\.mjs/
 );
});

test('native executables with isolated PEM marker can be signed but real keys cannot',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-ota-claude-guard-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const stage=path.join(tmp,'stage'),dist=path.join(tmp,'out');
 const write=async(rel,bytes)=>{
  const target=path.join(stage,...rel.split('/'));
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.writeFile(target,bytes);
 };
 const rel='extensions/ai-runner-v4/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe';
 const marker='-----BEGIN '+'PRIVATE KEY-----';
 const native=Buffer.concat([Buffer.from([0,1,2]),Buffer.from(marker),Buffer.from([3,0,1])]);
 await write('extensions/ai-runner-v4/skill-packs/manifest.json',JSON.stringify({packVersion:'1.2.3'}));
 await write(rel,native);
 assert.equal(containsPrivateKeyMaterial(native,rel),false);
 assert.equal(containsPrivateKeyMaterial(Buffer.from(marker),'extensions/hybrid/service-host.mjs'),true);
 const built=await makeUpdateArtifact({stage,dist,version:'4.0.123',signingKeyId:'linsumi-prod-2026'});
 const archive=readUpdateArchive(await fs.readFile(built.archivePath));
 assert.deepEqual(archive.get(rel),native,'Claude binary must be preserved byte-for-byte');
 const privatePem=generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'});
 assert.equal(containsPrivateKeyMaterial(privatePem,rel),true,'valid PEM in an executable must still be blocked');
 await write(rel,Buffer.concat([native,Buffer.from(privatePem)]));
 await assert.rejects(
  makeUpdateArtifact({stage,dist,version:'4.0.123',signingKeyId:'linsumi-prod-2026'}),
  /RELEASE_PRIVATE_KEY_IN_ARTIFACT:extensions\/ai-runner-v4\/node_modules\/@anthropic-ai\/claude-agent-sdk-win32-x64\/claude\.exe/
 );
});
