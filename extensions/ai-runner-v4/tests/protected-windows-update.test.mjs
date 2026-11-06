import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isProtectedWindowsInstall, maintenanceLockPath, serviceUpdateStatePath }
  from '../lib/safe-files.mjs';
import { PcAgent } from '../client/pc-agent-core.mjs';
import { createCoreUpdater } from '../../hybrid/core-updater.mjs';
import { summarizeDoctorForUpdater, persistDoctorForUpdater } from '../runtime/capability-doctor.mjs';

test('Program Files installs route maintenance and updater state to identical scoped ProgramData id',()=>{
 const root='C:\\Program Files (x86)\\LinSuMi';
 const env={ProgramFiles:'C:\\Program Files',
  'ProgramFiles(x86)':'C:\\Program Files (x86)',ProgramData:'C:\\ProgramData'};
 assert.equal(isProtectedWindowsInstall(root,'win32',env),true);
 assert.equal(isProtectedWindowsInstall('C:\\Program FilesX\\LinSuMi','win32',env),false);
 assert.equal(isProtectedWindowsInstall('D:\\Projects\\mcp','win32',env),false);
 assert.equal(isProtectedWindowsInstall(root,'linux',env),false);
 const lock=maintenanceLockPath(root,{platform:'win32',env});
 const state=serviceUpdateStatePath(root,{platform:'win32',env});
 const id=path.win32.basename(path.win32.dirname(lock));
 assert.equal(path.win32.basename(path.win32.dirname(state)),id);
 assert.equal(path.win32.basename(lock),'maintenance.lock');
 assert.ok(lock.startsWith('C:\\ProgramData\\LinSuMi\\MaintenanceLocks\\'));
 assert.equal(serviceUpdateStatePath('D:\\Projects\\mcp',{platform:'win32',env}),null);
});

test('interactive protected-install Agent never instantiates a privileged updater',()=>{
 if(process.platform!=='win32')return;
 const root='C:\\Program Files (x86)\\LinSuMi';
 const agent=new PcAgent({runner:{store:{dataDir:os.tmpdir()},listJobs:()=>[]},
   transport:{},installRoot:root,dataDir:os.tmpdir()});
 assert.equal(agent.updater,null);
 assert.ok(agent.sharedUpdateStateFile?.includes('Updater'));
});

test('Core service checks release and delegates application only after config exists',async t=>{
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-core-updater-'));
 t.after(()=>fs.rm(base,{recursive:true,force:true}));
 const root=path.join(base,'LinSuMi'),runtime=path.join(root,'runtime');
 await fs.mkdir(path.join(runtime,'v4-agent'),{recursive:true});
 await fs.mkdir(path.join(root,'extensions','ai-runner-v4','skill-packs'),{recursive:true});
 await fs.writeFile(path.join(runtime,'v4-agent','config.json'),JSON.stringify({
  enabled:true,monitorUrl:'https://ai.example.test',updateChannel:'stable',
 }));
 await fs.writeFile(path.join(runtime,'linsumi-version.json'),JSON.stringify({
  version:'4.0.0',packVersion:'1.0.0',
 }));
 await fs.writeFile(path.join(root,'extensions','ai-runner-v4','skill-packs','manifest.json'),JSON.stringify({
  packVersion:'1.0.0',
 }));
 const env={ProgramFiles:base,ProgramData:path.join(base,'machine')};
 let releaseAvailable=false,checks=0,recovers=0,applies=0;
 const service=await createCoreUpdater(root,{
  platform:'win32',env,
  transportFactory:async()=>({updateCheck:async args=>{
   checks++;assert.equal(args.currentVersion,'4.0.0');
   assert.equal(args.currentPackVersion,'1.0.0');
   return releaseAvailable?{updateAvailable:true,manifest:{releaseId:'fake-test'}}:{updateAvailable:false};
  }}),
  agentFactory:({stateDir})=>{
   assert.ok(stateDir.includes('Updater'));
   return {recover:async()=>{recovers++;},maybeApplyFromCheck:async()=>{
    applies++;return {status:'completed'};
   }};
  },
 });
 assert.ok(service);
 assert.equal(await service.check(),false);
 assert.equal(applies,0);
 releaseAvailable=true;
 assert.equal(await service.check(),true);
 assert.deepEqual([checks,recovers,applies],[2,2,1]);
});

test('after signed completion user Agent restarts only once when all jobs are idle',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-update-watch-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'runtime'));
 await fs.writeFile(path.join(root,'runtime','linsumi-version.json'),JSON.stringify({
  version:'4.0.1',packVersion:'1.0.0',
 }));
 const state=path.join(root,'update-state.json');
 await fs.writeFile(state,JSON.stringify({status:'completed'}));
 let active=true,restarts=0;
 const agent=Object.create(PcAgent.prototype);
 agent.installRoot=root;
 agent.sharedUpdateStateFile=state;
 agent.initialInstalledVersion='4.0.0/1.0.0';
 agent.runner={listJobs:()=>active?[{state:'running'}]:[]};
 agent.onUpdateCommitted=()=>{restarts++;};
 assert.equal(await agent.reloadAfterCoreUpdate(),false);
 assert.equal(restarts,0);
 active=false;
 assert.equal(await agent.reloadAfterCoreUpdate(),true);
 assert.equal(await agent.reloadAfterCoreUpdate(),false);
 assert.equal(restarts,1);
});

test('Doctor failure diagnostics expose only bounded capability IDs, not private details', () => {
 const report={
   ok:false,healthStatus:'failed',
   requiredMissing:['lib.openpyxl','bad/path','mcp.gateway_control'],
   requiredDegraded:['skill.packs.linsumi'],
   skillsInvalid:['master_manifest'],
   capabilities:[
     {id:'lib.openpyxl',status:'MISSING',detail:'C:\\\\secret\\\\file'},
     {id:'mcp.gateway_control',status:'DEGRADED',detail:'Bearer sensitive-token'},
     {id:'bad/path',status:'MISSING',detail:'leak'},
     {id:'node.runtime',status:'READY',detail:'sensitive'},
   ],
 };
 const sanitized=summarizeDoctorForUpdater(report);
 assert.deepEqual(sanitized.requiredMissing,['lib.openpyxl','mcp.gateway_control']);
 assert.deepEqual(sanitized.failedCapabilities,[
   {id:'lib.openpyxl',status:'MISSING'},
   {id:'mcp.gateway_control',status:'DEGRADED'},
 ]);
 assert.equal(sanitized.healthStatus,'failed');
 assert.equal(sanitized.ok,false);
 assert.equal(JSON.stringify(sanitized).includes('Bearer'),false);
 assert.equal(JSON.stringify(sanitized).includes('secret'),false);
 assert.equal(JSON.stringify(sanitized).includes('bad/path'),false);
});

test('installed Windows Doctor persists a failure report outside the rollback tree', async t => {
 if(process.platform!=='win32')return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-doctor-diagnostic-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const programFiles=path.join(dir,'Program Files');
 const root=path.join(programFiles,'LinSuMi');
 const env={ProgramFiles:programFiles,ProgramData:path.join(dir,'ProgramData')};
 const target=path.join(env.ProgramData,'LinSuMi','Updater');
 await fs.mkdir(target,{recursive:true});
 const dest=await persistDoctorForUpdater({ok:false,healthStatus:'failed',
   requiredMissing:['git.cli'],capabilities:[{id:'git.cli',status:'MISSING',detail:'private'}]},
   root,{platform:'win32',env});
 assert.ok(dest?.endsWith('doctor-last-report.json'));
 const saved=JSON.parse(await fs.readFile(dest,'utf8'));
 assert.deepEqual(saved.requiredMissing,['git.cli']);
 assert.equal(JSON.stringify(saved).includes('private'),false);
});
