import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
export function guardRoot(root){const value=path.resolve(root).replaceAll('/','\\').replace(/\\+$/,'').toLowerCase();if(['d:\\mcp','d:\\mcp-v2-zip-test-r3'].includes(value))throw Error('Protected MCP installation; refusing Monitor setup');return path.resolve(root)}
export async function atomicJson(file,data){await fs.mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify(data)+'\n',{mode:0o600,flag:'wx'});await fs.rename(temp,file)}finally{await fs.unlink(temp).catch(()=>{})}}
function dpapi(root,operation,text){
 if(process.platform!=='win32')throw Error('Monitor credentials require Windows DPAPI');
 const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,'cloud-monitor','client','protected-state.ps1')],{input:JSON.stringify({operation,text}),encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:1024*1024});
 if(r.status!==0||r.error)throw Error('Cannot access protected Monitor setup state');return r.stdout.trim();
}
function protectAcl(file){
 const who=spawnSync('whoami.exe',['/user'],{encoding:'utf8',windowsHide:true});const sid=who.stdout?.match(/S-1-[0-9]+(?:-[0-9]+)+/)?.[0];if(!sid||who.status!==0)throw Error('Cannot protect Monitor credentials');
 const r=spawnSync('icacls.exe',[file,'/inheritance:r','/grant:r','*'+sid+':F','*S-1-5-18:F'],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('Cannot protect Monitor credentials');
}
export function protectedState(root){
 guardRoot(root);const file=path.join(root,'runtime','monitor','setup-state.dpapi');
 return {async read(){try{return JSON.parse(dpapi(root,'unprotect',await fs.readFile(file,'utf8')))}catch(e){if(e.code==='ENOENT')return null;throw e}},async write(value){await fs.mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temp,dpapi(root,'protect',JSON.stringify(value)),{flag:'wx',mode:0o600});protectAcl(temp);await fs.rename(temp,file);protectAcl(file)}finally{await fs.unlink(temp).catch(()=>{})}}};
}
