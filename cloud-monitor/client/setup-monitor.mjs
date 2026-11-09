// Automatic post-install enrollment. All credentials stay in a user-bound DPAPI envelope.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {requestMonitorClaim} from './request-claim.mjs';
import {validateMonitorEndpoint} from './activity-consent.mjs';
import {guardRoot,atomicJson,protectedState} from './protected-state.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export function startMonitorAgent(root){
 const child=spawn(process.execPath,[path.join(root,'cloud-monitor','client','screen-agent.mjs')],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'});child.unref();
}
function openDashboard(url){const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'});child.unref()}
async function ensureMcpToken(root,token){
 const file=path.join(root,'mcp-gateway','secrets','clients.json');let clients={};try{clients=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 const digest=createHash('sha256').update(token).digest('hex');if(clients['monitor-user']!==digest){clients['monitor-user']=digest;await atomicJson(file,clients)}
}
export async function completeMonitorSetup({root=ROOT,baseUrl,fetchFn=fetch,stateStore,launchAgent=startMonitorAgent,openBrowser=openDashboard,open=true,notice=()=>{}}={}){
 root=guardRoot(root);const store=stateStore||protectedState(root),dir=path.join(root,'runtime','monitor');await fs.mkdir(dir,{recursive:true});
 let config=baseUrl;if(!config){const c=JSON.parse(await fs.readFile(path.join(root,'cloud-monitor','client','monitor-config.json'),'utf8'));config=c.url}
 const url=validateMonitorEndpoint(config);if(!url)throw Error('Invalid configured Monitor endpoint');
 notice('LinSuMi Monitor: giao diện chat đang sử dụng để theo dõi công việc AI; Live Desktop tạm dừng.');
 const lockFile=path.join(dir,'setup.lock');let lock;
 try{lock=await fs.open(lockFile,'wx');await lock.writeFile(JSON.stringify({pid:process.pid}));}catch(e){
  if(e.code!=='EEXIST')throw e;
  const metadata=await fs.stat(lockFile).catch(()=>null);if(!metadata)return {ready:false,pending:true};
  let live=false;try{const saved=JSON.parse(await fs.readFile(lockFile,'utf8'));if(Number.isInteger(saved.pid)&&saved.pid>0){process.kill(saved.pid,0);live=true}}catch{}
  if(live)return {ready:false,pending:true};if(Date.now()-metadata.mtimeMs<30000){await new Promise(resolve=>setTimeout(resolve,1000));return completeMonitorSetup({root,baseUrl,fetchFn,stateStore:store,launchAgent,openBrowser,open,notice})}
  await fs.unlink(lockFile).catch(()=>{});return completeMonitorSetup({root,baseUrl,fetchFn,stateStore:store,launchAgent,openBrowser,open,notice});
 }
 try{
 let state=await store.read();
 if(!state){state={version:1,accessKey:randomBytes(32).toString('hex'),mcpToken:randomBytes(32).toString('base64url'),url};await store.write(state)}
 if(state.url!==url)throw Error('Monitor endpoint changed; explicit account migration required');
 await ensureMcpToken(root,state.mcpToken);
 const consentFile=path.join(dir,'activity-consent.json');let consent=null;try{consent=JSON.parse(await fs.readFile(consentFile,'utf8'))}catch{}
 // Preserve a user's Pause on rerun and on background retries.
 await atomicJson(consentFile,{version:3,enabled:consent?.version===3?consent.enabled===true:true,screen:true,descriptive:true,url,source:'setup',noticeVersion:1,updatedAt:Math.floor(Date.now()/1000)});
 if(process.env.LINSUMI_ENABLE_SCREEN_LIVE==='1')launchAgent(root);
 if(state.accountReady&&!open)return {ready:true,deviceId:state.deviceId};
  const identity=JSON.parse(await fs.readFile(path.join(root,'extensions','secrets','device.json'),'utf8'));
  const info=JSON.parse(await fs.readFile(path.join(root,'extensions','provision','device-info.json'),'utf8'));
  const claim=await requestMonitorClaim({baseUrl:url,identity,fetchFn});
  const response=await fetchFn(new URL('/api/setup/enroll',url),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({claimCode:claim.claimCode,accessKey:state.accessKey,displayName:os.hostname().slice(0,64),mcpUrl:info.mcpUrl,mcpToken:state.mcpToken}),signal:AbortSignal.timeout(20000)});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw Error('Monitor enrollment unavailable: '+response.status+' '+String(result.error||'error'));
  if(typeof result.ticket!=='string'||!/^[a-f0-9]{64}$/.test(result.ticket)||typeof result.deviceId!=='string')throw Error('Invalid Monitor enrollment response');
  state={...state,username:result.username,deviceId:result.deviceId,accountReady:true,...(result.recoveryCode?{recoveryCode:result.recoveryCode}:{})};
  await store.write(state);await atomicJson(path.join(dir,'setup-status.json'),{state:'ready',deviceId:state.deviceId,updatedAt:Math.floor(Date.now()/1000)});
  if(open||!state.browserOpened){openBrowser(url+'/#setup='+result.ticket);state.browserOpened=true;await store.write(state)}
  return {ready:true,deviceId:state.deviceId};
 }catch(e){await atomicJson(path.join(dir,'setup-status.json'),{state:'pending',updatedAt:Math.floor(Date.now()/1000)});throw e}
 finally{await lock?.close();await fs.unlink(lockFile).catch(()=>{})}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 completeMonitorSetup({notice:message=>console.log('[MONITOR] '+message)}).then(result=>console.log(result.ready?'[MONITOR] Account linked; dashboard opened.':'[MONITOR] Setup is completing in the background.')).catch(()=>{console.log('[MONITOR] Kết nối đang được hoàn tất tự động; MCP vẫn hoạt động.');if(process.env.LINSUMI_ENABLE_SCREEN_LIVE==='1')startMonitorAgent(ROOT)});
}
