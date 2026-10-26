#!/usr/bin/env node
// stdio MCP adapter for any client (OpenAI tunnel, Claude Desktop, Cursor, Codex).
// It forwards JSON-RPC lines to the one shared loopback HTTP gateway.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { performance } from 'node:perf_hooks';
import { ROOT, DIR, HOST, PORT, token, ensureToken } from './common.mjs';
import path from 'node:path';

const nameArg=process.argv.find(x=>x.startsWith('--client='));
const clientName=nameArg?nameArg.slice(9):'local-stdio';
const base=`http://${HOST}:${PORT}`;
const timingFile=process.env.MCP_GATEWAY_TEST_MODE==='1'
  ?process.env.MCP_BRIDGE_TIMING_FILE||null
  :path.join(ROOT,'logs','bridge-timing.jsonl');
let sid, running=true;
async function health(){try{const r=await fetch(base+'/health');return r.ok&&(await r.json()).ready===true;}catch{return false;}}
async function startServer(){
  if(await health())return;
  const logDir=path.join(ROOT,'logs');await fsp.mkdir(logDir,{recursive:true});
  // Detached daemon process: one gateway/aggregator for ALL stdio and HTTP clients.
  const out=fs.openSync(path.join(logDir,'gateway-process.log'),'a');
  const child=spawn(process.execPath,[path.join(DIR,'server.mjs')],{cwd:ROOT,detached:true,windowsHide:true,stdio:['ignore',out,out]});
  child.unref();fs.closeSync(out);
  for(let attempts=0;attempts<150;attempts++){
    if(await health())return;
    await new Promise(r=>setTimeout(r,200));
  }
  throw new Error('Shared gateway did not start. See logs/gateway-process.log.');
}
async function exchange(obj,receivedAt){
  const method=obj?.method;
  if(typeof method!=='string'||obj?.jsonrpc!=='2.0')return;
  const startedAt=performance.now();
  let httpStartedAt=null,httpMs=null,responseBytes=null,status=null,ok=false;
  try{
    const headers={'Authorization':`Bearer ${await token()}`,'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
    if(sid)headers['Mcp-Session-Id']=sid;
    const packet={...obj};
    if(method==='initialize'){
      // Give each stdio client a distinct identity in the gateway audit log.
      packet.params={...obj.params,clientInfo:{...obj.params?.clientInfo,name:clientName==='local-stdio'?(obj.params?.clientInfo?.name||clientName):clientName}};
    }
    httpStartedAt=performance.now();
    const response=await fetch(base+'/mcp',{method:'POST',headers,body:JSON.stringify(packet)});
    status=response.status;
    if(method==='initialize' && response.ok){sid=response.headers.get('mcp-session-id');if(!sid)throw new Error('Missing MCP session ID');}
    if(response.status===202){ok=true;httpMs=Math.round(performance.now()-httpStartedAt);return;}
    const raw=await response.text();
    httpMs=Math.round(performance.now()-httpStartedAt);
    responseBytes=Buffer.byteLength(raw);
    const reply=JSON.parse(raw);
    if(!response.ok){
      if(Object.hasOwn(obj,'id'))process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:obj.id,error:{code:-32000,message:reply.error||'Gateway HTTP error'}})+'\n');
      return;
    }
    ok=!reply.error;
    if(Object.hasOwn(obj,'id'))process.stdout.write(JSON.stringify(reply)+'\n');
  }finally{
    if(timingFile && ['initialize','tools/list','tools/call'].includes(method)){
      try{
        const record={at:new Date().toISOString(),client:clientName,method,
          tool:method==='tools/call'?String(obj.params?.name||'').slice(0,80):null,
          queueMs:Math.round(startedAt-receivedAt),
          preHttpMs:httpStartedAt===null?null:Math.round(httpStartedAt-startedAt),
          httpMs:httpMs??(httpStartedAt===null?null:Math.round(performance.now()-httpStartedAt)),
          totalMs:Math.round(performance.now()-receivedAt),responseBytes,status,ok};
        fs.appendFileSync(timingFile,JSON.stringify(record)+'\n');
      }catch(error){console.error('[bridge] timing log unavailable: '+error.message);}
    }
  }
}
await ensureToken();
try{await startServer();}catch(error){console.error('[bridge] '+error.message);process.exit(1);}
let sequence=Promise.resolve();
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
input.on('line',line=>{
  const receivedAt=performance.now();
  let obj;try{obj=JSON.parse(line);}catch{console.error('[bridge] Invalid JSON input');return;}
  // Preserve original request order; gateway accepts parallel requests from different clients.
  sequence=sequence.then(()=>exchange(obj,receivedAt)).catch(err=>{
    console.error('[bridge] '+err.message);
    if(Object.hasOwn(obj,'id'))process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:obj.id,error:{code:-32603,message:err.message}})+'\n');
  });
});
process.stdin.on('end',()=>{sequence.finally(async()=>{
  if(sid)await fetch(base+'/mcp',{method:'DELETE',headers:{'Authorization':`Bearer ${await token()}`,'Mcp-Session-Id':sid}}).catch(()=>{});
}).finally(()=>process.exit(0));});
