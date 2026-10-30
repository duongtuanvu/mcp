#!/usr/bin/env node
// Single public stdio MCP endpoint for the existing Node MCP and CursorTouch Windows-MCP.
// Dependencies: only Node.js 20+. Child stderr is sent to stderr; stdout remains JSON-RPC only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { isMcpToolAllowed } from './tool-policy.mjs';
import { RemoteBrowser } from './browser.mjs';
import { checkPersonalCdpReady } from './cdp-consent-flow.mjs';
import { dismissChromeAutomationInfobarNative, parseChromeConsentSnapshot, approveChromeConsentNative } from './cdp-consent-approval.mjs';
import { discoverPersonalBrowser } from './browser-preferences.mjs';
import { RemoteOverlay } from './overlay.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const CONFIG=path.join(ROOT,'desktop-mcp','settings.json');
const VERSION='1.1.0';
const HYBRID_CORE=process.env.MCP_V2_HYBRID_CORE==='1';
const HYBRID_GUI=process.env.MCP_V2_HYBRID_GUI==='1';
if(HYBRID_CORE&&HYBRID_GUI)throw Error('Core and GUI runtime modes are mutually exclusive');
const browserEnabled=!HYBRID_CORE&&process.platform==='win32'&&
  (process.env.MCP_AGGREGATOR_TEST_MODE!=='1'||process.env.MCP_AGGREGATOR_TEST_BROWSER==='1');
const browsers=browserEnabled?{
  personal:new RemoteBrowser({root:ROOT,channel:'chrome',mode:'personal'}),
}:null;
let browser=browsers?.personal||null;
// Native Windows focus selects the foreground Chrome window, not a website
// tab. CDP separately verifies the selected personal profile after consent.
async function focusPersonalWindowNative({channel,targetUrl,executable}){
  const python=children?.desktop?.overlayPython||children?.desktop?.command;
  const helper=path.join(ROOT,'desktop-mcp','personal_browser_focus.py');
  if(!python||!fs.existsSync(python)||!fs.existsSync(helper)){
    throw Error('PERSONAL_BROWSER_FOCUS_UNAVAILABLE: Desktop Python helper is not configured');
  }
  return new Promise((resolve,reject)=>{
    let stdout='',done=false,child;
    const finish=(error,status)=>{
      if(done)return;
      done=true;clearTimeout(timer);
      if(error)reject(error);else resolve(status);
    };
    try{
      child=spawn(python,[helper,channel,targetUrl,executable],{
        cwd:ROOT,windowsHide:true,stdio:['ignore','pipe','ignore'],shell:false
      });
    }catch(error){
      reject(Error('PERSONAL_BROWSER_FOCUS_LAUNCH_FAILED: '+error.message));return;
    }
    const timer=setTimeout(()=>{
      try{child.kill('SIGKILL');}catch{}
      finish(Error('PERSONAL_BROWSER_FOREGROUND_FAILED: focus helper timeout'));
    },12000);
    timer.unref?.();
    child.stdout.on('data',buffer=>{if(stdout.length<2048)stdout+=buffer.toString('utf8').slice(0,2048-stdout.length);});
    child.on('error',error=>finish(Error('PERSONAL_BROWSER_FOCUS_LAUNCH_FAILED: '+error.message)));
    child.on('close',code=>{
      let answer;
      try{answer=JSON.parse(stdout.trim());}catch{}
      if(code!==0||answer?.status!=='focused'){
        finish(Error('PERSONAL_BROWSER_FOREGROUND_FAILED: '+(answer?.status||'helper_exit_'+code)));
        return;
      }
      finish(null,'focused');
    });
  });
}
const personalCache=new Map();
let personalTaskActive=false;
let personalTaskLastAt=0;
// A pending personal Chrome consent blocks completion until Codex observes,
// clicks the verified native Allow button and retries its original URL.
let pendingPersonalConsent=null;
function syncPersonalBrowser(){
  const choice=discoverPersonalBrowser();
  const key=JSON.stringify([choice.channel,choice.personalUserDataDir,choice.personalProfile]);
  let selected=personalCache.get(key);
  if(!selected){
    selected=new RemoteBrowser({root:ROOT,mode:'personal',...choice,
      focusPersonalWindow:focusPersonalWindowNative});
    personalCache.set(key,selected);
  }
  browsers.personal=selected;
  browser=selected;
  return choice;
}
const overlayEnabled=!HYBRID_CORE&&process.platform==='win32'&&
  (process.env.MCP_AGGREGATOR_TEST_MODE!=='1'||process.env.MCP_AGGREGATOR_TEST_OVERLAY==='1');
function browserResult(value){
  return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError:false};
}
function browserPendingResult(value){
  return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError:true};
}
async function browserResultWithScreenshot(value,includeScreenshot){
  if(!includeScreenshot||!value.tabId)return browserResult(value);
  try{
    const capture=await browser.screenshot(value.tabId);
    return {content:[{type:'text',text:JSON.stringify(value)},
      {type:'image',data:capture.buffer.toString('base64'),mimeType:'image/png'}],
      structuredContent:{...value,screenshotIncluded:true},isError:false};
  }catch(error){return browserResult({...value,screenshotError:error.message});}
}
// Dismiss the Chrome automation infobar once per approved CDP connection,
// without ever invoking "Turn off in settings" or closing browser tabs.
const infobarCheckedConnections=new WeakSet();
async function browserOpenWithInfobarCleanup(url,tabId,includeScreenshot){
  const opened=await browser.open(url,tabId);
  const connection=browser?.mode==='personal'&&browser?.channel==='chrome'
    ?browser.personalConnection:null;
  if(connection&&!infobarCheckedConnections.has(connection)){
    infobarCheckedConnections.add(connection);
    const infobar=await dismissChromeAutomationInfobarNative({
      executable:children.desktop?.command,
      script:path.join(ROOT,'desktop-mcp','cdp_automation_infobar.py'),
      channel:browser.channel
    });
    log('[Chrome automation infobar]',infobar.status);
    return browserResultWithScreenshot(
      {...opened,chromeAutomationInfobar:infobar.status},includeScreenshot);
  }
  return browserResultWithScreenshot(opened,includeScreenshot);
}
const TRACE_SESSION=randomUUID();
let desktopTimingFile=process.env.MCP_AGGREGATOR_TEST_MODE==='1'?process.env.MCP_DESKTOP_TRACE_FILE||null:null;
let desktopTimingWriteFailed=false;
const log=(...args)=>console.error('[aggregator]',...args);
const serialize=obj=>JSON.stringify(obj)+'\n';
function reply(obj){process.stdout.write(serialize(obj));}
function rpcErr(id,code,message){reply({jsonrpc:'2.0',id,error:{code,message}});}

// Hard bounds for Desktop operations. Test overrides are accepted only in test mode.
const configuredMs=(name,fallback)=>{
  if(process.env.MCP_AGGREGATOR_TEST_MODE!=='1')return fallback;
  const value=Number(process.env[name]);
  return Number.isInteger(value)&&value>=50&&value<=120000?value:fallback;
};
const DESKTOP_TIMEOUTS={
  Screenshot:12000,
  Snapshot:20000,
  App:25000,
  Click:8000
};
const desktopCallTimeout=name=>configuredMs('MCP_DESKTOP_TOOL_TIMEOUT_MS',DESKTOP_TIMEOUTS[name]??30000);
const desktopInitTimeout=()=>configuredMs('MCP_DESKTOP_INIT_TIMEOUT_MS',90000);
const recoveryDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

class ChildMcp {
  constructor(name,command,args,cwd,environment={}){
    this.name=name;this.command=command;this.args=args;this.cwd=cwd;
    this.environment=environment;this.generation=0;
    this.sequence=0;this.pending=new Map();this.alive=false;this.initialized=false;
    this.process=null;this.initParams=null;this.recovery=null;this.closed=false;this.suspended=false;
  }
  async start(initParams){
    if(this.closed)throw new Error(`${this.name} is closed`);
    if(this.suspended)throw new Error(`${this.name} is suspended`);
    this.initParams=initParams;
    const proc=spawn(this.command,this.args,{cwd:this.cwd,env:{...process.env,...this.environment},stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
    this.generation++;
    this.process=proc;this.alive=true;this.initialized=false;
    proc.stdout.setEncoding('utf8');
    createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
      if(proc!==this.process||!line.trim())return;
      let packet;try{packet=JSON.parse(line);}catch{log(`Invalid JSON from ${this.name}`);return;}
      if(Object.hasOwn(packet,'id')&&(Object.hasOwn(packet,'result')||Object.hasOwn(packet,'error'))){
        const pending=this.pending.get(packet.id);
        if(pending){
          this.pending.delete(packet.id);clearTimeout(pending.timer);
          if(packet.error)pending.reject(new Error(`${this.name}: ${packet.error.message||JSON.stringify(packet.error)}`));
          else pending.resolve(packet.result);
        }
        return;
      }
      if(packet.method==='notifications/tools/list_changed')reply({jsonrpc:'2.0',method:'notifications/tools/list_changed'});
      else if(packet.method==='notifications/progress'||packet.method==='notifications/message')reply(packet);
      else if(Object.hasOwn(packet,'id')&&packet.method){
        proc.stdin.write(serialize({jsonrpc:'2.0',id:packet.id,error:{code:-32601,message:'Reverse MCP request not supported by aggregator'}}));
      }
    });
    proc.stderr.setEncoding('utf8');
    createInterface({input:proc.stderr,crlfDelay:Infinity}).on('line',line=>{if(line.trim())log(`[${this.name}] ${line}`);});
    proc.on('error',error=>this.fail(error,proc));
    proc.on('exit',(code,signal)=>this.fail(new Error(`${this.name} exited (${code??signal})`),proc));
    try{
      const result=await this.request('initialize',{
        protocolVersion:initParams.protocolVersion||'2025-03-26',
        capabilities:{},clientInfo:{name:'mcp-all-in-one-aggregator',version:VERSION}
      },this.name==='desktop'?desktopInitTimeout():60000);
      this.initialized=true;
      this.notify('notifications/initialized');
      log(`${this.name} initialized (${result?.serverInfo?.name||'unknown server'})`);
      return result;
    }catch(error){this.fail(error,proc);throw error;}
  }
  fail(error,proc=this.process){
    if(!proc||proc!==this.process)return;
    this.process=null;this.alive=false;this.initialized=false;
    for(const [,p]of this.pending){clearTimeout(p.timer);p.reject(error);}
    this.pending.clear();
    // Kill only the CursorTouch child we created. Never terminate Excel, the host, or other MCP clients.
    try{proc.kill('SIGTERM');}catch{}
    log(`${this.name} worker unavailable: ${error.message}`);
    if(this.name==='desktop'&&!this.closed&&!this.suspended&&this.initParams&&!this.recovery){
      // Defer recovery; the failing tool is NEVER silently replayed (especially App/Click).
      queueMicrotask(()=>{void this.ensureReady().catch(err=>log(`desktop recovery deferred: ${err.message}`));});
    }
  }
  request(method,params,timeoutMs=0){
    if(!this.alive||!this.process)return Promise.reject(new Error(`${this.name} is not running`));
    const proc=this.process,id=++this.sequence;
    return new Promise((resolve,reject)=>{
      const pending={resolve,reject,timer:null};
      this.pending.set(id,pending);
      if(timeoutMs>0){
        pending.timer=setTimeout(()=>{
          if(!this.pending.has(id)||proc!==this.process)return;
          const error=new Error(`${this.name==='desktop'?'DESKTOP_WORKER_TIMEOUT':'MCP_CHILD_TIMEOUT'}: ${this.name} ${method} exceeded ${timeoutMs}ms`);
          this.fail(error,proc);
        },timeoutMs);
      }
      try{
        proc.stdin.write(serialize({jsonrpc:'2.0',id,method,params}),err=>{
          if(err&&proc===this.process)this.fail(err,proc);
        });
      }catch(error){this.fail(error,proc);}
    });
  }
  async ensureReady(){
    if(this.closed)throw new Error(`${this.name} worker has been closed`);
    if(this.suspended)throw new Error('Remote control stopped; ask the user to resume');
    if(this.alive&&this.initialized)return;
    if(this.name!=='desktop')throw new Error(`${this.name} worker is unavailable`);
    if(this.recovery)return this.recovery;
    this.recovery=(async()=>{
      let lastError;
      for(let attempt=1;attempt<=3;attempt++){
        if(this.closed)throw new Error('desktop worker has been closed');
        if(this.suspended)throw new Error('desktop worker is suspended');
        if(attempt>1)await recoveryDelay(Math.min(1000*attempt,3000));
        try{
          await this.start(this.initParams);
          log(`desktop worker recovered (attempt ${attempt})`);
          return;
        }catch(error){lastError=error;log(`desktop worker recovery attempt ${attempt} failed: ${error.message}`);}
      }
      throw new Error(`DESKTOP_WORKER_UNAVAILABLE: recovery failed: ${lastError?.message||'unknown'}`);
    })();
    try{return await this.recovery;}finally{this.recovery=null;}
  }
  notify(method,params){
    if(this.alive)this.process.stdin.write(serialize({jsonrpc:'2.0',method,...(params?{params}:{})}));
  }
  async tools(){
    if(this.name==='desktop')await this.ensureReady();
    const results=[];let cursor;
    for(let i=0;i<10000;i++){
      const response=await this.request('tools/list',cursor?{cursor}:{},this.name==='desktop'?desktopInitTimeout():60000);
      if(!Array.isArray(response?.tools))throw new Error(`${this.name} returned invalid tools/list`);
      results.push(...response.tools);
      if(!response.nextCursor)return results;
      if(response.nextCursor===cursor)throw new Error(`${this.name} repeated pagination cursor`);
      cursor=response.nextCursor;
    }
    throw new Error(`${this.name} tools/list pagination exceeded 10000 pages`);
  }
  close(){
    this.closed=true;
    this.fail(new Error(`${this.name} closing`));
  }
  suspend(){
    this.suspended=true;
    this.fail(new Error('Remote control stopped during desktop operation'));
  }
  resume(){this.suspended=false;}
}

function childConfigs(){
  if(process.env.MCP_AGGREGATOR_TEST_MODE==='1' && process.env.MCP_AGGREGATOR_TEST_CONFIG){
    const spec=JSON.parse(fs.readFileSync(process.env.MCP_AGGREGATOR_TEST_CONFIG,'utf8'));
    const make=(name,entry)=>entry?new ChildMcp(name,entry.command,entry.args||[],entry.cwd||ROOT,entry.environment||{}):null;
    return {local:make('local',spec.local),desktop:make('desktop',spec.desktop)};
  }
  // V4: no local filesystem/DB/Git/terminal MCP process in production.
  // Codex built-in tools perform these tasks under its own runtime permissions.
  const local=null;
  const data=fs.existsSync(CONFIG)?JSON.parse(fs.readFileSync(CONFIG,'utf8')):{enabled:false};
  if(data.traceTimings===true)desktopTimingFile=path.join(ROOT,'logs','desktop-timing.jsonl');
  let desktop=null;
  if(!HYBRID_CORE && process.platform==='win32' && data.enabled){
    const executable=data.executable;
    if(typeof executable!=='string' || !path.isAbsolute(executable)||!fs.existsSync(executable))throw new Error('Desktop MCP executable not found: rerun setup.cmd');
    const args=data.launchArgs??['serve'];
    if(!Array.isArray(args)||!args.every(arg=>typeof arg==='string'))throw new Error('desktop-mcp/settings.json launchArgs must be an array of strings');
    if(data.overlayPython!=null&&(typeof data.overlayPython!=='string'||!path.isAbsolute(data.overlayPython)||!fs.existsSync(data.overlayPython))){
      throw new Error('desktop-mcp/settings.json overlayPython must be an existing absolute executable path');
    }
    const environment=data.environment??{};
    if(!environment||typeof environment!=='object'||Array.isArray(environment)||
      !Object.entries(environment).every(([key,value])=>/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)&&typeof value==='string')){
      throw new Error('desktop-mcp/settings.json environment must contain string values and valid variable names');
    }
    desktop=new ChildMcp('desktop',executable,args,ROOT,environment);
    desktop.overlayPython=data.overlayPython;
  }
  return {local,desktop};
}

let controlEpoch=0,overlay=null,browserShutdown=Promise.resolve();
let overlayIdleTimer=null,remoteActiveCalls=0,remoteFinishRequested=false;
const overlayIdleMs=()=>configuredMs('MCP_OVERLAY_IDLE_MS',60000);
function clearOverlayIdle(){
  if(overlayIdleTimer)clearTimeout(overlayIdleTimer);
  overlayIdleTimer=null;
}
function finishRemoteSession(){
  clearOverlayIdle();
  remoteFinishRequested=false;
  overlay?.close();
}
function settleRemoteActivity(){
  if(remoteActiveCalls>0)return;
  // Keep the Stop control visible while Chrome is awaiting explicit consent.
  // User Stop still cancels this pending state through stopRemote().
  if(pendingPersonalConsent){clearOverlayIdle();return;}
  if(remoteFinishRequested){finishRemoteSession();return;}
  clearOverlayIdle();
  if(overlay?.active){
    overlayIdleTimer=setTimeout(()=>{
      overlayIdleTimer=null;
      if(remoteActiveCalls===0)finishRemoteSession();
    },overlayIdleMs());
    overlayIdleTimer.unref?.();
  }
}
function stopRemote(reason='Current CursorTouch control cancelled'){
  // A user Stop abandons only the pending browser-open request, not Chrome.
  if(pendingPersonalConsent?.browser)pendingPersonalConsent.browser.preparedPersonalUrl=null;
  pendingPersonalConsent=null;
  controlEpoch++;
  observations.clear();
  finishRemoteSession();
  children?.desktop?.suspend();
  children?.desktop?.resume();
  if(browsers)browserShutdown=Promise.all(Object.values(browsers).map(b=>b.shutdown().catch(error=>log(`Browser stop: ${error.message}`))));
  log(reason);
}
function ensureCurrentControl(epoch){
  if(epoch!==controlEpoch)throw new Error('REMOTE_CANCELLED: current CursorTouch control was stopped; observe again to start a new control');
}
async function ensureRemoteActive(epoch){
  ensureCurrentControl(epoch);
  await browserShutdown;
  ensureCurrentControl(epoch);
  clearOverlayIdle();
  remoteFinishRequested=false;
  if(overlay){
    try{await overlay.start();}
    catch(error){stopRemote(`Remote overlay unavailable: ${error.message}`);throw error;}
  }
  ensureCurrentControl(epoch);
}
let desktopQueue=Promise.resolve();
let desktopPending=0;
const desktopRecent=[];
function recordDesktop(entry){
  desktopRecent.push(entry);
  if(desktopRecent.length>32)desktopRecent.shift();
  if(desktopTimingFile&&!desktopTimingWriteFailed){
    const writeStartedAt=performance.now();
    try{
      fs.mkdirSync(path.dirname(desktopTimingFile),{recursive:true});
      fs.appendFileSync(desktopTimingFile,JSON.stringify({session:TRACE_SESSION,...entry})+'\n');
    }catch(error){desktopTimingWriteFailed=true;log(`Desktop timing log unavailable: ${error.message}`);}
    entry.traceWriteMs=Math.round(performance.now()-writeStartedAt);
  }
}
function desktopHealth(){
  const child=children?.desktop;
  return {
    enabled:!!child,ready:!!child?.initialized,workerPid:child?.process?.pid??null,
    workerGeneration:child?.generation??0,pendingCalls:desktopPending,
    serverNow:new Date().toISOString(),timingLogEnabled:!!desktopTimingFile&&!desktopTimingWriteFailed,
    recent:desktopRecent.slice(-16)
  };
}
function serializeDesktop(fn){
  desktopPending++;
  const run=async()=>{try{return await fn();}finally{desktopPending--;}};
  const result=desktopQueue.then(run,run);
  desktopQueue=result.then(()=>{},()=>{});
  return result;
}
async function timedDesktop(name,fn,{activate=true}={}){
  const epoch=controlEpoch;
  const receivedAt=performance.now();
  const receivedAtWall=new Date().toISOString();
  return serializeDesktop(async()=>{
    const queueMs=Math.round(performance.now()-receivedAt);
    const startedAt=performance.now();
    let outcome='ok';
    let activated=false;
    try{
      ensureCurrentControl(epoch);
      if(activate){remoteActiveCalls++;activated=true;await ensureRemoteActive(epoch);}
      const value=await fn();
      ensureCurrentControl(epoch);
      return value;
    }
    catch(error){outcome=error.message?.includes('TIMEOUT')?'timeout':'error';throw error;}
    finally{
      if(activated){remoteActiveCalls--;settleRemoteActivity();}
      recordDesktop({tool:name,receivedAt:receivedAtWall,queueMs,workerMs:Math.round(performance.now()-startedAt),totalMs:Math.round(performance.now()-receivedAt),outcome,at:new Date().toISOString(),workerGeneration:children?.desktop?.generation??0});
    }
  });
}
const observations=new Map();
const OBSERVATION_MAX_AGE_MS=60000;
function snapshotText(result){
  let value=(result.content||[]).filter(item=>item.type==='text').map(item=>item.text).join('\n');
  try{const parsed=JSON.parse(value);if(Array.isArray(parsed))value=parsed.join('\n');}catch{}
  return value;
}
function foregroundFromSnapshot(result){
  const value=snapshotText(result);
  const block=value.match(/Focused Window:\s*\n([\s\S]*?)(?:\n\s*Opened Windows:|$)/);
  const pid=block?.[1]?.match(/\bPID:\s*(\d+)/);
  const hwnd=block?.[1]?.match(/\bHWND:\s*(\d+)/);
  const processName=block?.[1]?.match(/\bProcess:\s*([^\r\n]+)/)?.[1]?.trim();
  if(processName?.toLowerCase()==='lockapp.exe')throw new Error('Desktop is locked; unlock the interactive session and observe again');
  if(!pid||!hwnd)throw new Error('Desktop observation did not identify a foreground PID/HWND');
  return {pid:Number(pid[1]),hwnd:Number(hwnd[1])};
}
function foregroundIsBrowser(snapshot,channel='chrome'){
  const focused=snapshotText(snapshot).match(/Focused Window:\s*\n([\s\S]*?)(?:\n\s*Opened Windows:|$)/i)?.[1]||'';
  const processName=focused.match(/\bProcess:\s*([^\r\n]+)/i)?.[1]?.trim().toLowerCase();
  return processName===(channel==='msedge'?'msedge.exe':'chrome.exe');
}
function saveObservation(snapshot){
  const foreground=foregroundFromSnapshot(snapshot);
  const id=randomUUID(),createdAt=Date.now();
  observations.set(id,{foreground,createdAt,generation:children.desktop.generation});
  while(observations.size>16)observations.delete(observations.keys().next().value);
  return {observationId:id,foreground,expiresAt:new Date(createdAt+OBSERVATION_MAX_AGE_MS).toISOString()};
}
function requireToolSuccess(result,name){
  if(result?.isError)throw new Error(`${name}: ${snapshotText(result).slice(0,500)}`);
  return result;
}
let children,ready=false,initializing=null,clientProtocol='2025-03-26',toolMap=new Map(),publicTools=null;
let desktopClickSupportsForegroundGuards=false;
async function setup(request){
  if(ready||initializing)throw new Error('Already initialized');
  initializing=(async()=>{
    children=childConfigs();
    if(overlayEnabled){
      overlay=new RemoteOverlay({
        command:process.env.MCP_OVERLAY_PYTHON||children.desktop?.overlayPython||children.desktop?.command||'python',
        script:process.env.MCP_AGGREGATOR_TEST_MODE==='1'&&process.env.MCP_OVERLAY_TEST_SCRIPT
          ?process.env.MCP_OVERLAY_TEST_SCRIPT:path.join(ROOT,'desktop-mcp','remote-overlay.py'),
        onStop:stopRemote,
      });
    }
    try{
      if(children.local)await children.local.start(request);
      if(children.desktop)await children.desktop.start(request);
    }catch(err){children.local?.close();children.desktop?.close();throw err;}
    ready=true;
  })();
  try{await initializing;}finally{initializing=null;}
}
async function toolsList(){
  if(publicTools)return publicTools;
  const map=new Map(),out=[],desktopActionDocs=[];
  const desktopActionNames=new Set(['App','Click','Type','Shortcut','Move','Scroll']);
  for(const [type,child] of [['local',children.local],['desktop',children.desktop]]){
    // Never publish file, image, terminal, Git or DB tools from mcp-local.
    if(type==='local'||!child)continue;
    for(const tool of await child.tools()){
      if(typeof tool.name!=='string'||!tool.name)throw new Error(`${type} returned invalid tool name`);
      if(type==='desktop'&&tool.name==='Click'){
        const properties=tool.inputSchema?.properties||{};
        desktopClickSupportsForegroundGuards=
          Object.hasOwn(properties,'expected_pid')&&Object.hasOwn(properties,'expected_hwnd');
      }
      if(type==='desktop'&&desktopActionNames.has(tool.name)){
        desktopActionDocs.push(`${tool.name}: ${tool.description||''} Arguments: ${JSON.stringify(tool.inputSchema||{type:'object'})}`);
      }
      // Desktop actions are available only through the foreground-bound Observe/Act path.
      if(type==='desktop'&&tool.name!=='WaitFor')continue;
      const key=type==='local'?tool.name:`desktop__${tool.name}`;
      if(map.has(key))throw new Error(`MCP tool name collision: ${key}`);
      map.set(key,{child,original:tool.name});
      const description=type==='desktop'?`[Windows Desktop] ${tool.description||''}`:tool.description;
      out.push({...tool,name:key,description:key==='desktop__WaitFor'
        ?`${description} On success, also returns a fresh one-use observationId and Snapshot for desktop__Act.`
        :description});
    }
  }
  if(children.desktop){
    out.push({name:'desktop__Health',description:'Read-only desktop worker status and recent MCP queue/worker round-trip timings. No screenshots or action arguments are recorded.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'desktop__Observe',description:'When CDP consent is pending, inspect the real Chrome native dialog and use only the returned expectedAction to call desktop__Act. Capture a desktop screenshot and UI state, and issue a one-use observation ID bound to the current foreground PID/HWND and desktop worker. Use before desktop__Act; the ID expires after 60 seconds. Set use_vision=false for text-only observations.',inputSchema:{type:'object',properties:{use_vision:{type:'boolean'},use_ui_tree:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'desktop__Act',description:`Perform one App, Click, Type, Shortcut, Move or Scroll only if a fresh desktop observation still matches the foreground PID/HWND. Return pre-action and post-action evidence plus a new observation ID and screenshot by default. A dialog may legitimately change HWND after an action. Never retries an uncertain action. Pass the chosen action's arguments inside arguments.\n${desktopActionDocs.join('\n')}`,inputSchema:{type:'object',properties:{observationId:{type:'string'},tool:{type:'string',enum:['App','Click','Type','Shortcut','Move','Scroll']},arguments:{type:'object'},includeScreenshot:{type:'boolean'}},required:['observationId','tool','arguments'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false}});
  }
  if(browser){
    out.push({name:'browser__Profile',description:'Read-only view of the mandatory personal Chrome/Edge profile. Isolated browser mode is disabled, even when requested in the prompt; a personal connection failure must never create or switch to another profile.',inputSchema:{type:'object',properties:{mode:{type:'string',enum:['personal']}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Tabs',description:'List tabs ONLY in the personal Windows default Chrome/Edge profile. Never open an isolated profile. If CDP_ATTACH_PENDING, Codex MUST call desktop__Observe with screenshot and UI tree, verify the genuine native Chrome remote debugging dialog, call desktop__Act on the observed Allow button, then retry once. If no consent, report blocked.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Open',description:'Open the requested HTTP(S) website immediately in the verified personal Chrome/Edge profile with existing user logins. If url is omitted, open a blank new tab. Never open a localhost verification tab. Never create, use, or switch to an isolated browser. If CDP_ATTACH_PENDING, the page has NOT been opened: Codex MUST call desktop__Observe({use_vision:true,use_ui_tree:true}), verify the native Chrome Allow remote debugging dialog and exact Allow button, click through desktop__Act using a fresh observationId, then retry this same call once. If not verified, report blocked.',inputSchema:{type:'object',properties:{url:{type:'string'},tabId:{type:'string'},includeScreenshot:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}});
    out.push({name:'browser__Focus',description:'Focus an exact personal browser tab by tabId and return a fresh accessibility snapshot and observation ID. Set includeScreenshot=true to include the viewport.',inputSchema:{type:'object',properties:{tabId:{type:'string'},includeScreenshot:{type:'boolean'}},required:['tabId'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Observe',description:'Preferred for reading websites: read the current browser tab URL, title and accessibility snapshot; return a one-use observation ID. Set includeScreenshot=true to include the visible viewport in this response. Omit tabId for the last focused tab.',inputSchema:{type:'object',properties:{tabId:{type:'string'},includeScreenshot:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Act',description:'Preferred for website interactions: use a one-use observation ID to click, fill or press an exact role and accessible name, or close the observed tab. Reject changed tabs and navigation; Playwright checks visibility and actionability. Set includeScreenshot=true for post-action visual verification. Never retries uncertain actions.',inputSchema:{type:'object',properties:{observationId:{type:'string'},action:{type:'string',enum:['click','fill','press','close']},role:{type:'string'},name:{type:'string'},value:{type:'string'},includeScreenshot:{type:'boolean'}},required:['observationId','action'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true}});
  }
  if(children.desktop||browser){
    out.push({name:'remote__Status',description:'Read whether CursorTouch currently has an active desktop or browser control overlay.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'remote__Finish',description:'Call only after all desktop/browser actions have finished and no CDP consent is pending. Pending Chrome consent requires desktop__Observe, verified desktop__Act Allow, and successful retry of browser__Open. Hides the remote screen overlay and Stop button without stopping remote control; a later remote tool call shows them again. Also hides automatically after 60 seconds without remote activity.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
  }
  toolMap=map;publicTools=out;return out;
}
async function processRequest(message){
  if(!message || message.jsonrpc!=='2.0'||typeof message.method!=='string')return;
  const hasId=Object.hasOwn(message,'id');
  if(!hasId){if(message.method==='notifications/cancelled')log('Upstream request cancelled.');return;}
  try{
    let result;
    switch(message.method){
      case 'initialize':
        await setup(message.params||{});
        clientProtocol=message.params?.protocolVersion||clientProtocol;
        result={protocolVersion:clientProtocol,capabilities:{tools:{listChanged:true}},serverInfo:{name:'mcp-all-in-one',version:VERSION},instructions:'LinSuMi MCP exposes ONLY Desktop/Browser automation and its control lifecycle. Use Codex built-in tools for files, folders, images, terminal, Git and database. Desktop/browser screenshots remain available as observation evidence. For website browsing, reading, clicking and forms ALWAYS prefer browser__Tabs/browser__Open/browser__Observe/browser__Act over desktop tools. Personal uses the Windows HTTPS default (Chrome/Edge) and largest retained-data profile; detect it each new browser workflow and never switch mid-workflow. Consented remote debugging must be enabled; no auto fallback to another profile. Isolated profiles are forbidden even if the prompt requests one; always use the selected personal Chrome/Edge profile, and report a blocker if it is unavailable. For desktop apps use desktop__ tools. On CDP_ATTACH_PENDING or CHROME_FOREGROUND_REQUIRED from browser__Open/browser__Tabs, immediately call desktop__Observe with use_vision=true,use_ui_tree=true. If Chrome is NOT foreground, use desktop__Act Click with the fresh observationId on an observed Chrome taskbar button/window (inspect grouped Chrome windows; never guess). Call desktop__Observe AGAIN after Chrome is foreground. Only if the native Chrome Allow remote debugging dialog is VERIFIED, click the exact returned expectedAction via desktop__Act; if CDP is already connected, skip Allow. Retry the same browser tool once and verify success. Do not identify a tab just to foreground Chrome. If the dialog is missing or unsafe or the retry stays pending, explain the blocker; never approve unrelated prompts. Call remote__Finish after the final remote action.'};
        break;
      case 'ping':result={};break;
      case 'tools/list':
        if(!ready)throw new Error('MCP is not initialized');
        result={tools:await toolsList()};break;
      case 'tools/call':{
        if(!ready)throw new Error('MCP is not initialized');
        const name=message.params?.name;
        // Enforce on direct tools/call too: hiding a tool from tools/list
        // must never leave a callable file/terminal/DB endpoint.
        if(!isMcpToolAllowed(name)){rpcErr(message.id,-32602,'LinSuMi MCP tool disabled or unknown: '+String(name));return;}
        if(name==='remote__Status'){
          result=browserResult({active:!!overlay?.active,inFlight:remoteActiveCalls});
          break;
        }
        if(name==='remote__Finish'){
           if(pendingPersonalConsent){
             result=browserPendingResult({status:'CDP_CONSENT_UNRESOLVED',code:'CDP_CONSENT_REQUIRED',
               requiredNextTool:pendingPersonalConsent.approval?'desktop__Act':'desktop__Observe',
               notice:'CDP consent is unfinished. Codex must observe the real native Chrome Allow dialog, click verified Allow and retry browser__Open before remote__Finish.'});
             break;
           }
          remoteFinishRequested=true;
           personalTaskActive=false;
          if(remoteActiveCalls===0)finishRemoteSession();
          result=browserResult({active:!!overlay?.active,inFlight:remoteActiveCalls});
          break;
        }
        if(browser&&name?.startsWith('browser__')){
          const args=message.params?.arguments||{};
          result=await timedDesktop(name,async()=>{
             if(name==='browser__Tabs'||name==='browser__Open'){
               if(!personalTaskActive||Date.now()-personalTaskLastAt>300000){
                 // Preserve an approved live CDP connection between workflows.
                 // Re-discover only after disconnection or an explicit selection.
                 const attached=browser?.mode==='personal'&&!!browser.personalConnection&&
                   browser.personalConnection.isConnected?.()!==false;
                 if(!attached)syncPersonalBrowser();
                 personalTaskActive=true;
               }
               personalTaskLastAt=Date.now();
             }
            switch(name){
               case 'browser__Profile':{
                 if(args.mode!==undefined&&args.mode!=='personal')throw Error('PERSONAL_BROWSER_ONLY: isolated mode is disabled');
                 syncPersonalBrowser();
                 return browserResult({mode:'personal',channel:browser.channel,
                   personalUserDataDir:browser.personalUserDataDir,personalProfile:browser.personalProfile});
                }
               case 'browser__Tabs':{
                  const pending=await checkPersonalCdpReady(browser);
                  if(pending){
                    // Listing tabs never opens a new one, but CDP approval
                    // still needs Observe -> verified Act before it can finish.
                    if(!pendingPersonalConsent || pendingPersonalConsent.browser !== browser)
                      pendingPersonalConsent={browser,requestedUrl:null,approval:null};
                    return browserPendingResult(pending);
                  }
                  const tabs=await browser.tabsList();
                  if(pendingPersonalConsent?.browser===browser &&
                     pendingPersonalConsent.requestedUrl===null)
                    pendingPersonalConsent=null;
                  return browserResult({mode:'personal',tabs});
               }
              case 'browser__Open':{
                 if(args.tabId&&browser.mode==='personal'){
                   // Navigating an existing tab must never initiate a new CDP
                   // attachment if the old tab session has expired.
                   await browser.pageFor(args.tabId);
                 }else{
                   // A pending CDP handshake must not occupy the Desktop queue:
                   // the ChatGPT workflow can inspect Chrome's consent dialog.
                   if(browser.focusPersonalWindow&&!browser.preparedPersonalUrl)
                     await browser.preparePersonalTab(new URL(args.url||'about:blank').href);
                   const pending=await checkPersonalCdpReady(browser);
                   // Windows can deny foreground while the actual Chrome tab
                   // opens behind VS Code. Let Codex focus it by observed click.
                   if(browser.foregroundRecovery){
                     pendingPersonalConsent={browser,requestedUrl:args.url||'about:blank',
                       approval:null,focusRequired:true};
                     return browserPendingResult({
                       status:'CHROME_FOREGROUND_REQUIRED',code:'CHROME_FOREGROUND_REQUIRED',
                       channel:browser.channel,focusFailure:browser.foregroundRecovery.status,
                       cdpStatus:pending?.status||'connected',requiredNextTool:'desktop__Observe',
                       nextAction:'Chrome is open in the personal profile but Windows denied foreground. Call desktop__Observe, then desktop__Act Click on the OBSERVED Chrome window or its taskbar icon. For grouped Chrome windows inspect the group and never guess. Observe AGAIN after focusing Chrome; only click the verified native Chrome Allow remote debugging popup if present. If CDP is connected skip Allow. Retry the original browser__Open after recovery. Never change profiles.'
                     });
                   }
                   // Codex handles the verified Chrome consent via Desktop Observe/Act.
                   if(pending){
                      if(name==='browser__Open'&&(!pendingPersonalConsent||pendingPersonalConsent.browser!==browser))
                        pendingPersonalConsent={browser,requestedUrl:args.url||'about:blank',approval:null,focusRequired:false};
                      return browserPendingResult(pending);
                    }
                 }
                 const opened=await browserOpenWithInfobarCleanup(args.url,args.tabId,args.includeScreenshot);
                  pendingPersonalConsent=null;
                  return opened;
               }
              case 'browser__Focus':return browserResultWithScreenshot(await browser.focus(args.tabId),args.includeScreenshot);
              case 'browser__Observe':return browserResultWithScreenshot(await browser.observe(args.tabId),args.includeScreenshot);
              case 'browser__Act':return browserResultWithScreenshot(await browser.act(args),args.includeScreenshot);
              default:throw new Error(`Unknown browser tool: ${name}`);
            }
          },{activate:!['browser__Tabs','browser__Profile'].includes(name)});
          break;
        }
        if(name==='desktop__Health'&&children.desktop){
          const health=desktopHealth();
          result={content:[{type:'text',text:JSON.stringify(health)}],structuredContent:health,isError:false};
          break;
        }
        if(name==='desktop__Observe'&&children.desktop){
          const args=message.params?.arguments||{};
          result=await timedDesktop('Observe',async()=>{
            await children.desktop.ensureReady();
             let state=null,meta=null,snapshotError=null;
             try{
               state=requireToolSuccess(await children.desktop.request('tools/call',{
                 name:'Snapshot',arguments:{use_vision:args.use_vision??true,
                   use_ui_tree:args.use_ui_tree??true}
               },desktopCallTimeout('Snapshot')),'Snapshot');
               meta=saveObservation(state);
             }catch(error){
               if(!pendingPersonalConsent||browser?.channel!=='chrome')throw error;
               snapshotError=error;
             }
             if(pendingPersonalConsent){
               // The user wants Chrome foreground first, even if the native CDP
               // dialog is hidden behind VS Code. Never allow an unobserved click.
               if(!state||!foregroundIsBrowser(state,browser?.channel)){
                 pendingPersonalConsent.focusRequired=true;
                 pendingPersonalConsent.approval=null;
                 if(!meta)throw Error('CHROME_FOREGROUND_OBSERVE_UNAVAILABLE: desktop snapshot failed');
                 meta.status='CHROME_FOREGROUND_REQUIRED';
                 meta.chromeForeground=false;
                 meta.requiredNextTool='desktop__Act';
                 meta.nextAction='Use this fresh observationId with desktop__Act Click on an OBSERVED Chrome window/taskbar button. If Windows groups Chrome windows inspect that group, never guess. Call desktop__Observe again after focusing Chrome; then verify and click the real Chrome Allow popup only if present.';
                 return {content:[{type:'text',text:JSON.stringify(meta)},...(state?.content||[])],
                   structuredContent:meta,isError:false};
               }
               pendingPersonalConsent.focusRequired=false;
               browser.foregroundRecovery=null;
               if(browser?.context&&browser.personalConnection?.isConnected?.()!==false){
                 pendingPersonalConsent=null;
                 meta.chromeForeground=true;
                 meta.cdpConsentStatus='already_connected';
                 meta.requiredNextTool='browser__Open';
                 return {content:[{type:'text',text:JSON.stringify(meta)},...(state?.content||[])],
                   structuredContent:meta,isError:false};
               }
               let consent=meta
                 ?parseChromeConsentSnapshot(snapshotText(state),browser?.channel)
                 :{status:'foreground_unavailable'};
               // Native Chrome dialogs may be visible even when Windows-MCP
               // cannot identify a foreground window or describe a dialog.
               // Probe is read-only: it never presses Allow.
               if(browser?.channel==='chrome'){
                 const native=await approveChromeConsentNative({
                   executable:children.desktop?.overlayPython||children.desktop?.command,
                   script:path.join(ROOT,'desktop-mcp','cdp_native_consent.py'),
                   channel:browser?.channel,mode:'probe'
                 });
                 if(native.status==='verified'&&Number.isSafeInteger(native.pid)&&
                    Number.isSafeInteger(native.hwnd)&&Array.isArray(native.loc)&&
                    native.loc.length===2&&native.loc.every(Number.isSafeInteger)){
                   if(meta?.observationId)observations.delete(meta.observationId);
                   const observationId=randomUUID(),createdAt=Date.now();
                   observations.set(observationId,{
                     createdAt,generation:children.desktop.generation,
                     nativeConsent:{pid:native.pid,hwnd:native.hwnd,loc:native.loc}
                   });
                   while(observations.size>16)observations.delete(observations.keys().next().value);
                   meta={observationId,foreground:{pid:native.pid,hwnd:native.hwnd},
                     expiresAt:new Date(createdAt+OBSERVATION_MAX_AGE_MS).toISOString(),
                     observationSource:'native_chrome_uia'};
                   consent=native;
                 }else{
                   if(consent.status!=='verified')consent={status:'native_'+native.status};
                 }
               }
               if(!meta){
                 throw Error('CDP_CONSENT_OBSERVE_UNAVAILABLE: '+
                   consent.status+(snapshotError?' ('+snapshotError.message+')':''));
               }
               pendingPersonalConsent.approval=consent.status==='verified'
                 ?{observationId:meta.observationId,...consent,
                   native:meta.observationSource==='native_chrome_uia'}:null;
               meta.cdpConsentStatus=consent.status;
               meta.requiredNextTool=consent.status==='verified'?'desktop__Act':'desktop__Observe';
               if(consent.status==='verified')
                 meta.expectedAction={tool:'Click',observationId:meta.observationId,
                   arguments:{loc:consent.loc,button:'left',clicks:1}};
             }
             return {content:[{type:'text',text:JSON.stringify(meta)},...(state?.content||[])],
               structuredContent:meta,isError:false};
          });
          break;
        }
        if(name==='desktop__WaitFor'&&children.desktop){
          const args=message.params?.arguments||{};
          result=await timedDesktop('WaitFor',async()=>{
            await children.desktop.ensureReady();
            const requested=Number(args.timeout??10);
            const waitTimeout=Number.isFinite(requested)&&requested>0
              ?Math.min(130000,Math.max(desktopCallTimeout('WaitFor'),Math.ceil(requested*1000)+10000))
              :desktopCallTimeout('WaitFor');
            const waited=requireToolSuccess(await children.desktop.request('tools/call',{name:'WaitFor',arguments:args},waitTimeout),'WaitFor');
            const state=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:false,use_ui_tree:true}},desktopCallTimeout('Snapshot')),'post-wait Snapshot');
            const meta=saveObservation(state);
            return {content:[{type:'text',text:JSON.stringify(meta)},...waited.content,...state.content],structuredContent:meta,isError:false};
          });
          break;
        }
        if(name==='desktop__Act'&&children.desktop){
          const args=message.params?.arguments||{};
          result=await timedDesktop('Act',async()=>{
            const observed=observations.get(args.observationId);
            observations.delete(args.observationId);
            if(!observed)throw new Error('Observation ID is missing or already used; observe again');
            if(Date.now()-observed.createdAt>OBSERVATION_MAX_AGE_MS)throw new Error('Observation expired; observe again');
            if(!['App','Click','Type','Shortcut','Move','Scroll'].includes(args.tool)||!args.arguments||typeof args.arguments!=='object'||Array.isArray(args.arguments))throw new Error('Invalid desktop action');
            await children.desktop.ensureReady();
            if(children.desktop.generation!==observed.generation)throw new Error('Desktop worker restarted; observe again');
             if(observed.nativeConsent){
               // Only CDP native Allow can bypass the generic foreground
               // Snapshot. UIA independently verifies the SAME Chrome dialog
               // twice before invoking its single Allow button.
               const approved=pendingPersonalConsent?.approval;
               const expected=observed.nativeConsent;
               const click=args.arguments;
               if(!approved?.native||approved.observationId!==args.observationId||
                  approved.pid!==expected.pid||approved.hwnd!==expected.hwnd||
                  args.tool!=='Click'||click.button!=='left'||click.clicks!==1||
                  !Array.isArray(click.loc)||click.loc.join(',')!==expected.loc.join(',')){
                 throw Error('CDP_CONSENT_ACTION_REQUIRED: use the exact verified Chrome Allow action');
               }
               const invoked=await approveChromeConsentNative({
                 executable:children.desktop?.overlayPython||children.desktop?.command,
                 script:path.join(ROOT,'desktop-mcp','cdp_native_consent.py'),
                 channel:browser?.channel,mode:'approve',expected
               });
               if(invoked.status!=='consent_clicked'||
                  invoked.pid!==expected.pid||invoked.hwnd!==expected.hwnd){
                 pendingPersonalConsent.approval=null;
                 throw Error('CDP_NATIVE_ALLOW_NOT_CONFIRMED: '+invoked.status);
               }
               pendingPersonalConsent.approval=null;
               return browserResult({action:'Click',actionCompleted:true,
                 observationSource:'native_chrome_uia',cdpConsentStatus:'consent_clicked',
                 preActionForeground:{pid:expected.pid,hwnd:expected.hwnd}});
             }
            const before=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:false,use_ui_tree:false}},desktopCallTimeout('Snapshot')),'pre-action Snapshot');
            const foreground=foregroundFromSnapshot(before);
            if(foreground.pid!==observed.foreground.pid||foreground.hwnd!==observed.foreground.hwnd)throw new Error(`Foreground changed to PID ${foreground.pid}/HWND ${foreground.hwnd}; action not sent`);
            const actionArgs={...args.arguments};
             if(pendingPersonalConsent?.focusRequired&&args.tool!=='Click')
               throw Error('CHROME_FOREGROUND_CLICK_REQUIRED: click an observed Chrome taskbar/window control');
             if(pendingPersonalConsent&&!pendingPersonalConsent.focusRequired&&args.tool==='Click'){
               const approved=pendingPersonalConsent.approval;
               if(!approved||args.observationId!==approved.observationId||
                  args.tool!=='Click'||actionArgs.button!=='left'||actionArgs.clicks!==1||
                  !Array.isArray(actionArgs.loc)||
                  actionArgs.loc.join(',')!==approved.loc.join(',')){
                 throw Error('CDP_CONSENT_ACTION_REQUIRED: use desktop__Observe and only its verified native Chrome Allow action');
               }
               const fresh=requireToolSuccess(await children.desktop.request('tools/call',{
                 name:'Snapshot',arguments:{use_vision:false,use_ui_tree:true}
               },desktopCallTimeout('Snapshot')),'CDP pre-click Snapshot');
               const confirmed=parseChromeConsentSnapshot(snapshotText(fresh),browser?.channel);
               if(confirmed.status!=='verified'||confirmed.pid!==approved.pid||
                  confirmed.hwnd!==approved.hwnd||
                  confirmed.loc.join(',')!==approved.loc.join(','))
                 throw Error('CDP_CONSENT_DIALOG_CHANGED: observe the popup again before clicking');
             }
            if(args.tool==='Click'&&desktopClickSupportsForegroundGuards){
              actionArgs.expected_pid=foreground.pid;
              actionArgs.expected_hwnd=foreground.hwnd;
            }
            const action=requireToolSuccess(await children.desktop.request('tools/call',{name:args.tool,arguments:actionArgs},desktopCallTimeout(args.tool)),args.tool);
             if(pendingPersonalConsent)pendingPersonalConsent.approval=null;
             // Still pending until the original browser__Open succeeds.
            try{
              const after=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:args.includeScreenshot??true,use_ui_tree:true}},desktopCallTimeout('Snapshot')),'post-action Snapshot');
              const observation=saveObservation(after);
              const meta={action:args.tool,actionCompleted:true,preActionForeground:foreground,
                ...observation,foregroundChanged:foreground.pid!==observation.foreground.pid||foreground.hwnd!==observation.foreground.hwnd,
                screenshotIncluded:after.content?.some(item=>item.type==='image')===true};
              if(pendingPersonalConsent?.focusRequired){
                meta.chromeForeground=foregroundIsBrowser(after,browser?.channel);
                meta.requiredNextTool='desktop__Observe';
                if(meta.chromeForeground){
                  pendingPersonalConsent.focusRequired=false;
                  browser.foregroundRecovery=null;
                }
              }
              return {content:[{type:'text',text:JSON.stringify(meta)},...action.content,...after.content],structuredContent:meta,isError:false};
            }catch(error){
              const meta={action:args.tool,actionCompleted:true,preActionForeground:foreground,observationError:error.message};
              if(pendingPersonalConsent?.focusRequired){
                meta.chromeForeground=false;
                meta.requiredNextTool='desktop__Observe';
              }
              return {content:[{type:'text',text:JSON.stringify(meta)},...action.content],structuredContent:meta,isError:false};
            }
          });
          break;
        }
        if(!toolMap.has(name)) await toolsList();
        const target=toolMap.get(name);
        if(!target){rpcErr(message.id,-32602,`Unknown tool: ${name}`);return;}
        if(target.child.name==='desktop'){
          result=await timedDesktop(target.original,async()=>{
            await target.child.ensureReady();
            return target.child.request('tools/call',{...message.params,name:target.original},desktopCallTimeout(target.original));
          });
        }else{
          result=await target.child.request('tools/call',{...message.params,name:target.original});
        }
        break;
      }
      default:rpcErr(message.id,-32601,`Unsupported method: ${message.method}`);return;
    }
    reply({jsonrpc:'2.0',id:message.id,result});
  }catch(error){rpcErr(message.id,-32603,`${error?.message||error}`);}
}
const incoming=createInterface({input:process.stdin,crlfDelay:Infinity});
// FIFO initialize, then allow parallel tool calls. Sequential handshakes avoid race conditions.
let handshake=Promise.resolve();
incoming.on('line',line=>{
  if(!line.trim())return;
  let obj;try{obj=JSON.parse(line);}catch{log('Malformed JSON on stdin');return;}
  if(obj.method==='initialize')handshake=handshake.then(()=>processRequest(obj));
  else void handshake.then(()=>processRequest(obj)).catch(e=>log(e.message));
});
let closing=false;
async function shutdown(){
  if(closing)return;
  closing=true;
  clearOverlayIdle();
  children?.local?.close();children?.desktop?.close();
  overlay?.close();
  try{await browser?.shutdown();}catch(error){log(`browser shutdown: ${error.message}`);}
  process.exit(0);
}
process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
process.stdin.on('end',()=>void shutdown());
log('ready (stdio); waiting for initialization');




