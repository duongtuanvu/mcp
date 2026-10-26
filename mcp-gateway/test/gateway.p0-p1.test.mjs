import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, access } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const gateway=path.join(root,'mcp-gateway','server.mjs');
const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
const hanging=path.join(root,'mcp-gateway','test','hanging-child.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function unusedPort(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function harness({sessionIdleMs=1000,maxSessions=4096,rpcMs=90000,hang=false,slowMs=0}={}){
  const dir=await mkdtemp(path.join(tmpdir(),'gateway-p0p1-'));
  const port=await unusedPort(),secret='a'.repeat(43);
  await writeFile(path.join(dir,'token'),secret+'\n');
  await writeFile(path.join(dir,'children.json'),JSON.stringify({local:{command:process.execPath,args:[fake,'local']},desktop:{command:process.execPath,args:[(hang||slowMs)?hanging:fake,hang?'unused':'desktop']}}));
  const marker=path.join(dir,'hang-once');
  const env={...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_TOKEN_FILE:path.join(dir,'token'),MCP_GATEWAY_PORT:String(port),MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:path.join(dir,'children.json'),MCP_GATEWAY_SESSION_IDLE_MS:String(sessionIdleMs),MCP_GATEWAY_MAX_SESSIONS:String(maxSessions),MCP_GATEWAY_RPC_TIMEOUT_MS:String(rpcMs), ...(hang?{MCP_FAKE_HANG_ONCE_FILE:marker}:{}),...(slowMs?{MCP_FAKE_DELAY_TOOL_MS:String(slowMs)}:{})};
  const child=spawn(process.execPath,[gateway],{env,stdio:['ignore','ignore','pipe']});
  let stderr='';child.stderr.on('data',c=>stderr+=String(c));
  const url=`http://127.0.0.1:${port}/mcp`;
  const headers={'authorization':'Bearer '+secret,'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
  let seq=0;
  async function call(sid,method,params={}){
    const response=await fetch(url,{method:'POST',headers:{...headers,...(sid?{'Mcp-Session-Id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++seq,method,params}),signal:AbortSignal.timeout(15000)});
    return {status:response.status,sid:response.headers.get('mcp-session-id'),body:await response.json()};
  }
  async function init(name){return call(null,'initialize',{clientInfo:{name},protocolVersion:'2025-03-26',capabilities:{}});}
  let ready=false;
  for(let i=0;i<100;i++){
    try{const r=await fetch(`http://127.0.0.1:${port}/health`);if(r.ok&&(await r.json()).ready){ready=true;break;}}catch{}
    await delay(100);
  }
  if(!ready){child.kill('SIGTERM');await rm(dir,{force:true,recursive:true});throw Error('Gateway did not start: '+stderr);}
  async function close(){child.kill('SIGTERM');await delay(150);await rm(dir,{force:true,recursive:true});}
  return {call,init,close,marker,getLogs:()=>stderr};
}

test('P1: idle MCP sessions expire, without affecting a fresh session',async()=>{
  const h=await harness({sessionIdleMs:650});
  try{
    const old=await h.init('chatgpt');assert.equal(old.status,200);
    const oldSid=old.sid;
    await delay(950);
    const expired=await h.call(oldSid,'ping');assert.equal(expired.status,404);
    const newer=await h.init('chatgpt');assert.equal(newer.status,200);
    const status=await h.call(newer.sid,'tools/call',{name:'gateway_status',arguments:{}});
    assert.equal(JSON.parse(status.body.result.content[0].text).clients,1);
  }finally{await h.close();}
});

test('P1: session limit prevents unbounded growth without evicting live sessions',async()=>{
  const h=await harness({maxSessions:2,sessionIdleMs:10000});
  try{
    const a=await h.init('chatgpt'),b=await h.init('claude');
    assert.equal(a.status,200);assert.equal(b.status,200);
    const over=await h.init('third');assert.equal(over.status,503);
    assert.equal((await h.call(a.sid,'ping')).status,200);
  }finally{await h.close();}
});

test('P0: hung aggregator request errors, is NOT replayed, next request recovers',async()=>{
  const h=await harness({rpcMs:1000,hang:true});
  try{
    const a=await h.init('chatgpt');assert.equal(a.status,200);
    const first=await h.call(a.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.match(first.body.error?.message||'',/GATEWAY_RPC_TIMEOUT/);
    await access(h.marker); // the GUI-side first request was actually dispatched
    const second=await h.call(a.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.match(second.body.result.content[1].text,/recovered/);
    assert.equal((await h.call(a.sid,'ping')).status,200);
  }finally{await h.close();}
});

test('P1: long in-flight desktop request retains its session during idle cleanup',async()=>{
  const h=await harness({sessionIdleMs:650,rpcMs:6000,slowMs:1400});
  try{
    const a=await h.init('chatgpt');assert.equal(a.status,200);
    const running=h.call(a.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    await delay(850);
    const another=await h.init('claude');assert.equal(another.status,200);
    assert.equal((await h.call(a.sid,'ping')).status,200,'in-flight session must not be pruned');
    const result=await running;assert.match(result.body.result.content[1].text,/recovered/);
  }finally{await h.close();}
});
