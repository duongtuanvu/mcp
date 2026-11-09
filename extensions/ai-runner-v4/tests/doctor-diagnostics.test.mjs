import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { summarizeDoctorForUpdater, persistDoctorForUpdater } from '../runtime/capability-doctor.mjs';
import { resolveGitForDoctor } from '../runtime/dependency-check.mjs';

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

test('LocalService Doctor resolves machine-wide Git without an interactive PATH', async () => {
 const env={ProgramFiles:'C:\\Program Files','ProgramFiles(x86)':'C:\\Program Files (x86)',PATH:'C:\\Windows\\System32'};
 const visited=[];
 const candidate=await resolveGitForDoctor({platform:'win32',env,isFile:async file=>{
   visited.push(file);
   return file==='C:\\Program Files\\Git\\bin\\git.exe';
 }});
 assert.equal(candidate,'C:\\Program Files\\Git\\bin\\git.exe');
 assert.ok(visited.includes('C:\\Program Files\\Git\\cmd\\git.exe'));
 assert.ok(visited.includes('C:\\Program Files\\Git\\bin\\git.exe'));
 assert.ok(visited.every(p=>!p.includes('Users')));
});

test('Git Doctor retains PATH fallback on platforms without machine-wide Git', async () => {
 const candidate=await resolveGitForDoctor({platform:'win32',env:{ProgramFiles:'C:\\Test'},isFile:async()=>false});
 assert.equal(candidate,'git');
 assert.equal(await resolveGitForDoctor({platform:'linux'}),'git');
});
