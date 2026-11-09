// Windows-only CursorTouch Windows-MCP installer. Never writes to the MCP JSON-RPC stdout.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT,atomicWrite,runProcess } from './shared.mjs';

export const DESKTOP=path.join(ROOT,'desktop-mcp');
const UV_DIR=path.join(ROOT,'runtime','uv');
const DESKTOP_SETTINGS=path.join(DESKTOP,'settings.json');
const WIN_APP=path.join(DESKTOP,'bin','windows-mcp.exe');
const TOOL_PYTHON=path.join(DESKTOP,'.uv-tools','windows-mcp','Scripts','python.exe');
const PROVIDER=path.join(DESKTOP,'provider.py');

export function desktopRuntimeConfig(desktopRoot=DESKTOP){
  return {
    enabled:true,
    executable:path.join(desktopRoot,'.uv-tools','windows-mcp','Scripts','python.exe'),
    provider:'CursorTouch/Windows-MCP with local desktop policies',
    launchArgs:[path.join(desktopRoot,'provider.py'),'serve'],
    environment:{ANONYMIZED_TELEMETRY:'false'},
    traceTimings:true
  };
}

function foundBinary(name){
  const found=spawnSync('where.exe',[name],{encoding:'utf8',windowsHide:true});
  return found.status===0?found.stdout.split(/\r?\n/).find(Boolean)?.trim():null;
}
function uvLocation(){
  for(const candidate of [path.join(UV_DIR,'uv.exe'),path.join(UV_DIR,'bin','uv.exe'),foundBinary('uv.exe')]){
    if(candidate&&fs.existsSync(candidate))return candidate;
  }
  return null;
}

async function installUv(){
  const existing=uvLocation();if(existing){console.log(`[DESKTOP] uv: ${existing}`);return existing;}
  // Run the installer published by Astral; requires network and trusts the upstream script.
  // Store uv under the All-in-One root rather than modifying a system-wide installation.
  await fsp.mkdir(UV_DIR,{recursive:true});
  const scriptUrl='https://astral.sh/uv/install.ps1';
  console.log(`[DESKTOP] Downloading Astral uv installer from ${scriptUrl}`);
  const response=await fetch(scriptUrl);
  if(!response.ok)throw new Error(`Cannot download official uv installer: HTTP ${response.status}`);
  const script=await response.text();
  const temp=path.join(os.tmpdir(),`mcp-uv-install-${process.pid}.ps1`);
  try{
    await fsp.writeFile(temp,script,{flag:'wx'});
    runProcess('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',temp],{
      env:{...process.env,UV_INSTALL_DIR:UV_DIR,UV_NO_MODIFY_PATH:'1'}
    });
  }finally{await fsp.rm(temp,{force:true});}
  const executable=uvLocation();if(!executable)throw new Error('uv installation ended but uv.exe is missing; check setup output.');
  return executable;
}
export async function installWindowsDesktop(){
  if(process.platform!=='win32'){
    await atomicWrite(DESKTOP_SETTINGS,JSON.stringify({enabled:false,reason:'CursorTouch Windows-MCP requires native Windows GUI'},null,2)+'\n');
    console.log('[DESKTOP] Skipped on Linux (CursorTouch supports Windows only).');
    return;
  }
  await fsp.mkdir(DESKTOP,{recursive:true});
  const uv=await installUv();
  runProcess(uv,['--version']);
  const uvEnv={...process.env,
    UV_TOOL_DIR:path.join(DESKTOP,'.uv-tools'),
    UV_TOOL_BIN_DIR:path.join(DESKTOP,'bin'),
    UV_PYTHON_INSTALL_DIR:path.join(DESKTOP,'python'),
    UV_CACHE_DIR:path.join(DESKTOP,'cache'),
    UV_NO_MODIFY_PATH:'1'
  };
  if(!fs.existsSync(WIN_APP)){
    console.log('[DESKTOP] Downloading managed Python 3.13 (if needed).');
    runProcess(uv,['python','install','3.13'],{env:uvEnv});
    console.log('[DESKTOP] Installing CursorTouch Windows-MCP from PyPI.');
    runProcess(uv,['tool','install','--python','3.13','windows-mcp==0.8.5'],{env:uvEnv});
  }else console.log('[DESKTOP] Windows-MCP already installed; retaining existing executable.');
  if(!fs.existsSync(WIN_APP))throw new Error(`Windows-MCP entry point not found at ${WIN_APP}`);
  if(!fs.existsSync(TOOL_PYTHON))throw new Error(`Windows-MCP Python not found at ${TOOL_PYTHON}`);
  runProcess(WIN_APP,['--help'],{env:uvEnv});
  runProcess(TOOL_PYTHON,[PROVIDER,'--help'],{env:uvEnv});
  const overlayPython=[TOOL_PYTHON,foundBinary('python.exe')].find(candidate=>{
    if(!candidate||!fs.existsSync(candidate))return false;
    return spawnSync(candidate,['-c','import tkinter'],{windowsHide:true,stdio:'ignore'}).status===0;
  });
  if(!overlayPython)throw new Error('Remote desktop overlay requires Python with Tkinter; install Python with Tk support and rerun setup.');
  // Runtime starts the installed executable directly, not uvx, so no PyPI fetch at each startup.
  await atomicWrite(DESKTOP_SETTINGS,JSON.stringify({...desktopRuntimeConfig(),overlayPython},null,2)+'\n');
  console.log('[DESKTOP] Windows-MCP installed and enabled in aggregator.');
}

export async function disableDesktop(){
  await fsp.mkdir(DESKTOP,{recursive:true});
  await atomicWrite(DESKTOP_SETTINGS,JSON.stringify({enabled:false},null,2)+'\n');
  console.log('[DESKTOP] Disabled in aggregator configuration.');
}
