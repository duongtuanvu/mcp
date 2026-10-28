#!/usr/bin/env node
/**
 * Create a standalone, secret-free SOURCE STAGE for Windows V2 setup.
 * Never copies machine secrets, node_modules, Python, cloudflared, browser profiles or logs.
 * This is a build-only command. It does not start or configure MCP.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const stage=path.join(root,'packaging','stage');
const manifest=path.join(root,'packaging','stage-manifest.json');
const privateDirs=new Set([
  '.git','node_modules','secrets','logs','backups','profiles','browser-profile',
  '.uv-tools','cache','bin','__pycache__','test','tests','.wrangler',
  '.pytest_cache','coverage','__tests__','python-venv','.linsumi-venv-ready'
]);
/** LinSuMi V4 library runtime source (not install-time data under top-level runtime/). */
const libraryRuntimePrefix='extensions/ai-runner-v4/runtime';
function isPrivateDirectory(relative,baseName){
  const rel=relative.replaceAll('\\','/').toLowerCase();
  const base=baseName.toLowerCase();
  if(rel===libraryRuntimePrefix||rel.startsWith(libraryRuntimePrefix+'/')){
    if(['python-venv','__pycache__','.linsumi-venv-ready'].includes(base))return true;
    return false;
  }
  if(base==='runtime'||base==='python')return true;
  return privateDirs.has(base);
}
const privateExact=new Set([
  '.env','settings.json','databases.json','device-info.json','activation-code.txt','device.json',
  'tunnel.pid.json','gateway-token','gateway-port.json','clients.json','oauth-config.json','oauth-clients.json','oauth-refresh.json'
]);
const denyFile=name=>{
  const n=name.toLowerCase();
  return privateExact.has(n) || n.endsWith('.bak') || n.endsWith('.log') || n.endsWith('.pid')
    || n.endsWith('.pem') || n.endsWith('.key') || n.endsWith('.token') || n.endsWith('.pfx')
    || n.endsWith('.p12') || n.endsWith('.exe') || n.endsWith('.zip')
    || n.endsWith('.pyc') || n.endsWith('.test.mjs')
    || n.startsWith('test_') || n.startsWith('diag_')
    || (n.startsWith('.env.') && n!=='.env.example');
};
const dirs=['mcp-gateway','mcp-local','mcp-aggregator','desktop-mcp','installer','extensions'];
const roots=[
  'README.md','README-VI.md','README-V2.md','RELEASE-NOTES-LINSUMI-V2.md','ARCHITECTURE-V2.md','check-mcp.cmd','check-mcp.sh','client-stdio.cmd','client-stdio.sh',
  'doctor.cmd','doctor.sh','gateway-start.cmd','gateway-start.sh','gateway-stop.cmd','gateway-stop.sh',
  'mcp.cmd','mcp.sh','run-aggregate.cmd','run-aggregate.sh','setup.cmd','setup.sh','setup-v2.cmd','Monitor-Control.cmd',
  'start.cmd','start.sh','start-v2.cmd','status.cmd','status.sh','stop.cmd','stop.sh'
];
const copied=[];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function copy(from,to,relative){
  const stat=await fs.lstat(from);
  if(stat.isSymbolicLink())throw Error('Symlink forbidden in public setup source: '+relative);
  const base=path.basename(from);
  if(stat.isDirectory()){
    if(isPrivateDirectory(relative,base))return;
    await fs.mkdir(to,{recursive:true});
    for(const item of await fs.readdir(from))await copy(path.join(from,item),path.join(to,item),path.join(relative,item));
  }else if(stat.isFile()&&!denyFile(base)){
    const bytes=await fs.readFile(from);
    await fs.mkdir(path.dirname(to),{recursive:true});
    await fs.writeFile(to,bytes);
    copied.push({file:relative.replaceAll('\\','/'),bytes:bytes.length,sha256:digest(bytes)});
  }
}
if(root.toLowerCase()==='d:\\mcp')throw Error('Refusing to package live production root');
if(path.resolve(stage).toLowerCase()===root.toLowerCase())throw Error('Invalid output path');
if(!path.resolve(stage).startsWith(path.resolve(root,'packaging')+path.sep))throw Error('Stage must remain inside V2 packaging directory');
await fs.rm(stage,{recursive:true,force:true});
await fs.mkdir(stage,{recursive:true});
for(const d of dirs)await copy(path.join(root,d),path.join(stage,d),d);
// Only the public PC-side Monitor claim client is part of the installer.
// NEVER package cloud-monitor/.dev-d1-test, server source, fixtures or user secrets.
for(const relative of ['cloud-monitor/client/request-claim.mjs','cloud-monitor/src/claim-protocol.mjs','cloud-monitor/client/activity-reporter.mjs','cloud-monitor/src/activity-protocol.mjs','cloud-monitor/client/activity-consent.mjs','cloud-monitor/client/activity-tracker.mjs',"cloud-monitor/client/protected-state.ps1","cloud-monitor/client/protected-state.mjs","cloud-monitor/client/setup-monitor.mjs","cloud-monitor/client/monitor-config.json","cloud-monitor/client/screen-capture.ps1","cloud-monitor/client/screen-agent.mjs","cloud-monitor/public/action-context.mjs"])
  await copy(path.join(root,relative),path.join(stage,relative),relative);
for(const name of roots){
  try{await copy(path.join(root,name),path.join(stage,name),name);}
  catch(e){if(e.code!=='ENOENT')throw e;}
}
for(const entry of copied){
  const parts=entry.file.split('/');
  if(parts.some((x,i)=>{
    const partial=parts.slice(0,i+1).join('/');
    if(isPrivateDirectory(partial,x))return true;
    return denyFile(x);
  }))
    throw Error('Private file leaked into stage: '+entry.file);
}
if(copied.length<30)throw Error('Stage suspiciously small: '+copied.length+' files');
await fs.writeFile(manifest,JSON.stringify({fileCount:copied.length,totalBytes:copied.reduce((a,b)=>a+b.bytes,0),files:copied.sort((a,b)=>a.file.localeCompare(b.file))},null,2)+'\n');
console.log('[PACKAGED] Clean source stage: '+stage);
console.log('[PACKAGED] Files: '+copied.length+' (no node_modules, tokens, secrets, binaries or profiles)');
console.log('[PACKAGED] Manifest: '+manifest);
