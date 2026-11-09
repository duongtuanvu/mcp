/** Optional HTTPS reverse tunnel for the loopback Gateway. Auth remains at the Gateway. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {gunzipSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {ROOT,atomicWrite,extractBinaryFromZip,runProcess,protectKeyWindows} from './shared.mjs';
import {promptText,promptSecret} from './config.mjs';
import {inspectWindowsTunnelService,selectHttpsRuntime} from './windows-tunnel-service.mjs';
export const HTTPS_DIR=path.join(ROOT,'https-tunnel');
export const HTTPS_SETTINGS=path.join(HTTPS_DIR,'settings.json');
const TOKENS=path.join(HTTPS_DIR,'secrets');
export const HTTPS_PID=path.join(HTTPS_DIR,'tunnel.pid.json');
const ALLOWED=new Set(['cloudflare','ngrok']);
export function validHostname(text){
  const s=String(text||'').trim().toLowerCase();
  if(s.length>253||!s||s.endsWith('.')||!s.includes('.')||!/^[a-z0-9.-]+$/.test(s)||s.split('.').some(x=>!x||x.length>63||x.startsWith('-')||x.endsWith('-')))throw new Error('Enter a public DNS hostname, e.g. mcp.example.com');
  if(s==='localhost'||s.endsWith('.localhost')||s==='127.0.0.1')throw new Error('Public hostname required');
  return s;
}
export async function readHttps(){
  try{return JSON.parse(await fsp.readFile(HTTPS_SETTINGS,'utf8'));}catch(e){if(e.code==='ENOENT')return {active:null,providers:{}};throw e;}
}
export function tokenPath(provider){if(!ALLOWED.has(provider))throw new Error('Unknown HTTPS provider');return path.join(TOKENS,provider+'.token');}
export async function saveHttps(provider,hostname,secret,{binary}={}){
  if(!ALLOWED.has(provider))throw new Error('Use cloudflare or ngrok');
  hostname=validHostname(hostname);
  if(!secret||secret.trim().length<16||/\s/.test(secret.trim()))throw new Error('Tunnel token is missing, too short or contains whitespace');
  const current=await readHttps();
  const previous=current.providers?.[provider]||{};
  current.providers??={};
  current.providers[provider]={hostname,mode:'managed',binary:binary||previous.binary||null};
  current.active=provider;
  await atomicWrite(tokenPath(provider),secret.trim()+'\n');
  await protectKeyWindows(tokenPath(provider));
  await atomicWrite(HTTPS_SETTINGS,JSON.stringify(current,null,2)+'\n');
  return {provider,hostname};
}
export async function saveHttpsService(provider,hostname){
  if(!ALLOWED.has(provider))throw new Error('Use cloudflare or ngrok');
  hostname=validHostname(hostname);
  const service=inspectWindowsTunnelService(provider);
  if(!service.installed)throw new Error('Windows Service '+service.name+' is not installed');
  const current=await readHttps();
  const previous=current.providers?.[provider]||{};
  current.providers??={};
  current.providers[provider]={hostname,mode:'service',serviceName:service.name,binary:previous.binary||null};
  current.active=provider;
  // Service installation already owns its token/config. Do not copy it into MCP.
  await atomicWrite(HTTPS_SETTINGS,JSON.stringify(current,null,2)+'\n');
  return {provider,hostname,serviceName:service.name,state:service.state};
}
function findOnPath(name){
  const command=process.platform==='win32'?'where':'which';
  const result=spawnSync(command,[name],{encoding:'utf8',windowsHide:true});
  return result.status===0?result.stdout.split(/\r?\n/).map(x=>x.trim()).find(Boolean):null;
}
function platformArch(){
  if(!['win32','linux'].includes(process.platform)||!['x64','arm64'].includes(process.arch))throw new Error('Automatic tunnel install supports Windows/Linux x64/arm64. Install CLI manually for your platform.');
  return process.arch==='x64'?'amd64':'arm64';
}
async function downloadBytes(url){const res=await fetch(url,{headers:{'User-Agent':'MCP-All-in-One/1.4'}});if(!res.ok)throw new Error(`Download failed HTTP ${res.status} (${url})`);return Buffer.from(await res.arrayBuffer());}
function extractTarBinary(bytes,basename){
  const raw=gunzipSync(bytes);let at=0;
  while(at+512<=raw.length){
    const header=raw.subarray(at,at+512),name=header.subarray(0,100).toString('utf8').replace(/\0.*$/,'');
    if(!name)break;
    const length=parseInt(header.subarray(124,136).toString().replace(/\0.*$/,'').trim(),8)||0;
    const kind=header[156];
    const content=raw.subarray(at+512,at+512+length);
    if(path.posix.basename(name)===basename){
      if(kind!==0&&kind!==48)throw new Error('Tar entry is not a regular executable');
      if(content.length<10000)throw new Error('Suspicious executable');
      return content;
    }
    at+=512+Math.ceil(length/512)*512;
  }
  throw new Error(`No ${basename} executable in archive`);
}
export async function ensureHttpsBinary(provider){
  if(!ALLOWED.has(provider))throw new Error('Unsupported provider');
  const current=await readHttps();
  const preferred=current.providers?.[provider]?.binary;
  if(preferred&&fs.existsSync(preferred))return preferred;
  const executable=provider==='cloudflare'?'cloudflared':'ngrok';
  const win=process.platform==='win32';
  const installed=findOnPath(win?executable+'.exe':executable);
  if(installed)return installed;
  const local=path.join(HTTPS_DIR,'bin',executable+(win?'.exe':''));
  if(fs.existsSync(local))return local;
  const arch=platformArch();
  await fsp.mkdir(path.dirname(local),{recursive:true});
  let bytes;
  if(provider==='cloudflare'){
    const api=await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest',{headers:{'User-Agent':'MCP-All-in-One/1.4','Accept':'application/vnd.github+json'}});
    if(!api.ok)throw new Error('Unable to obtain official Cloudflare release metadata');
    const manifest=await api.json();
    const assetName=win?`cloudflared-windows-${arch}.exe`:`cloudflared-linux-${arch}`;
    const asset=manifest.assets?.find(x=>x.name===assetName);
    if(!asset?.browser_download_url||!/^sha256:[a-f0-9]{64}$/i.test(asset.digest||''))throw new Error('Official Cloudflare release missing SHA256 digest; install cloudflared manually');
    bytes=await downloadBytes(asset.browser_download_url);
    const actual=createHash('sha256').update(bytes).digest('hex');
    if(actual!==asset.digest.slice(7).toLowerCase())throw new Error('Cloudflare SHA256 mismatch');
  }else{
    const target=`${win?'windows':'linux'}-${arch}`;
    const extension=win?'zip':'tgz';
    const url=`https://bin.ngrok.com/c/bNyj1mQVY4c/ngrok-v3-stable-${target}.${extension}`;
    const archive=await downloadBytes(url);
    bytes=win?extractBinaryFromZip(archive,'ngrok.exe'):extractTarBinary(archive,'ngrok');
    // ngrok stable download has TLS but no pinned checksum manifest here; no claim of verified digest.
  }
  await atomicWrite(local,bytes,0o755);
  if(!win)await fsp.chmod(local,0o755);
  runProcess(local,['version']);
  return local;
}
export async function runHttpsCli(command){
  if(command==='status'){
    const config=await readHttps();
    const providers={};
    for(const [provider,entry] of Object.entries(config.providers||{})){
      const service=entry.mode==='managed'?null:inspectWindowsTunnelService(provider);
      let runtime;
      try{runtime=entry.mode==='managed'?'managed':selectHttpsRuntime(entry.mode,service);}catch{runtime='service (missing)';}
      providers[provider]={hostname:entry.hostname,url:`https://${entry.hostname}/mcp`,
        configuredMode:entry.mode||'managed',effectiveMode:runtime,
        service:service?{name:service.name,installed:service.installed,state:service.state}:null,
        token:runtime==='service'?'managed by Windows Service':'stored separately if managed mode'};
    }
    console.log(JSON.stringify({active:config.active,providers},null,2));
    return;
  }
  if(command==='disable'){
    // Stop just the HTTPS process before disabling; OpenAI and Gateway remain running.
    runProcess(process.execPath,[path.join(ROOT,'installer','service.mjs'),'stop-https']);
    const config=await readHttps();config.active=null;await atomicWrite(HTTPS_SETTINGS,JSON.stringify(config,null,2)+'\n');
    console.log('[PASS] MCP-managed HTTPS disabled; configuration retained.');
    console.log('[INFO] Externally installed Windows Services are NOT stopped by this command. Disable them separately if needed.');
    return;
  }
  if(!['setup','switch'].includes(command))throw new Error('Usage: https:setup | https:status | https:switch | https:disable');
  const config=await readHttps();
  const provider=(await promptText('HTTPS provider (cloudflare/ngrok)',{defaultValue:config.active||'cloudflare'})).trim().toLowerCase();
  if(!ALLOWED.has(provider))throw new Error('Expected cloudflare or ngrok');
  const previous=config.providers?.[provider];
  if(command==='switch'&&previous){config.active=provider;await atomicWrite(HTTPS_SETTINGS,JSON.stringify(config,null,2)+'\n');console.log('[PASS] Switched to '+provider+'; restart services.');return;}
  const host=validHostname(await promptText('Public hostname (DNS already configured on provider)',{defaultValue:previous?.hostname||''}));
  const service=inspectWindowsTunnelService(provider);
  if(service.installed){
    await saveHttpsService(provider,host);
    console.log(`[PASS] HTTPS ${provider} uses Windows Service ${service.name} (${service.state}) -> https://${host}/mcp`);
    console.log('[INFO] No tunnel token input is needed: Windows Service already has its own credentials.');
    console.log('[IMPORTANT] Verify the service is configured for the intended Tunnel and hostname in the provider dashboard.');
  }else{
    const secret=await promptSecret(provider==='cloudflare'?'Cloudflare tunnel token':'ngrok authtoken');
    const binary=await ensureHttpsBinary(provider);
    await saveHttps(provider,host,secret,{binary});
    console.log(`[PASS] HTTPS ${provider} configured in MCP-managed mode: https://${host}/mcp`);
  }
  console.log('[IMPORTANT] Route the public hostname to http://127.0.0.1:31876. MCP Gateway Bearer authentication remains mandatory.');
  console.log('[IMPORTANT] Use start.cmd to apply configuration; externally installed Windows Services remain independently managed.');
}
