import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {randomUUID,sign} from 'node:crypto';
import {readActivityConsent} from './activity-consent.mjs';
import {guardRoot,atomicJson,protectedState} from './protected-state.mjs';
import {completeMonitorSetup} from './setup-monitor.mjs';
import {startScreenControl,writeControlFile} from './screen-control.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export function createCaptureDriver(root){
 let child=null,pending=null;
 function close(){try{child?.stdin.write('{"command":"close"}\n');child?.kill()}catch{}child=null;if(pending){clearTimeout(pending.timer);pending.reject(Error('capture_closed'));pending=null}}
 async function capture(){
  if(!child){
   child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(root,'cloud-monitor/client/screen-capture.ps1')],{windowsHide:true,stdio:['pipe','pipe','ignore']});
   createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{if(!pending)return;let data;try{data=JSON.parse(line)}catch{return}const current=pending;pending=null;clearTimeout(current.timer);current.resolve(data)});
   child.once('exit',()=>{child=null;if(pending){clearTimeout(pending.timer);pending.reject(Error('capture_unavailable'));pending=null}});
   child.once('error',close);
  }
  if(pending)throw Error('capture_busy');
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending=null;close();reject(Error('capture_timeout'))},5000);pending={resolve,reject,timer};child.stdin.write('{"command":"capture"}\n',e=>{if(e&&pending){clearTimeout(timer);pending=null;reject(e)}})});
 }
 return {capture,close};
}
export function createScreenAgent({root=ROOT,fetchFn=fetch,captureDriver=createCaptureDriver(root),readConsent=readActivityConsent,stateStore,bootstrap=completeMonitorSetup}={}){
 root=guardRoot(root);const store=stateStore||protectedState(root);
 let closed=false,identity=null,setupState=null,lease=null,leaseUrl=null,sequence=0,lastState=null,bootstrapAt=0,waiter=null;
 const sessions=new Map();
 const statusFile=path.join(root,'runtime/monitor/screen-status.json');
 function wake(){const current=waiter;waiter=null;current?.();}
 function waitForWork(ms){if(closed)return Promise.resolve();return new Promise(resolve=>{const timer=setTimeout(()=>{waiter=null;resolve();},ms);waiter=()=>{clearTimeout(timer);resolve();};if(closed)wake();});}
 async function reportLocal(state){if(lastState!==state){lastState=state;await atomicJson(statusFile,{state,updatedAt:Math.floor(Date.now()/1000)})}}
 async function network(route,{method='GET',body,headers={}}={}){
  const response=await fetchFn(new URL(route,leaseUrl),{method,headers:{...headers,authorization:'Bearer '+lease.token,...(body&&!(body instanceof Uint8Array)?{'content-type':'application/json'}:{})},body:body?(body instanceof Uint8Array?body:JSON.stringify(body)):undefined,signal:AbortSignal.timeout(5000)});
  if(response.status===401){lease=null;throw Error('screen_lease_expired')};if(!response.ok)throw Error('screen_unavailable');return response;
 }
 function validSession(message){return message&&(message.type==='screen.start'||message.type==='screen.stop')&&UUID.test(message.sessionId||'')&&UUID.test(message.viewerId||'');}
 async function handleControl(message){
  if(!validSession(message))return {ok:false,code:'invalid_session'};
  if(message.type==='screen.stop'){
   sessions.delete(message.sessionId);
   if(!sessions.size)captureDriver.close();
   wake();
   return {ok:true,state:sessions.size?'sharing':'ready'};
  }
  if(sessions.size>=4&&!sessions.has(message.sessionId))return {ok:false,code:'too_many_viewers'};
  sessions.set(message.sessionId,{viewerId:message.viewerId});
  const consent=await readConsent(root);
  if(!consent.enabled||!consent.screen){sessions.delete(message.sessionId);if(!sessions.size)captureDriver.close();return {ok:false,code:'paused'};}
  wake();
  return {ok:true,state:'ready'};
 }
 async function tick(){
  if(closed)return 3000;
  const consent=await readConsent(root);
  if(!consent.enabled||!consent.screen){
   sessions.clear();
   if(lease&&lastState!=='paused'){await network('/api/screen/agent/status?deviceId='+lease.deviceId,{method:'POST',body:{state:'paused'}}).catch(()=>{});lease=null}
   captureDriver.close();await reportLocal('paused');return 1000;
  }
  // Idle readiness is local. Demand polling stays at zero until a viewer is authorized.
  if(!sessions.size){captureDriver.close();await reportLocal('ready');return 3000}
  try{
   if(!setupState){try{setupState=await store.read()}catch{setupState=null}}
   if(!setupState?.accountReady){
    if(Date.now()-bootstrapAt>15000){bootstrapAt=Date.now();await bootstrap({root,open:false,launchAgent:()=>{},stateStore:store,fetchFn,baseUrl:consent.url});setupState=await store.read()}
    if(!setupState?.accountReady){await reportLocal('connecting');return 3000}
   }
   if(leaseUrl&&leaseUrl!==consent.url){lease=null;setupState=null;throw Error('monitor_endpoint_changed')}
   leaseUrl=consent.url;
   if(!lease||lease.expiresAt<=Math.floor(Date.now()/1000)+8){
    if(!identity)identity=JSON.parse(await fs.readFile(path.join(root,'extensions/secrets/device.json'),'utf8'));
    const proof={provisionDeviceId:identity.deviceId,requestId:randomUUID(),eventTime:Math.floor(Date.now()/1000)};
    proof.signature=sign('sha256',Buffer.from(JSON.stringify(['linsumi-device-request-v1','screen-lease',proof.provisionDeviceId,proof.requestId,proof.eventTime])+'\n'),{key:identity.privateKeyPem,dsaEncoding:'ieee-p1363'}).toString('base64url');
    const response=await fetchFn(new URL('/api/screen/lease',leaseUrl),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(proof),signal:AbortSignal.timeout(7000)});
    if(!response.ok)throw Error('screen_not_linked');lease=await response.json();sequence=0;
   }
   const frame=await captureDriver.capture();
   const current=await readConsent(root);
   if(!current.enabled||!current.screen||current.url!==consent.url||!sessions.size)return 200;
   if(frame.state!=='sharing'){
    const state=['locked','unavailable'].includes(frame.state)?frame.state:'unavailable';await network('/api/screen/agent/status?deviceId='+lease.deviceId,{method:'POST',body:{state}});await reportLocal(state);return 2000;
   }
   const bytes=frame.bytes||new Uint8Array(Buffer.from(frame.jpegBase64||'','base64'));
   const uploaded=await (await network('/api/screen/agent/frame?deviceId='+lease.deviceId,{method:'POST',body:bytes,headers:{'content-type':'image/jpeg','x-frame-sequence':String(++sequence)}})).json();
   if(!uploaded.accepted){sessions.clear();captureDriver.close();await reportLocal('ready');return 3000}
   await reportLocal('sharing');return 1000;
  }catch{await reportLocal('connecting');return 3000}
 }
 async function run(){try{setupState=await store.read()}catch{}while(!closed){if(!sessions.size){await waitForWork(30000);continue}const delay=await tick().catch(()=>3000);if(!closed)await pause(delay)}}
 function stop(){closed=true;captureDriver.close();wake()}
 return {tick,run,stop,handleControl};
}
async function main(){
 guardRoot(ROOT);const dir=path.join(ROOT,'runtime/monitor');await fs.mkdir(dir,{recursive:true});const lock=path.join(dir,'screen-agent.lock');
 let handle;try{handle=await fs.open(lock,'wx');await handle.writeFile(JSON.stringify({pid:process.pid}));await handle.close()}catch(e){if(e.code!=='EEXIST')throw e;const info=await fs.stat(lock).catch(()=>null);let live=false;try{const value=JSON.parse(await fs.readFile(lock,'utf8'));if(Number.isInteger(value.pid)&&value.pid>0){process.kill(value.pid,0);live=true}}catch{}if(live)return;if(!info||Date.now()-info.mtimeMs<30000){await pause(1000);return main()}await fs.unlink(lock).catch(()=>{});return main()}const agent=createScreenAgent({root:ROOT});
 const control=await startScreenControl({onCommand:message=>agent.handleControl(message)});
 const controlFile=await writeControlFile(ROOT,control);
 async function stop(){agent.stop();control.server.close();await fs.unlink(controlFile).catch(()=>{});try{const own=JSON.parse(await fs.readFile(lock,'utf8'));if(own.pid===process.pid)await fs.unlink(lock)}catch{}process.exit(0)}
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
 await agent.run();
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{process.exitCode=1});
