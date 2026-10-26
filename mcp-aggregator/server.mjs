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
import { localNodeLaunch } from './local-launch.mjs';
import { RemoteBrowser } from './browser.mjs';
import { checkPersonalCdpReady } from './cdp-consent-flow.mjs';
import { approveChromeConsentIfVisible, approveChromeConsentNative,
  dismissChromeAutomationInfobarNative } from './cdp-consent-approval.mjs';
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
const browserModeDefault=process.env.MCP_BROWSER_MODE==='isolated'?'isolated':'personal';
const browsers=browserEnabled?{
  personal:new RemoteBrowser({root:ROOT,channel:'chrome',mode:'personal'}),
  isolated:new RemoteBrowser({root:ROOT,channel:process.env.MCP_BROWSER_CHANNEL||'chrome',mode:'isolated'}),
}:null;
let browserMode=browserModeDefault;
let browser=browsers?.[browserMode]||null;
const personalCache=new Map();
let personalTaskActive=false;
let personalTaskLastAt=0;
function syncPersonalBrowser(){
  const choice=discoverPersonalBrowser();
  const key=JSON.stringify([choice.channel,choice.personalUserDataDir,choice.personalProfile]);
  let selected=personalCache.get(key);
  if(!selected){
    selected=new RemoteBrowser({root:ROOT,mode:'personal',...choice});
    personalCache.set(key,selected);
  }
  browsers.personal=selected;
  if(browserMode==='personal')browser=selected;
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
  // Launch the local MCP with the same Node runtime and MCP Local working directory.
  // On Windows, spawning `cmd.exe /c` for a quoted run-mcp.cmd path breaks because
  // argument escaping inserts literal backslash-quotes. Direct Node avoids that bug.
  const localLaunch=localNodeLaunch(ROOT);
  const local=HYBRID_GUI?null:new ChildMcp('local',localLaunch.command,localLaunch.args,localLaunch.cwd);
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
    if(!child)continue;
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
    out.push({name:'desktop__Observe',description:'Capture a desktop screenshot and UI state, and issue a one-use observation ID bound to the current foreground PID/HWND and desktop worker. Use before desktop__Act; the ID expires after 60 seconds. Set use_vision=false for text-only observations.',inputSchema:{type:'object',properties:{use_vision:{type:'boolean'},use_ui_tree:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'desktop__Act',description:`Perform one App, Click, Type, Shortcut, Move or Scroll only if a fresh desktop observation still matches the foreground PID/HWND. Return pre-action and post-action evidence plus a new observation ID and screenshot by default. A dialog may legitimately change HWND after an action. Never retries an uncertain action. Pass the chosen action's arguments inside arguments.\n${desktopActionDocs.join('\n')}`,inputSchema:{type:'object',properties:{observationId:{type:'string'},tool:{type:'string',enum:['App','Click','Type','Shortcut','Move','Scroll']},arguments:{type:'object'},includeScreenshot:{type:'boolean'}},required:['observationId','tool','arguments'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false}});
  }
  if(browser){
    out.push({name:'browser__Profile',description:'Get or select the browser backend. Personal follows the Windows HTTPS default browser (Chrome/Edge) and its largest retained-data profile via consented CDP; isolated uses the original separate Playwright profile. Mode changes are explicit, never automatic. Call this when the user asks for isolated/private automation.',inputSchema:{type:'object',properties:{mode:{type:'string',enum:['personal','isolated']}},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Tabs',description:'Use Browser tools for websites (not Desktop screenshot control). List exact tabs in the selected browser; by default attach to the Windows HTTPS default personal browser (Chrome/Edge). If Chrome is closed, open it normally; requires Chrome 144+ Remote Debugging enabled and user consent. If CDP_ATTACH_PENDING is returned, inspect the desktop for Chrome consent as described in that response before retrying. Never silently fall back to isolated.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Open',description:'Preferred tool for opening websites. Automatically selects the Windows HTTPS default (Chrome/Edge) and its largest retained-data personal profile with existing logins via consented CDP; if closed, starts that browser. Call browser__Profile with mode isolated only if the user requests separate browser. Return a tab ID, accessibility snapshot and one-use observation ID. Pass tabId to navigate an existing tab. Set includeScreenshot=true to include the viewport. CDP_ATTACH_PENDING means no target tab was opened: the GUI Agent first checks a genuine native Chrome debugging dialog, and if safe invokes its exact Allow button once; if consent remains pending, inspect via desktop__Observe and use desktop__Act only after verifying Chrome identity, then retry browser__Open.',inputSchema:{type:'object',properties:{url:{type:'string'},tabId:{type:'string'},includeScreenshot:{type:'boolean'}},required:['url'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}});
    out.push({name:'browser__Focus',description:'Focus an exact personal/isolated browser tab by tabId and return a fresh accessibility snapshot and observation ID. Set includeScreenshot=true to include the viewport.',inputSchema:{type:'object',properties:{tabId:{type:'string'},includeScreenshot:{type:'boolean'}},required:['tabId'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Observe',description:'Preferred for reading websites: read the current browser tab URL, title and accessibility snapshot; return a one-use observation ID. Set includeScreenshot=true to include the visible viewport in this response. Omit tabId for the last focused tab.',inputSchema:{type:'object',properties:{tabId:{type:'string'},includeScreenshot:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'browser__Act',description:'Preferred for website interactions: use a one-use observation ID to click, fill or press an exact role and accessible name, or close the observed tab. Reject changed tabs and navigation; Playwright checks visibility and actionability. Set includeScreenshot=true for post-action visual verification. Never retries uncertain actions.',inputSchema:{type:'object',properties:{observationId:{type:'string'},action:{type:'string',enum:['click','fill','press','close']},role:{type:'string'},name:{type:'string'},value:{type:'string'},includeScreenshot:{type:'boolean'}},required:['observationId','action'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true}});
  }
  if(children.desktop||browser){
    out.push({name:'remote__Status',description:'Read whether CursorTouch currently has an active desktop or browser control overlay.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    out.push({name:'remote__Finish',description:'Call after the final CursorTouch desktop or browser action in a workflow. Hides the remote screen overlay and Stop button without stopping remote control; a later remote tool call shows them again. Also hides automatically after 60 seconds without remote activity.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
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
        result={protocolVersion:clientProtocol,capabilities:{tools:{listChanged:true}},serverInfo:{name:'mcp-all-in-one',version:VERSION},instructions:'Combined local source/DB/Git/terminal tools plus Windows Desktop and Browser tools. For website browsing, reading, clicking and forms ALWAYS prefer browser__Tabs/browser__Open/browser__Observe/browser__Act over desktop tools. Personal uses the Windows HTTPS default (Chrome/Edge) and largest retained-data profile; detect it each new browser workflow and never switch mid-workflow. Consented remote debugging must be enabled; no auto fallback to another profile. Use browser__Profile to select isolated mode only on request. For desktop apps use desktop__ tools. When browser__Open or browser__Tabs returns CDP_ATTACH_PENDING, the GUI Agent is waiting for the CDP handshake. Call desktop__Observe to inspect the actual Chrome prompt; if the user authorized this browser action and the legitimate Chrome Allow remote debugging dialog is visibly confirmed, use desktop__Act with the fresh observation, then retry the original browser call. Do not approve unrelated prompts or assume a pending connection proves the popup exists. Call remote__Finish after the final remote action.'};
        break;
      case 'ping':result={};break;
      case 'tools/list':
        if(!ready)throw new Error('MCP is not initialized');
        result={tools:await toolsList()};break;
      case 'tools/call':{
        if(!ready)throw new Error('MCP is not initialized');
        const name=message.params?.name;
        if(name==='remote__Status'){
          result=browserResult({active:!!overlay?.active,inFlight:remoteActiveCalls});
          break;
        }
        if(name==='remote__Finish'){
          remoteFinishRequested=true;
           personalTaskActive=false;
          if(remoteActiveCalls===0)finishRemoteSession();
          result=browserResult({active:!!overlay?.active,inFlight:remoteActiveCalls});
          break;
        }
        if(browser&&name?.startsWith('browser__')){
          const args=message.params?.arguments||{};
          result=await timedDesktop(name,async()=>{
             if(browserMode==='personal'&&(name==='browser__Tabs'||name==='browser__Open')){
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
                 if(args.mode!==undefined){
                   if(!['personal','isolated'].includes(args.mode))throw Error('Invalid browser mode');
                   browserMode=args.mode;personalTaskActive=false;
                 }
                 if(browserMode==='personal')syncPersonalBrowser();
                 else browser=browsers.isolated;
                 return browserResult({mode:browserMode,channel:browser.channel,
                   personalUserDataDir:browserMode==='personal'?browser.personalUserDataDir:undefined,
                   personalProfile:browserMode==='personal'?browser.personalProfile:undefined});
               }
               case 'browser__Tabs':{
                  const pending=await checkPersonalCdpReady(browser);
                  if(pending)return browserPendingResult(pending);
                   return browserResult({mode:browserMode,tabs:await browser.tabsList()});
                }
              case 'browser__Open':{
                 if(args.tabId&&browser.mode==='personal'){
                   // Navigating an existing tab must never initiate a new CDP
                   // attachment if the old tab session has expired.
                   await browser.pageFor(args.tabId);
                 }else{
                   // A pending CDP handshake must not occupy the Desktop queue:
                   // the ChatGPT workflow can inspect Chrome's consent dialog.
                   const pending=await checkPersonalCdpReady(browser);
                   if(pending){
                      // Explicit user-initiated navigation: never click a generic
                      // prompt and never assume CDP pending implies consent.
                      const native=await approveChromeConsentNative({
                        executable:children.desktop?.command,
                        script:path.join(ROOT,'desktop-mcp','cdp_native_consent.py'),
                        channel:browser.channel
                      });
                      const consent=native.status==='consent_clicked'?
                        native:await approveChromeConsentIfVisible({
                          desktop:children.desktop,channel:browser.channel,
                          clickWithGuards:desktopClickSupportsForegroundGuards,
                          timeoutMs:desktopCallTimeout('Snapshot'),
                          snapshotText,foregroundFromSnapshot
                        });
                      if(consent.status==='consent_clicked'){
                        const after=await checkPersonalCdpReady(browser,12000);
                        if(!after)return browserOpenWithInfobarCleanup(args.url,args.tabId,args.includeScreenshot);
                        return browserPendingResult({...after,consent});
                      }
                      return browserPendingResult({...pending,consent,nativeConsentStatus:native.status});
                    }
                 }
                 return browserOpenWithInfobarCleanup(args.url,args.tabId,args.includeScreenshot);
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
            const state=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:args.use_vision??true,use_ui_tree:args.use_ui_tree??true}},desktopCallTimeout('Snapshot')),'Snapshot');
            const meta=saveObservation(state);
            return {content:[{type:'text',text:JSON.stringify(meta)},...state.content],structuredContent:meta,isError:false};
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
            const before=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:false,use_ui_tree:false}},desktopCallTimeout('Snapshot')),'pre-action Snapshot');
            const foreground=foregroundFromSnapshot(before);
            if(foreground.pid!==observed.foreground.pid||foreground.hwnd!==observed.foreground.hwnd)throw new Error(`Foreground changed to PID ${foreground.pid}/HWND ${foreground.hwnd}; action not sent`);
            const actionArgs={...args.arguments};
            if(args.tool==='Click'&&desktopClickSupportsForegroundGuards){
              actionArgs.expected_pid=foreground.pid;
              actionArgs.expected_hwnd=foreground.hwnd;
            }
            const action=requireToolSuccess(await children.desktop.request('tools/call',{name:args.tool,arguments:actionArgs},desktopCallTimeout(args.tool)),args.tool);
            try{
              const after=requireToolSuccess(await children.desktop.request('tools/call',{name:'Snapshot',arguments:{use_vision:args.includeScreenshot??true,use_ui_tree:true}},desktopCallTimeout('Snapshot')),'post-action Snapshot');
              const observation=saveObservation(after);
              const meta={action:args.tool,actionCompleted:true,preActionForeground:foreground,
                ...observation,foregroundChanged:foreground.pid!==observation.foreground.pid||foreground.hwnd!==observation.foreground.hwnd,
                screenshotIncluded:after.content?.some(item=>item.type==='image')===true};
              return {content:[{type:'text',text:JSON.stringify(meta)},...action.content,...after.content],structuredContent:meta,isError:false};
            }catch(error){
              const meta={action:args.tool,actionCompleted:true,preActionForeground:foreground,observationError:error.message};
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


