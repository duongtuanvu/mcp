import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=path=>fs.readFile(new URL(path,root),'utf8');
test('EXE is branded LinSuMi and keeps its stable installation identity',async()=>{
 const iss=await read('packaging/MCP-Setup-V4.iss');
 assert.match(iss,/#define MyAppName "LinSuMi"/);
 assert.match(iss,/AppId=\{\{3B7BB87A-9715-48AB-8861-6C4CE3544DF7\}/);
 assert.match(iss,/OutputBaseFilename=LinSuMi-Setup/,'standard public artifact filename');
 assert.match(iss,/configure\.ps1/);
 assert.doesNotMatch(iss,/setup\.cmd/);
 assert.match(iss,/DefaultDirName=\{autopf\}\\LinSuMi\s/);
 assert.match(iss,/CurStepChanged\(CurStep: TSetupStep\)/);
 assert.match(iss,/ssPostInstall/);
 assert.match(iss,/ewWaitUntilTerminated/);
 assert.match(iss,/ResultCode <> 0/);
 assert.match(iss,/RaiseException\(ErrorText\)/);
 assert.match(iss,/GetCustomSetupExitCode/);
 assert.match(await read('extensions/hybrid/install-core-service.ps1'),/LinSuMiCore/);
 assert.match(await read('extensions/hybrid/v4-pc-agent.mjs'),/LinSuMi Agent/);
 assert.doesNotMatch(iss,/Flags:\s*postinstall|skipifsilent|^\[Run\]/im);
 assert.match(await read('packaging/configure.ps1'),/Start-Transcript/);
 const setup=await read('packaging/setup-v4.ps1');
 assert.match(setup,/extensions\\setup\\install-common\.ps1/,'shared setup required by EXE');
 const legacy=await read('extensions/setup-v2.ps1');
 assert.match(legacy,/setup\\install-common\.ps1/);
});
test('Windows release staging excludes obsolete root launchers and PoC, retains Core',async()=>{
 const stage=await read('packaging/stage-v4-source.mjs'),bundle=await read('packaging/stage-v4.mjs');
 assert.match(stage,/rel.startsWith\('extensions\/ai-runner-v4\/spikes\/'\)/);
 for(const basename of ['setup.cmd','setup-v2.cmd','start-v2.cmd','setup-parallel-test.cmd'])
  assert.ok(stage.includes(basename),'missing deny-list item '+basename);
 assert.match(stage,/endsWith\('\.cmd'\)/);
 assert.ok(stage.includes('^dev_'), 'developer-only Python probes are excluded from EXE');
 assert.match(stage,/name !== 'dev_snapshot_identity.py'/);
 assert.match(bundle,/'desktop-mcp\/dev_snapshot_identity.py'/);
 assert.match(bundle,/'configure.ps1'/);
 assert.match(await read('packaging/build-v4.ps1'),/LinSuMi-Standalone-Windows-x64\.zip/);
 for(const c of ['mcp-gateway','mcp-local','mcp-aggregator','desktop-mcp','installer','extensions'])
  assert.ok(stage.includes("'"+c+"'"),'missing required module '+c);
 assert.match(bundle,/setup-v4\.ps1/);
 assert.match(bundle,/uninstall-v4\.ps1/);
 assert.match(bundle,/USER-GUIDE\.md/);
 for(const runtime of ['codex-runtime.mjs','gateway.mjs','runtime-paths.mjs','tool-profiles.mjs','mcp-tool-filter-proxy.mjs'])
  assert.ok(bundle.includes("'extensions/ai-runner-v4/lib/"+runtime+"'"), 'build must verify Codex dependency '+runtime);
 assert.doesNotMatch(bundle,/\['setup-v4\.ps1', 'uninstall-v4\.ps1', 'README-V4\.md'\]/);
});
test('hashed skill files must keep LF and match the master manifest on Windows checkout',async()=>{
 const {createHash}=await import('node:crypto');
 const attrs=await read('.gitattributes');
 assert.match(attrs,/^extensions\/ai-runner-v4\/skill-packs\/\*\*\/SKILL\.md text eol=lf$/m);
 const packRoot=new URL('../extensions/ai-runner-v4/skill-packs/',import.meta.url);
 const manifest=JSON.parse(await fs.readFile(new URL('manifest.json',packRoot),'utf8'));
 for(const skill of manifest.skills){
  for(const entry of skill.files){
   const bytes=await fs.readFile(new URL(skill.path+'/'+entry.path,packRoot));
   assert.equal(bytes.includes(Buffer.from('\r\n')),false,skill.id+'/'+entry.path+' must remain LF');
   assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,'skill hash differs for '+skill.id+'/'+entry.path);
  }
 }
});

test('unused public static demos and superseded root documentation are absent',async()=>{
 const removed=['ARCHITECTURE-V2.md','README-V2.md','README-VI.md','RELEASE-NOTES-LINSUMI-V2.md',
 'cloud-monitor/public/legacy-monitor.html','cloud-monitor/public/app.js','cloud-monitor/public/style.css',
 'cloud-monitor/public/ui-v4.html','cloud-monitor/public/ui-v4-login.html','cloud-monitor/public/ui-v4.js',
 'packaging/MCP-Setup.iss','packaging/build-v2.ps1','packaging/verify-v2.ps1','packaging/stage-builder.mjs'];
 for(const path of removed)await assert.rejects(fs.stat(new URL(path,root)),{code:'ENOENT'},path);
 assert.match(await read('README.md'),/^# LinSuMi\r?\n/);
});

test('fresh and replacement installs restart Core with the newest OTA configuration',async()=>{
 const setup=await read('packaging/setup-v4.ps1');
 assert.match(setup,/Restart-Service -Name 'LinSuMiCore' -Force -ErrorAction Stop/);
 assert.match(setup,/Start-Service -Name 'LinSuMiCore' -ErrorAction Stop/);
 assert.match(setup,/LINSUMI_ACTIVE_JOB_BLOCKS_CORE_RESTART/);
 assert.match(setup,/WaitForStatus\('Running'/);
 assert.ok(setup.indexOf('Move-Item -LiteralPath $tmp -Destination $configFile -Force') <
  setup.indexOf("Restart-Service -Name 'LinSuMiCore'"), 'restart only after OTA config committed');
});
