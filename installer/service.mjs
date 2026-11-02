#!/usr/bin/env node
/** Single start/stop entry point for the shared Gateway and optional OpenAI tunnel. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {ROOT,BIN,PROFILES,KEYFILE,SETTINGS,requireInstalled,runProcess} from './shared.mjs';
import {PORT} from '../mcp-gateway/common.mjs';
import {readHttps,tokenPath,HTTPS_PID,ensureHttpsBinary} from './https.mjs';
import {inspectWindowsTunnelService,selectHttpsRuntime,ensureWindowsTunnelService} from './windows-tunnel-service.mjs';

const CMD=process.argv[2];
const PIDFILE=path.join(ROOT,'tunnel-client','tunnel.pid.json');
const LOGFILE=path.join(ROOT,'logs','openai-tunnel.log');
const GATEWAY=path.join(ROOT,'mcp-gateway','cli.mjs');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function isAlive(pid){if(!Number.isSafeInteger(pid)||pid<1)return false;try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}}
async function getRunningTunnel() {
  try {
    const data=JSON.parse(await fsp.readFile(PIDFILE,'utf8'));
    if(isAlive(data.pid))return data;
    await fsp.rm(PIDFILE,{force:true});return null;
  }catch(e){if(e.code!=='ENOENT')await fsp.rm(PIDFILE,{force:true});return null;}
}
function cli(args){runProcess(process.execPath,[GATEWAY,...args]);}
async function startTunnel() {
  if(!fs.existsSync(SETTINGS)){
    console.log('[OPENAI] Not configured; only the shared Gateway is started.');
    return;
  }
  if(await getRunningTunnel()){
    console.log('[OPENAI] Tunnel already running; not launching a duplicate.');
    return;
  }
  const settings=await requireInstalled();
  const key=(await fsp.readFile(KEYFILE,'utf8')).trim();
  if(!key)throw new Error('OpenAI runtime API key is empty. Re-run setup.');
  await fsp.mkdir(path.dirname(LOGFILE),{recursive:true});
  const fd=fs.openSync(LOGFILE,'a');
  let proc;
  try{
    proc=spawn(BIN,['run','--profile',settings.profile],{
      cwd:ROOT,
      env:{...process.env,CONTROL_PLANE_API_KEY:key,TUNNEL_CLIENT_PROFILE_DIR:PROFILES},
      windowsHide:true,detached:true,stdio:['ignore',fd,fd]
    });
  } finally{fs.closeSync(fd);}
  let spawnError=null;
  proc.once('error',e=>{spawnError=e;});
  // Give Windows executables and tunnel auth errors time to fail before reporting success.
  await sleep(1400);
  if(spawnError||!isAlive(proc.pid)){
    throw new Error(`OpenAI tunnel failed to start. See ${LOGFILE}${spawnError?` (${spawnError.message})`:''}`);
  }
  try{
    await fsp.writeFile(PIDFILE,JSON.stringify({pid:proc.pid,profile:settings.profile,bin:BIN,startedAt:new Date().toISOString()},null,2)+'\n',{mode:0o600});
  }catch(e){proc.kill('SIGTERM');throw e;}
  proc.unref();
  console.log(`[PASS] OpenAI tunnel started (PID ${proc.pid}, profile ${settings.profile}).`);
  console.log(`[LOG] ${LOGFILE}`);
}
async function stopTunnel(){
  const data=await getRunningTunnel();
  if(!data){console.log('[OPENAI] Tunnel not running.');return;}
  if(data.bin!==BIN){throw new Error('PID metadata does not match installed binary; refusing to terminate an unrelated process.');}
  if(process.platform==='win32'){
    const result=spawnSync('taskkill',['/PID',String(data.pid),'/T','/F'],{encoding:'utf8',windowsHide:true});
    if(result.status!==0 && isAlive(data.pid))throw new Error(`Unable to stop tunnel PID ${data.pid}: ${result.stderr||result.stdout}`);
  } else {
    try{process.kill(-data.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')process.kill(data.pid,'SIGTERM');}
    for(let i=0;i<15 && isAlive(data.pid);i++)await sleep(100);
    if(isAlive(data.pid)){
      try{process.kill(-data.pid,'SIGKILL');}catch(e){if(e.code!=='ESRCH')throw e;}
    }
  }
  await fsp.rm(PIDFILE,{force:true});
  console.log('[PASS] OpenAI tunnel stopped.');
}
async function getHttpsProcess(){
  try{const data=JSON.parse(await fsp.readFile(HTTPS_PID,'utf8'));if(isAlive(data.pid))return data;await fsp.rm(HTTPS_PID,{force:true});return null;}
  catch(e){if(e.code!=='ENOENT')await fsp.rm(HTTPS_PID,{force:true});return null;}
}
async function startHttps(){
  const cfg=await readHttps();
  if(!cfg.active){console.log('[HTTPS] Not configured; local Gateway stays available.');return;}
  const provider=cfg.active;
  // Isolated PC1 test uses its own cloudflared child even when production has a service.
  const sideBySideTest=ROOT.toLowerCase()==='d:\\mcp-all-in-one-v2'
    && process.env.MCP_V2_PC1_TUNNEL_TEST==='1'
    && process.env.MCP_GATEWAY_TEST_MODE==='1'
    && process.env.MCP_GATEWAY_PORT==='31877';
  const hybridCore=process.env.MCP_V2_HYBRID_CORE==='1';
  const configuredMode=cfg.providers?.[provider]?.mode;
  if((sideBySideTest||hybridCore)&&configuredMode!=='managed')
    throw Error('Isolated V2 requires managed cloudflared mode; refusing to change Windows service');
  // LinSuMi managed tunnels never inspect, adopt, start or stop an external Cloudflared Service.
  const mode=configuredMode==='managed'
    ?'managed'
    :selectHttpsRuntime(configuredMode,inspectWindowsTunnelService(provider));
  if(mode==='service'){
    // Windows Service is authoritative. Stop only a stale MCP-managed child.
    if(await getHttpsProcess()){
      console.log('[HTTPS] Windows Service detected; stopping older MCP-managed process to avoid duplicate connectors.');
      await stopHttps();
    }
    const started=await ensureWindowsTunnelService(provider);
    console.log(`[HTTPS] Windows Service ${started.name}: ${started.state}; MCP will not launch another ${provider} process.`);
    return;
  }
  if(await getHttpsProcess()){console.log('[HTTPS] Existing MCP-managed tunnel running; no duplicate.');return;}
  const executable=await ensureHttpsBinary(provider);
  const secret=(await fsp.readFile(tokenPath(provider),'utf8')).trim();
  const host=cfg.providers?.[provider]?.hostname;
  if(!host||!secret)throw new Error('HTTPS hostname/token missing');
  const args=provider==='cloudflare'?['tunnel','run']:['http','--url',`https://${host}`,String(PORT)];
  const env={...process.env};
  if(provider==='cloudflare')env.TUNNEL_TOKEN=secret;
  else env.NGROK_AUTHTOKEN=secret;
  await fsp.mkdir(path.join(ROOT,'logs'),{recursive:true});
  const log=path.join(ROOT,'logs',provider+'-tunnel.log');
  const fd=fs.openSync(log,'a');let child;
  try{child=spawn(executable,args,{cwd:ROOT,env,detached:true,windowsHide:true,stdio:['ignore',fd,fd]});}finally{fs.closeSync(fd);}
  child.on('error',error=>console.error('[HTTPS] '+error.message));
  await sleep(1400);
  if(!isAlive(child.pid))throw new Error(`HTTPS tunnel did not start; see ${log}`);
  await fsp.mkdir(path.dirname(HTTPS_PID),{recursive:true});
  await fsp.writeFile(HTTPS_PID,JSON.stringify({pid:child.pid,provider,executable,startedAt:new Date().toISOString()},null,2)+'\n');
  child.unref();
  console.log(`[PASS] HTTPS tunnel running (${provider}) -> https://${host}/mcp; see ${log}`);
}
async function stopHttps(){
  const info=await getHttpsProcess();
  if(!info){
    console.log('[HTTPS] No MCP-managed tunnel process to stop. Windows Services are left unchanged.');
    return;
  }
  if(process.platform==='win32'){
    const res=spawnSync('taskkill',['/PID',String(info.pid),'/T','/F'],{encoding:'utf8',windowsHide:true});
    if(res.status!==0 && isAlive(info.pid))throw new Error('Cannot stop HTTPS tunnel: '+(res.stderr||res.stdout));
  }else{
    try{process.kill(-info.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')process.kill(info.pid,'SIGTERM');}
    for(let i=0;i<15 && isAlive(info.pid);i++)await sleep(100);
    if(isAlive(info.pid))try{process.kill(-info.pid,'SIGKILL');}catch(e){if(e.code!=='ESRCH')throw e;}
  }
  await fsp.rm(HTTPS_PID,{force:true});
  console.log('[PASS] MCP-managed HTTPS tunnel stopped. Windows Services are left unchanged.');
}
async function stopGateway(){cli(['stop']);}
async function main(){
  if(CMD==='start'){
    cli(['start']);
    await startTunnel();
    await startHttps();
    console.log('[READY] Gateway + optional OpenAI / HTTPS tunnels.');
  }else if(CMD==='stop'){
    await stopHttps();
    await stopTunnel();
    await stopGateway();
    console.log('[STOPPED] All-in-One stopped.');
  }else if(CMD==='status'){
    try{cli(['doctor']);}catch{console.log('[GATEWAY] Not ready.');}
    const t=await getRunningTunnel();console.log(t?`[OPENAI] Running (PID ${t.pid})`:'[OPENAI] Not running.');
    const h=await getHttpsProcess();
    console.log(h?`[HTTPS] MCP-managed ${h.provider} running (PID ${h.pid})`:'[HTTPS] No MCP-managed tunnel process.');
    const cfg=await readHttps();
    if(cfg.active){
      const configuredMode=cfg.providers?.[cfg.active]?.mode;
      const service=configuredMode==='managed'?null:inspectWindowsTunnelService(cfg.active);
      const mode=configuredMode==='managed'?'managed':selectHttpsRuntime(configuredMode,service);
      console.log(`[HTTPS] Provider ${cfg.active}, mode ${mode}, hostname ${cfg.providers?.[cfg.active]?.hostname||'not configured'}`);
      if(service?.installed)console.log(`[HTTPS] Windows Service ${service.name}: ${service.state}`);
    }
  }else if(CMD==='stop-openai')await stopTunnel();
  else if(CMD==='stop-https')await stopHttps();
  else throw new Error('Usage: service.mjs start|stop|status|stop-openai|stop-https');
}
main().catch(e=>{console.error('[ERROR] '+e.message);process.exitCode=1;});
