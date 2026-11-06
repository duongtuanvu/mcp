// WinSW wraps this foreground Node supervisor as the Windows Core service.
// Only Gateway+core MCP+Cloudflare run here. No Desktop/Browser worker in Session 0.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {gatewayPort} from '../../mcp-gateway/port-config.mjs';
import {createCoreUpdater} from './core-updater.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
if(process.platform!=='win32'&&process.env.MCP_V2_HYBRID_TEST_MODE!=='1')throw Error('Windows service host requires Windows');
if(process.env.MCP_V2_HYBRID_CORE!=='1')throw Error('Refusing to run service-host without MCP_V2_HYBRID_CORE=1');
const node=process.execPath,service=path.join(ROOT,'installer','service.mjs');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let stopping=false,child=null;
let coreUpdater=null,lastUpdateCheck=0;
// Manual approvals must be picked up promptly; periodic checks never install
// without explicit Cloud authorization. One check per minute, no WebSocket in Session 0.
const UPDATE_CHECK_MS=60*1000;
const log=s=>console.log('[V2-SERVICE] '+s);
async function runningGateway(){
  try{const response=await fetch('http://127.0.0.1:'+gatewayPort()+'/health',{signal:AbortSignal.timeout(2500)});
    return response.ok && (await response.json()).ready===true;
  }catch{return false;}
}
async function tunnelRunning(){
  try{
    const info=JSON.parse(await fs.readFile(path.join(ROOT,'https-tunnel','tunnel.pid.json'),'utf8'));
    if(!Number.isSafeInteger(info.pid)||info.pid<1)return false;
    process.kill(info.pid,0);return true;
  }catch{return false;}
}
async function startComponents(){
  if(stopping)return;
  await new Promise((resolve,reject)=>{
    child=spawn(node,[service,'start'],{
      cwd:ROOT,env:{...process.env,MCP_V2_HYBRID_CORE:'1'},
      windowsHide:true,stdio:['ignore','pipe','pipe']
    });
    child.stdout.on('data',data=>log(data.toString('utf8').slice(0,1300)));
    child.stderr.on('data',data=>log('ERR '+data.toString('utf8').slice(0,1300)));
    child.once('error',reject);
    child.once('close',code=>{child=null;code===0?resolve():reject(Error('Core bootstrap exit '+code));});
  });
}
async function stopComponents(){
  if(child)try{child.kill();}catch{}
  await new Promise(resolve=>{
    const stop=spawn(node,[service,'stop'],{cwd:ROOT,windowsHide:true,stdio:'ignore',env:{...process.env,MCP_V2_HYBRID_CORE:'1'}});
    stop.once('error',resolve);stop.once('close',resolve);
  });
}
const shutdown=()=>{stopping=true;};
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
// The update controller runs under LocalService, never inside the user AI Agent.
// A successful signed update restarts this WinSW-managed service without UAC.
while(!stopping){
  try{
    if(!await runningGateway()||!await tunnelRunning()){
      log('Core/Tunnel needs startup or recovery');
      await startComponents();
    }
    if(Date.now()-lastUpdateCheck>=UPDATE_CHECK_MS){
      try{
        if(!coreUpdater)coreUpdater=await createCoreUpdater(ROOT);
        if(coreUpdater){
        lastUpdateCheck=Date.now();
        if(await coreUpdater.check()){
          log('Signed update committed: restarting Core service');
          await stopComponents();
          // WinSW already has onfailure=restart. An intentional nonzero exit
          // reloads service-host from the newly installed source.
          process.exit(78);
        }}
      }catch(error){log('Updater check failed: '+String(error?.code||error?.name||'ERROR').slice(0,55));}
    }
  }catch(error){log('Recoverable start error: '+error.message);}
  for(let i=0;i<30&&!stopping;i++)await pause(1000);
}
await stopComponents();
log('Service host stopped cleanly');
