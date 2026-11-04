#!/usr/bin/env node
// Persistent provider-agnostic MCP Streamable HTTP gateway, bound ONLY to localhost.
// Single shared aggregator process, multiple client sessions and controlled concurrent tool access.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { ROOT, DIR, HOST, PORT, identify, ensureToken } from './common.mjs';
import { readHttps } from '../installer/https.mjs';
import { createOAuth,verifyOAuthAccessToken } from './oauth.mjs';
import {readBoundedBody,RequestBodyTooLarge,MAX_MCP_BODY_BYTES} from './request-body.mjs';
import {GuiBridge,isGuiTool} from './gui-bridge.mjs';
import { isMcpToolAllowed, filterAllowedMcpTools } from '../mcp-aggregator/tool-policy.mjs';
import {actionContext,stripActionContext,withActionSchema} from '../cloud-monitor/public/action-context.mjs';
import {createActivityTracker,classifyClientName} from '../cloud-monitor/client/activity-tracker.mjs';

const log=(s)=>console.error('[gateway]',s);
const monitorTracker=createActivityTracker({root:process.env.MCP_GATEWAY_TEST_MODE==='1'?(process.env.MCP_MONITOR_TEST_ROOT||null):ROOT});
const errorPacket=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
const resultPacket=(id,result)=>({jsonrpc:'2.0',id,result});
const httpErr=(res,code,message,extra={})=>{res.writeHead(code,{'Content-Type':'application/json',...extra});res.end(JSON.stringify({error:message}));};

// MCP_GATEWAY_P0P1_PATCH_V1
// A single timed-out request invalidates the aggregator process: no timed-out GUI call is replayed.
const gatewayTimeout = (name, fallback) => {
  if (process.env.MCP_GATEWAY_TEST_MODE !== '1') return fallback;
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= (name==='MCP_GATEWAY_MAX_SESSIONS'?1:100) && n <= 300000 ? n : fallback;
};
const RPC_TIMEOUT_MS = gatewayTimeout('MCP_GATEWAY_RPC_TIMEOUT_MS', 90000);
class Aggregator {
  proc=null; pending=new Map(); n=0; ready=false; recovering=null; closed=false;
  async start(){
    if(this.closed)throw new Error('Aggregator closed');
    if(this.proc)throw new Error('Aggregator already starting');
    const proc=spawn(process.execPath,[path.join(ROOT,'mcp-aggregator','server.mjs')],{cwd:ROOT,env:process.env,stdio:['pipe','pipe','pipe'],windowsHide:true});
    this.proc=proc;
    proc.stderr.setEncoding('utf8');proc.stderr.on('data',chunk=>process.stderr.write(chunk));
    createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
      if(proc!==this.proc)return; // ignore late packets from terminated workers
      let packet;try{packet=JSON.parse(line);}catch{return;}
      const p=this.pending.get(packet.id);
      if(p){this.pending.delete(packet.id);clearTimeout(p.timer);
        if(packet.error)p.reject(new Error(packet.error.message));else p.resolve(packet.result);}
    });
    proc.on('error',error=>this.fail(error,proc));
    proc.on('exit',(code,signal)=>this.fail(new Error(`aggregator exited: ${code??signal}`),proc));
    try {
      this.init=await this.rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'multi-client-gateway',version:'1.4.0'}},180000);
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
      const list=await this.rpc('tools/list',{},120000);
      if(!Array.isArray(list.tools))throw new Error('Invalid tools returned by MCP aggregator');
      this.ready=true;
      log(`connected to one shared aggregator (${list.tools.length} tools)`);
    }catch(error){this.fail(error,proc);throw error;}
  }
  ensureReady(){
    if(this.ready&&this.proc)return Promise.resolve();
    if(this.closed)return Promise.reject(new Error('Aggregator closed'));
    if(!this.recovering){
      this.recovering=this.start().finally(()=>{this.recovering=null;});
    }
    return this.recovering;
  }
  rpc(method,params,timeoutMs=RPC_TIMEOUT_MS){
    return new Promise((resolve,reject)=>{
      const proc=this.proc;
      if(!proc||proc.killed)return reject(new Error('Aggregator not running'));
      const id=++this.n;
      const timer=setTimeout(()=>this.fail(new Error(`GATEWAY_RPC_TIMEOUT: ${method} exceeded ${timeoutMs}ms`),proc),timeoutMs);
      this.pending.set(id,{resolve,reject,timer});
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',error=>{
        if(error)this.fail(error,proc);
      });
    });
  }
  fail(error,proc=this.proc){
    if(!proc||proc!==this.proc)return;
    this.proc=null;this.ready=false;
    for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(error);}
    this.pending.clear();
    try{proc.kill('SIGTERM');}catch{}
    log(error.message);
  }
  close(){this.closed=true;this.fail(new Error('Gateway shutdown'));}
}
class Mutex {
  queue=Promise.resolve();
  run(fn){const result=this.queue.then(fn,fn);this.queue=result.then(()=>{},()=>{});return result;}
}
const desktopMutex=new Mutex(),mutationMutex=new Mutex();
const guiBridge=process.env.MCP_V2_HYBRID_CORE==='1'?new GuiBridge():null;
const sessions=new Map();
// Sessions represent transient MCP connections; tunnel reconnects can create thousands.
const SESSION_IDLE_MS = gatewayTimeout('MCP_GATEWAY_SESSION_IDLE_MS', 15*60*1000);
const MAX_SESSIONS = gatewayTimeout('MCP_GATEWAY_MAX_SESSIONS', 4096);
function pruneSessions(now=Date.now()){
  let removed=0;
  for(const [sid,s] of sessions){
    if(s.activeRequests===0 && now-s.lastSeen>SESSION_IDLE_MS){sessions.delete(sid);removed++;}
  }
  if(removed)log(`pruned ${removed} idle MCP session(s)`);
}
const sessionSweep=setInterval(pruneSessions,Math.min(60000,SESSION_IDLE_MS));
sessionSweep.unref();
let desktopLease=null;
const LEASE_MS=10*60*1000;
// Tunnel reconnects may create a new MCP session for every tool invocation.
// Scope the desktop lease to the authenticated client identity, not a transient session ID.
// Different clients remain isolated; tool calls are still serialized by desktopMutex.
const leaseOwner=session=>JSON.stringify([session.authIdentity,session.identity]);
const leaseValid=()=>Boolean(desktopLease&&desktopLease.until>Date.now());
function logAudit(session,tool,ok,durationMs){
  // Do not log arguments, paths, passwords or tool results.
  const record={time:new Date().toISOString(),client:session.identity,session:session.id.slice(0,8),tool,ok,durationMs};
  fs.appendFileSync(path.join(ROOT,'logs','gateway-audit.jsonl'),JSON.stringify(record)+'\n');

}
function acquire(session){
  const owner=leaseOwner(session);
  if(leaseValid()&&desktopLease.owner!==owner)throw new Error(`Desktop is reserved by another client (${desktopLease.identity}); wait for release.`);
  desktopLease={owner,identity:session.identity,until:Date.now()+LEASE_MS};
  return {holder:session.identity,leaseSeconds:LEASE_MS/1000};
}
function release(session){
  if(leaseValid()&&desktopLease.owner!==leaseOwner(session))throw new Error('Desktop held by another client.');
  desktopLease=null;return {released:true};
}
const virtualTools=[
  {name:'gateway_status',description:'Get gateway session count and whether Desktop Control is reserved (no credentials returned).',inputSchema:{type:'object',properties:{}}},
  {name:'gateway_desktop_acquire',description:'Acquire exclusive desktop-control lease before a multi-step desktop workflow. Expires after 10 minutes of inactivity; repeated desktop calls extend it.',inputSchema:{type:'object',properties:{}}},
  {name:'gateway_desktop_release',description:'Release your desktop-control lease when the desktop workflow is complete.',inputSchema:{type:'object',properties:{}}}
];
const wrapObject=(data)=>({content:[{type:'text',text:JSON.stringify(data)}]});
function isMutating(name){
  return /^((file_write|file_delete|file_copy|file_move|file_rename|folder_create|folder_delete|folder_copy|folder_move|folder_rename|workspace_manage_execute|terminal_execute|db_write_execute|git_stage|git_unstage|git_commit))$/.test(name) || name==='terminal_run' || name==='db_write';
}
async function forward(agg,method,params){
  await agg.ensureReady();
  return agg.rpc(method,params);
}
async function dispatch(agg,session,message){
  const {id,method,params={}}=message;
  if(method==='initialize'){await agg.ensureReady();return resultPacket(id,{...agg.init,serverInfo:{name:'mcp-all-in-one-multi-client',version:'1.4.0'},instructions:'For user-facing activity logs, include the optional _monitor context on tool calls when known: application (for example excel), operation and Excel target cell/range (for example A2). Never include entered text, paths, secrets or conversation content. Observe remains a read step; only report verified results when a tool confirms them. This LinSuMi MCP exposes ONLY Desktop/Browser tools and control lifecycle. Use Codex built-in tools for files, folders, images, terminal, Git and database. Desktop tools are mutually exclusive; use gateway_desktop_acquire/release for multi-step workflows. Call remote__Finish after the last desktop or browser operation to hide the PC overlay. Handle destructive operations carefully. Always use the verified personal Chrome/Edge profile for browser automation, even if the prompt requests another mode. Never use or launch an isolated browser, and never fall back to another profile. When browser__Open or browser__Tabs returns CDP_ALLOW_REQUIRED, native UIA has already identified the actual Chrome Allow remote debugging popup. Codex MUST call desktop__Act with the EXACT returned expectedAction (observationId, tool Click, arguments), then retry the original browser tool ONCE and verify success. No desktop__Observe or taskbar click is required for CDP consent. Chrome is still brought to foreground by the existing personal-browser launch flow; do not disable or bypass that focus behavior. If CDP is already connected, skip Allow. If CDP_ATTACH_BLOCKED or PERSONAL_BROWSER_UNAVAILABLE is returned, stop retrying the same operation and report the blocker, never change browser profiles or click unrelated dialogs.'});}
  if(method==='ping')return resultPacket(id,{});
  if(method==='tools/list'){
    const list=await forward(agg,'tools/list',params);
    const guiTools=guiBridge?await guiBridge.tools():[];
    return resultPacket(id,{...list,tools:filterAllowedMcpTools([...list.tools,...guiTools,...virtualTools]).map(withActionSchema)});
  }
  if(method==='tools/call'){
    const startedAt=performance.now();
    const name=params.name;
    // Defense in depth: direct clients cannot call disabled tools, even
    // if they have cached an old tools/list catalog.
    if(!isMcpToolAllowed(name))return errorPacket(id,-32602,'LinSuMi MCP tool disabled or unknown: '+String(name));
    const monitorCall=monitorTracker.begin({toolName:name,clientKind:session.monitorClientKind,sessionId:session.id,args:params.arguments});
    const cleanParams={...params,arguments:stripActionContext(params.arguments)};
    try{
      let result;
      if(name==='gateway_status')result=wrapObject({clients:sessions.size,desktopHeld:!!leaseValid(),desktopHolder:leaseValid()?desktopLease.identity:null});
      else if(name==='gateway_desktop_acquire')result=wrapObject(acquire(session));
      else if(name==='gateway_desktop_release')result=wrapObject(release(session));
      else if(typeof name==='string'&&name.startsWith('desktop__')) {
        result=await desktopMutex.run(async()=>{acquire(session);return guiBridge?guiBridge.call(name,cleanParams.arguments):forward(agg,'tools/call',cleanParams);});
      } else if(guiBridge&&isGuiTool(name))result=await guiBridge.call(name,cleanParams.arguments);
       else if(isMutating(name)) result=await mutationMutex.run(()=>forward(agg,'tools/call',cleanParams));
      else result=await forward(agg,'tools/call',cleanParams);
      const elapsed=Math.round(performance.now()-startedAt);
      logAudit(session,name,result?.isError!==true,elapsed);
      void monitorTracker.finish(monitorCall,result?.isError!==true,elapsed,actionContext(name,params.arguments,result).verified);
      return resultPacket(id,result);
    }catch(error){const elapsed=Math.round(performance.now()-startedAt);logAudit(session,name,false,elapsed);void monitorTracker.finish(monitorCall,false,elapsed);return errorPacket(id,-32001,String(error.message||error));}
  }
  return errorPacket(id,-32601,`Unknown MCP method: ${method}`);
}
const agg=new Aggregator();
let server;
const quit=()=>{monitorTracker.stop();server?.close();agg.close();process.exit(0);};
process.on('SIGINT',quit);process.on('SIGTERM',quit);
async function main(){
  await fsp.mkdir(path.join(ROOT,'logs'),{recursive:true});
  await ensureToken();
  monitorTracker.start();
  await agg.ensureReady();
  const remote=await readHttps();
  const configuredPublicHost=remote.active?remote.providers?.[remote.active]?.hostname:null;
  const publicHost=(process.env.MCP_GATEWAY_TEST_MODE==='1'&&process.env.MCP_GATEWAY_PUBLIC_HOST)||configuredPublicHost;
  const oauth=createOAuth({hostname:publicHost});
  server=http.createServer(async(req,res)=>{
    const pathname=new URL(req.url||'/',`http://${HOST}`).pathname;
    const origin=req.headers.origin;
    // Protect against DNS rebinding and cross-origin browser access.
    const hostHeader=(req.headers.host||'').toLowerCase();
    const originHost=hostHeader.replace(/:\d+$/,'');
    const localAllowed=(originHost==='127.0.0.1'||originHost==='localhost') && (hostHeader.includes(':')||hostHeader==='localhost');
    if(!localAllowed && !(publicHost && originHost===publicHost && !hostHeader.includes(':')))return httpErr(res,403,'Invalid Host');
    // Browser-based OAuth clients require CORS on discovery, DCR and token exchange.
    // These are public OAuth endpoints with no cookie/session authentication.
    // RFC 9700 prohibits CORS on the authorization UI: allow navigation only.
    const oauthMetadata=pathname==='/.well-known/oauth-protected-resource'
      || pathname==='/.well-known/oauth-protected-resource/mcp'
      || pathname==='/.well-known/oauth-authorization-server';
    const oauthPublicApi=oauth.enabled && (oauthMetadata || pathname==='/oauth/register' || pathname==='/oauth/token');
    if(oauthPublicApi){
      const methods=oauthMetadata?'GET, OPTIONS':'POST, OPTIONS';
      res.setHeader('Access-Control-Allow-Origin','*');
      res.setHeader('Access-Control-Allow-Methods',methods);
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Accept');
      res.setHeader('Access-Control-Max-Age','600');
      if(req.method==='OPTIONS'){
        res.writeHead(204,{'Cache-Control':'no-store'});
        res.end();
        return;
      }
    }
    // Authenticated browser-based MCP clients may originate from any HTTPS website.
    // Keep strict public Host validation, never use cookies, and require OAuth-issued Bearer
    // credentials for such cross-origin MCP calls. Legacy static Bearers remain restricted.
    let validRemoteOrigin=false;
    if(origin && typeof origin==='string'){
      try{
        const url=new URL(origin);
        validRemoteOrigin=url.protocol==='https:' && url.origin===origin && !url.username && !url.password;
      }catch{}
    }
    const mcpBrowser=Boolean(oauth.enabled && pathname==='/mcp' && publicHost
      && originHost===publicHost && !hostHeader.includes(':') && validRemoteOrigin);
    if(mcpBrowser){
      res.setHeader('Access-Control-Allow-Origin','*');
      res.setHeader('Access-Control-Allow-Methods','POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers',
        'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID, Mcp-Method, Mcp-Name');
      res.setHeader('Access-Control-Expose-Headers','Mcp-Session-Id, WWW-Authenticate');
      res.setHeader('Access-Control-Max-Age','600');
      if(req.method==='OPTIONS'){
        res.writeHead(204,{'Cache-Control':'no-store'});
        res.end();return;
      }
    }
    const oauthNavigation=oauth.enabled && pathname==='/oauth/authorize' && req.method==='GET';
    const oauthSameOrigin=oauth.enabled && pathname.startsWith('/oauth/') && origin===oauth.issuer;
    // Some browsers send the literal Origin "null" when submitting the consent form.
    // Permit ONLY this public-host authorization POST; oauth.handle still verifies
    // the unguessable expiring request_id, explicit approval and admin passphrase.
    // Do not permit opaque origins for /mcp, token, registration, or admin operations.
    const oauthOpaqueOriginApproval=oauth.enabled && pathname==='/oauth/authorize'
      && req.method==='POST' && origin==='null' && publicHost && hostHeader===publicHost;
    if(origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      && !oauthSameOrigin && !oauthNavigation && !oauthPublicApi && !mcpBrowser
      && !oauthOpaqueOriginApproval){
      // Only log method/path/Origin; never secrets or full URLs with OAuth codes.
      log('[ORIGIN_DENIED] method='+req.method+' path='+pathname
        +' origin='+String(origin).slice(0,160)+' host='+hostHeader);
      return httpErr(res,403,'Cross-origin access denied');
    }
    try{
      if(await oauth.handle(req,res,new URL(req.url||'/',`http://${HOST}`)))return;
    }catch(error){log('OAuth request failed: '+error.message);return httpErr(res,500,'OAuth request error');}
    if(pathname==='/health' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ready:agg.ready,version:'1.4.0'}));return;
    }
    if(pathname!=='/mcp' && pathname!=='/admin/shutdown')return httpErr(res,404,'Not found');
    let identity;
    try{identity=await identify(req.headers.authorization);}catch{return httpErr(res,500,'Auth configuration error');}
    const oauthIdentity=verifyOAuthAccessToken(req.headers.authorization,oauth.issuer,oauth.resource);
    if(!identity)identity=oauthIdentity;
    if(!identity)return httpErr(res,401,'Bearer token required',{'WWW-Authenticate':oauth.challenge()});
    // Cross-origin browser callers cannot use the static admin/legacy Bearer credentials.
    if(mcpBrowser && !oauthIdentity)return httpErr(res,403,'OAuth token required for cross-origin MCP');
    if(pathname==='/admin/shutdown'){
      if(req.method!=='POST' || identity!=='local')return httpErr(res,403,'Local owner only');
      res.writeHead(200);res.end('Stopping gateway');setImmediate(quit);return;
    }
    if(req.method==='GET')return httpErr(res,405,'SSE GET stream not offered; use POST',{'Allow':'POST, DELETE'});
    if(req.method==='DELETE'){
      pruneSessions();
      const sid=req.headers['mcp-session-id'];const session=sessions.get(sid);
      if(!session||session.authIdentity!==identity)return httpErr(res,404,'MCP session not found');
      // Desktop ownership spans reconnecting MCP sessions; release explicitly or on inactivity timeout.
       sessions.delete(sid);
      res.writeHead(200);res.end();return;
    }
    if(req.method!=='POST')return httpErr(res,405,'Method not allowed',{'Allow':'POST, DELETE'});
    if(!/application\/json/i.test(req.headers['content-type']||''))return httpErr(res,415,'Expected application/json');
    if(!/application\/json|text\/event-stream/i.test(req.headers.accept||''))return httpErr(res,406,'Accept must include application/json or text/event-stream');
    try{
      const raw=await readBoundedBody(req,MAX_MCP_BODY_BYTES);
      let message;try{message=JSON.parse(raw);}catch{return httpErr(res,400,'Invalid JSON');}
      if(!message||typeof message!=='object'||Array.isArray(message)||message.jsonrpc!=='2.0'||typeof message.method!=='string')return httpErr(res,400,'Invalid JSON-RPC request');
      const initializing=message.method==='initialize';
      let session;
      pruneSessions();
      if(initializing){
        if(sessions.size>=MAX_SESSIONS)return httpErr(res,503,'Too many active MCP sessions; retry after cleanup');
        session={id:randomUUID(),monitorClientKind:classifyClientName(message.params?.clientInfo?.name),authIdentity:identity,identity:identity==='local'?(message.params?.clientInfo?.name||'local'):identity,lastSeen:Date.now(),activeRequests:0};
        sessions.set(session.id,session);
      }else{
        const sid=req.headers['mcp-session-id'];session=sessions.get(sid);
        if(!session||session.authIdentity!==identity)return httpErr(res,404,'MCP session not found');
      }
      session.lastSeen=Date.now();
      if(!Object.hasOwn(message,'id')){
        // MCP notifications have no response body.
        res.writeHead(202,initializing?{'Mcp-Session-Id':session.id}:{});res.end();return;
      }
      session.activeRequests++;
      try {
        let response;
        try{response=await dispatch(agg,session,message);}catch(error){response=errorPacket(message.id,-32603,String(error.message||error));}
        res.writeHead(200,{'Content-Type':'application/json','Mcp-Session-Id':session.id,'Cache-Control':'no-store'});
        res.end(JSON.stringify(response));
      } finally {
        session.activeRequests--;
        session.lastSeen=Date.now();
      }
    }catch(error){
      if(error instanceof RequestBodyTooLarge){
        if(!res.headersSent)httpErr(res,413,'Request body too large',{'Connection':'close'});
        return;
      }
      log('HTTP request failed: '+error.message);
      if(!res.headersSent)httpErr(res,500,'MCP internal error');
    }
  });
  server.on('error',err=>{log(`HTTP listener failed: ${err.message}`);agg.close();process.exitCode=1;});
  server.listen(PORT,HOST,()=>log(`MCP Streamable HTTP listening on http://${HOST}:${server.address().port}/mcp (loopback only)`));
}
main().catch(error=>{log('Startup failed: '+error.message);agg.close();process.exitCode=1;});

