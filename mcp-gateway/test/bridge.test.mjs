import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('Real MCP stdio bridge + HTTP client share one running aggregator',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'gateway-bridge-test-'));
  const p=await port(), secret='b'.repeat(43);
  await writeFile(path.join(tmp,'secret'),secret+'\n');
  await writeFile(path.join(tmp,'children.json'),JSON.stringify({local:{command:process.execPath,args:[fake,'local']},desktop:{command:process.execPath,args:[fake,'desktop']}}));
  const timingFile=path.join(tmp,'bridge-timing.jsonl');
  const env={...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_TOKEN_FILE:path.join(tmp,'secret'),MCP_GATEWAY_PORT:String(p),MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:path.join(tmp,'children.json'),MCP_BRIDGE_TIMING_FILE:timingFile};
  const gw=spawn(process.execPath,[path.join(root,'mcp-gateway','server.mjs')],{env,stdio:['ignore','ignore','pipe']});
  let errs='';gw.stderr.on('data',v=>errs+=v);
  let ready=false;for(let i=0;i<80;i++){try{const r=await fetch(`http://127.0.0.1:${p}/health`);if(r.ok&&(await r.json()).ready){ready=true;break;}}catch{}await delay(100);}
  if(!ready){gw.kill();throw new Error('Failed startup: '+errs);}
  const bridge=spawn(process.execPath,[path.join(root,'mcp-gateway','bridge.mjs'),'--client=cursor'],{env,stdio:['pipe','pipe','pipe']});
  let next=0;const pending=new Map();let bridgeErr='';bridge.stderr.on('data',v=>bridgeErr+=v);
  createInterface({input:bridge.stdout}).on('line',line=>{try{const obj=JSON.parse(line);const item=pending.get(obj.id);if(item){pending.delete(obj.id);item(obj);}}catch{}});
  function send(method,params={}){return new Promise((resolve,reject)=>{
    const id=++next;
    const timer=setTimeout(()=>reject(new Error(`bridge timeout ${method}: ${bridgeErr}`)),10000);
    pending.set(id,v=>{clearTimeout(timer);resolve(v);});
    bridge.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  });}
  try{
    const init=await send('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'cursor',version:'1.0'}});
    assert.equal(init.result.serverInfo.name,'mcp-all-in-one-multi-client');
    const http=await fetch(`http://127.0.0.1:${p}/mcp`,{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',clientInfo:{name:'claude'},capabilities:{}}})});
    assert.equal(http.status,200);
    const list=await send('tools/list');assert.equal(list.result.tools.some(x=>x.name==='desktop__Observe'),true);
    const status=await send('tools/call',{name:'gateway_status',arguments:{}});
    assert.equal(JSON.parse(status.result.content[0].text).clients,2);
    const act=await send('tools/call',{name:'git_status',arguments:{}});
    assert.equal(act.result.content[0].text,'working tree clean');
    const s=await send('tools/call',{name:'desktop__Observe',arguments:{}});
    assert.equal(s.result.content.at(-1).type,'image');
    const records=(await readFile(timingFile,'utf8')).trim().split('\n').map(JSON.parse);
    const imageCall=records.find(record=>record.tool==='desktop__Observe');
    assert.equal(imageCall.ok,true);
    assert.ok(imageCall.httpMs>=0);
    assert.ok(imageCall.responseBytes>0);
    assert.equal(Object.hasOwn(imageCall,'arguments'),false);
  }finally{
    bridge.stdin.end();bridge.kill('SIGTERM');gw.kill('SIGTERM');await delay(150);await rm(tmp,{recursive:true,force:true});
  }
});
