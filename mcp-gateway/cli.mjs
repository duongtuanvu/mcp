#!/usr/bin/env node
import { ensureToken, addClient, ROOT, PORT } from './common.mjs';
import {setupOauth,oauthStatus} from './oauth.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR=path.dirname(fileURLToPath(import.meta.url));
const command=process.argv[2];
if(command==='init'){
  await ensureToken();console.log('[PASS] Gateway local auth token present (secret not printed).');
  console.log(`MCP local Streamable HTTP: http://127.0.0.1:${PORT}/mcp`);
}else if(command==='add-client'){
  if(!process.argv[3])throw new Error('Usage: node mcp-gateway/cli.mjs add-client <client-name>');
  const secret=await addClient(process.argv[3]);
  console.log(`Client: ${process.argv[3]}\nBearer token (SAVE THIS SECRET): ${secret}`);
  console.log('Restart gateway to ensure configuration changes are picked up if needed.');
}else if(command==='oauth:setup'||command==='oauth:rotate'){
  const passphrase=setupOauth({rotate:command==='oauth:rotate'});
  console.log('[PASS] OAuth authorization server configured (DCR, PKCE S256, refresh rotation).');
  console.log('[IMPORTANT] Save this admin passphrase in your password manager. It is shown only once.');
  console.log('OAUTH ADMIN PASSPHRASE: '+passphrase);
  console.log('[IMPORTANT] Restart Gateway when convenient; until restart the existing auth stays unchanged.');
}else if(command==='oauth:status'){
  console.log(JSON.stringify(oauthStatus(),null,2));
}else if(command==='start'){
  await ensureToken();
  async function alive(){try{const r=await fetch(`http://127.0.0.1:${PORT}/health`);return r.ok&&(await r.json()).ready;}catch{return false;}}
  if(!await alive()){
    const logdir=path.join(ROOT,'logs');await fsp.mkdir(logdir,{recursive:true});
    const fd=fs.openSync(path.join(logdir,'gateway-process.log'),'a');
    const child=spawn(process.execPath,[path.join(DIR,'server.mjs')],{cwd:ROOT,detached:true,windowsHide:true,stdio:['ignore',fd,fd]});
    child.unref();fs.closeSync(fd);
    let ready=false;for(let i=0;i<150;i++){if(await alive()){ready=true;break;}await new Promise(r=>setTimeout(r,200));}
    if(!ready)throw new Error('Gateway failed to start. Check logs/gateway-process.log');
  }
  console.log(`[PASS] Gateway running: http://127.0.0.1:${PORT}/mcp`);
}else if(command==='stop'){
  const {token}=await import('./common.mjs');
  let res;
  try{res=await fetch(`http://127.0.0.1:${PORT}/admin/shutdown`,{method:'POST',headers:{Authorization:`Bearer ${await token()}`}});}
  catch(e){if(e.cause?.code==='ECONNREFUSED'){console.log('[INFO] Gateway already stopped.');process.exit(0);}throw e;}
  if(!res.ok)throw new Error(`Could not stop gateway: HTTP ${res.status}`);
  console.log('[PASS] Gateway shutdown requested');
}else if(command==='doctor'){
  const res=await fetch(`http://127.0.0.1:${PORT}/health`);
  if(!res.ok||!(await res.json()).ready)throw new Error('Gateway not ready');
  console.log('[PASS] Shared MCP Gateway is running');
}else{
  console.log('Usage: node mcp-gateway/cli.mjs init | start | add-client <name> | doctor | stop | oauth:setup | oauth:status | oauth:rotate');process.exitCode=1;
}
