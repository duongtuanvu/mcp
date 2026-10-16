#!/usr/bin/env node
/** Register stdio MCP bridge in installed AI clients, without altering other servers. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT, atomicWrite} from './shared.mjs';

export const CLIENTS=['claude','cursor','codex'];
function executableExists(names){
  for(const name of names){
    const cmd=process.platform==='win32'?'where':'which';
    const r=spawnSync(cmd,[name],{encoding:'utf8',windowsHide:true});
    if(r.status===0)return true;
  }
  return false;
}
export function clientConfig(name,{platform=process.platform,home=os.homedir(),appdata=process.env.APPDATA||path.join(home,'AppData','Roaming'),xdg=process.env.XDG_CONFIG_HOME||path.join(home,'.config')}={}){
  if(name==='cursor')return path.join(home,'.cursor','mcp.json');
  if(name==='codex')return path.join(home,'.codex','config.toml');
  if(name==='claude')return platform==='win32'?path.join(appdata,'Claude','claude_desktop_config.json'):path.join(xdg,'Claude','claude_desktop_config.json');
  throw new Error('Unknown client: '+name);
}
function launcher(client){
  if(process.platform==='win32')return {command:'cmd',args:['/d','/c',path.join(ROOT,'client-stdio.cmd'),`--client=${client}`]};
  return {command:'bash',args:[path.join(ROOT,'client-stdio.sh'),`--client=${client}`]};
}
export function detectClient(name){
  const file=clientConfig(name);
  const dirs={claude:['Claude.exe','claude'],cursor:['Cursor.exe','cursor'],codex:['codex.exe','codex']};
  const extra=process.platform==='win32' && name==='claude' && fs.existsSync(path.join(process.env.LOCALAPPDATA||'','Programs','Claude','Claude.exe'));
  return {name,file,detected:fs.existsSync(file)||extra||executableExists(dirs[name])};
}
const OWNED='local-all-in-one';
export async function installClient(name,{force=false,target:customTarget}={}){
  if(!CLIENTS.includes(name))throw new Error('Supported clients: '+CLIENTS.join(', '));
  const target=customTarget||clientConfig(name);
  if(!force&&!detectClient(name).detected)return {name,status:'not-installed',target};
  await fsp.mkdir(path.dirname(target),{recursive:true});
  const before=fs.existsSync(target)?await fsp.readFile(target,'utf8'):'';
  let after;
  if(name==='codex'){
    const section='[mcp_servers.local_all_in_one]';
    const command=process.platform==='win32'?'cmd':'bash';
    const args=launcher(name).args;
    const block=`${section}\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}\n`;
    const lines=before.split(/\r?\n/);
    const index=lines.findIndex(line=>line.trim()===section);
    if(index>=0){
      let end=index+1;
      while(end<lines.length&&!/^\s*\[/.test(lines[end]))end++;
      lines.splice(index,end-index,...block.trimEnd().split('\n'));
      after=lines.join('\n');
    }else after=before.replace(/\s*$/,'')+(before.trim()?'\n\n':'')+block;
  }else{
    let data;
    if(before.trim()){
      try{data=JSON.parse(before);}catch{throw new Error(`Invalid JSON at ${target}. Refusing to overwrite.`);}
    }else data={};
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid MCP JSON object');
    if(data.mcpServers!=null && (typeof data.mcpServers!=='object'||Array.isArray(data.mcpServers)))throw new Error('mcpServers must be an object');
    data.mcpServers??={};
    data.mcpServers[OWNED]=launcher(name);
    after=JSON.stringify(data,null,2)+'\n';
  }
  if(after===before)return {name,status:'unchanged',target};
  if(fs.existsSync(target))await fsp.copyFile(target,target+'.mcp-backup-'+Date.now());
  await atomicWrite(target,after,0o600);
  return {name,status:'configured',target};
}
export async function removeClient(name,{target:customTarget}={}){
  if(!CLIENTS.includes(name))throw new Error('Unsupported client');
  const target=customTarget||clientConfig(name);
  if(!fs.existsSync(target))return {name,status:'not-configured',target};
  const before=await fsp.readFile(target,'utf8');
  let after=before;
  if(name==='codex'){
    const lines=before.split(/\r?\n/);
    const index=lines.findIndex(line=>line.trim()==='[mcp_servers.local_all_in_one]');
    if(index>=0){let end=index+1;while(end<lines.length&&!/^\s*\[/.test(lines[end]))end++;lines.splice(index,end-index);after=lines.join('\n');}
  }else{
    const data=JSON.parse(before);
    if(data?.mcpServers&&Object.hasOwn(data.mcpServers,OWNED)){
      delete data.mcpServers[OWNED];after=JSON.stringify(data,null,2)+'\n';
    }
  }
  if(before===after)return {name,status:'not-configured',target};
  await fsp.copyFile(target,target+'.mcp-backup-'+Date.now());
  await atomicWrite(target,after,0o600);
  return {name,status:'removed',target};
}
async function main(){
  const [, ,cmd,...args]=process.argv;
  if(cmd==='list'){
    for(const name of CLIENTS){const x=detectClient(name);console.log(`${name.padEnd(7)} ${x.detected?'found':'not detected'}  ${x.file}`);}return;
  }
  if(!['install','remove'].includes(cmd))throw new Error('Usage: clients:list | clients:install [claude|cursor|codex] | clients:remove <name>');
  if(cmd==='remove'&&!args[0])throw new Error('Specify one client: clients:remove claude|cursor|codex');
  const names=args[0]?[args[0]]:CLIENTS;
  for(const name of names){const result=cmd==='install'?await installClient(name):await removeClient(name);console.log(`[${result.status}] ${name}: ${result.target}`);}
}
export {main as runClientsCli};
