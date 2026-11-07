import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { aiRuntimeManifest, validateAiRuntimeBundle, validateStageImports } from './validate-ai-runtimes.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('both SDKs are exactly pinned and official Claude native dependency is lock-backed',async()=>{
  const runner=path.join(root,'extensions/ai-runner-v4');
  const pkg=JSON.parse(await fs.readFile(path.join(runner,'package.json'))), lock=JSON.parse(await fs.readFile(path.join(runner,'package-lock.json')));
  for(const [name,version] of Object.entries(aiRuntimeManifest.packages)) {
    assert.equal(lock.packages['node_modules/'+name].version,version);
    if(name.endsWith('-sdk'))assert.equal(pkg.dependencies[name],version);
  }
  assert.equal(pkg.dependencies['@anthropic-ai/sdk'],undefined,'runtime must use Agent SDK query, not Messages SDK');
  const sdk=lock.packages['node_modules/@anthropic-ai/claude-agent-sdk'];
  assert.equal(sdk.optionalDependencies['@anthropic-ai/claude-agent-sdk-win32-x64'],'0.3.316');
});

test('release source resolves all static/dynamic relative imports without PoC dependencies or credentials',async()=>{
  const stage=spawnSync(process.execPath,['packaging/stage-v4-source.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(stage.status,0,stage.stderr);
  const source=path.join(root,'packaging/stage-v4');
  assert.deepEqual(await validateStageImports(source),{importsResolved:true});
  await assert.rejects(fs.stat(path.join(source,'extensions/ai-runner-v4/spikes')),{code:'ENOENT'});
  async function audit(dir) {
    for(const entry of await fs.readdir(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name);
      assert.ok(!entry.isSymbolicLink());
      if(entry.isDirectory())await audit(file);
      else assert.ok(!/^(?:\.env|gateway-token|openai-auth\.json|anthropic-auth\.json|device\.json|databases\.json)$|\.(?:pem|key|pfx|p12|token|log)$/.test(entry.name),path.relative(source,file));
    }
  }
  await audit(source);
});

test('Windows binary validation fails closed for missing or corrupted native executables',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-native-fixture-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const runner=path.join(dir,'extensions/ai-runner-v4');await fs.mkdir(runner,{recursive:true});
  const packages={};
  for(const [name,version] of Object.entries(aiRuntimeManifest.packages)){
    packages['node_modules/'+name]={version};
    const dest=path.join(runner,'node_modules',name);await fs.mkdir(dest,{recursive:true});
    await fs.writeFile(path.join(dest,'package.json'),JSON.stringify({name,version}));
  }
  await fs.writeFile(path.join(runner,'package.json'),JSON.stringify({dependencies:aiRuntimeManifest.packages}));
  await fs.writeFile(path.join(runner,'package-lock.json'),JSON.stringify({packages}));
  for(const relative of aiRuntimeManifest.binaries){
    const file=path.join(runner,'node_modules',relative);await fs.mkdir(path.dirname(file),{recursive:true});
    const bytes=Buffer.alloc(2048);bytes.write('MZ');await fs.writeFile(file,bytes);
  }
  const piEntry=path.join(runner,'node_modules','@earendil-works','pi-coding-agent','dist','index.js');
  await fs.mkdir(path.dirname(piEntry),{recursive:true});
  await fs.writeFile(piEntry,'// Test-only Pi SDK entry fixture, never loaded or executed.\n'+'// mocked entry\n'.repeat(8));
  assert.equal((await validateAiRuntimeBundle(dir)).windowsX64Binaries,true);
  const file=path.join(runner,'node_modules',aiRuntimeManifest.binaries[1]);
  await fs.writeFile(file,Buffer.alloc(2048));
  await assert.rejects(validateAiRuntimeBundle(dir),/AI_RUNTIME_BINARY_INVALID/);
  await fs.unlink(file);await assert.rejects(validateAiRuntimeBundle(dir),{code:'ENOENT'});
});

test('shared setup is a relocation of the existing flow, preserving stable Windows identities',async()=>{
  const common=await fs.readFile(path.join(root,'extensions/setup/install-common.ps1'),'utf8');
  const original=spawnSync('git',['show','41aec7e:extensions/setup-v2.ps1'],{cwd:root,encoding:'utf8'});
  assert.equal(original.status,0);
  assert.equal(common.replace(/\r\n/g,'\n'),original.stdout.replace(/\r\n/g,'\n').replace("(Join-Path $PSScriptRoot '..')","(Join-Path $PSScriptRoot '../..')").trimEnd()+'\n','shared setup preserves every existing instruction');
  for(const dependency of ['bootstrap-windows.ps1','port-config.mjs','activate.mjs','install-core-service.ps1','install-user-startup.ps1','setup-monitor.mjs'])assert.ok(common.includes(dependency));
  const svc=await fs.readFile(path.join(root,'extensions/hybrid/install-core-service.ps1'),'utf8');
  assert.match(svc,/LinSuMiCore/);
  assert.match(svc,/MCPAllInOneV2Core/);
  assert.match(svc,/LEGACY_SERVICE_OWNERSHIP_MISMATCH/);
  const launcher=await fs.readFile(path.join(root,'extensions/hybrid/install-user-startup.ps1'),'utf8');
  assert.match(launcher,/LinSuMi\.lnk/);
  assert.match(launcher,/MCP All-in-One V2\.lnk/);
  const setup=await fs.readFile(path.join(root,'packaging/setup-v4.ps1'),'utf8');
  assert.match(setup,/LinSuMiCore/);assert.match(setup,/validate-ai-runtimes\.mjs/);
  assert.doesNotMatch(setup,/npm install|claude.*login/i);
});
