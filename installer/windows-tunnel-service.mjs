/** Windows Tunnel service discovery; never reads or prints service command-line secrets. */
import {spawnSync} from 'node:child_process';

const NAMES=Object.freeze({cloudflare:'Cloudflared',ngrok:'ngrok'});
export function windowsServiceName(provider){
  if(!Object.hasOwn(NAMES,provider))throw new Error('Unsupported HTTPS provider');
  return NAMES[provider];
}
export function inspectWindowsTunnelService(provider,{platform=process.platform,run=spawnSync}={}){
  const name=windowsServiceName(provider);
  if(platform!=='win32')return {name,installed:false,state:'not-supported'};
  const res=run('sc.exe',['query',name],{encoding:'utf8',windowsHide:true});
  if(res.error)throw new Error('Unable to inspect Windows service '+name+': '+res.error.message);
  const output=String(res.stdout||'')+'\n'+String(res.stderr||'');
  if(res.status===0){
    const match=output.match(/STATE\s*:\s*\d+\s+([A-Z_]+)/i);
    if(!match)throw new Error('Unexpected service status for '+name+'; refusing duplicate connector');
    return {name,installed:true,state:match[1].toUpperCase()};
  }
  if(/\b1060\b/.test(output)||res.status===1060)return {name,installed:false,state:'not-installed'};
  throw new Error('Cannot determine Windows service state for '+name+' (code '+String(res.status)+'); refusing duplicate connector');
}
export function selectHttpsRuntime(mode,service){
  if(mode==='managed')return 'managed'; // Own connector and token, independent of other Windows Services.
  if(service.installed)return 'service';
  if(mode==='service')throw new Error('Configured Windows Service '+service.name+' not found; refusing fallback to a second connector');
  return 'managed';
}
export async function ensureWindowsTunnelService(provider,{platform=process.platform,run=spawnSync,wait=ms=>new Promise(r=>setTimeout(r,ms)),polls=30}={}){
  const options={platform,run};
  const found=inspectWindowsTunnelService(provider,options);
  if(!found.installed)throw new Error('Windows service '+found.name+' is not installed');
  if(found.state==='RUNNING')return found;
  if(found.state==='STOPPED'){
    const started=run('sc.exe',['start',found.name],{encoding:'utf8',windowsHide:true});
    const output=String(started.stdout||'')+'\n'+String(started.stderr||'');
    if(started.error||started.status!==0&&!/\b1056\b/.test(output))
      throw new Error('Unable to start Windows service '+found.name+' (may require Administrator); start it manually.');
  }
  for(let i=0;i<polls;i++){
    const check=inspectWindowsTunnelService(provider,options);
    if(check.state==='RUNNING')return check;
    if(!check.installed)throw new Error('Windows service disappeared during startup: '+found.name);
    await wait(300);
  }
  throw new Error('Windows service '+found.name+' did not reach RUNNING state');
}
