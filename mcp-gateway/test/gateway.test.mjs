import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const gateway=path.join(root,'mcp-gateway','server.mjs');
const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const x=createServer();await new Promise(r=>x.listen(0,'127.0.0.1',r));const p=x.address().port;await new Promise(r=>x.close(r));return p;}
test('Multiple authenticated client sessions share one aggregator; desktop lease excludes others',async()=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'gateway-multi-test-'));
  const p=await port(), secret='a'.repeat(43);
  await writeFile(path.join(tmp,'token'),secret+'\n');
  await writeFile(path.join(tmp,'children.json'),JSON.stringify({local:{command:process.execPath,args:[fake,'local']},desktop:{command:process.execPath,args:[fake,'desktop']}}));
  const env={...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_TOKEN_FILE:path.join(tmp,'token'),MCP_GATEWAY_PORT:String(p),MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:path.join(tmp,'children.json')};
  const child=spawn(process.execPath,[gateway],{env,stdio:['ignore','ignore','pipe']});
  let errors='';child.stderr.on('data',c=>errors+=c);
  const url=`http://127.0.0.1:${p}`;
  let alive=false;
  for(let n=0;n<80;n++){
    try{const res=await fetch(url+'/health');if(res.ok && (await res.json()).ready){alive=true;break;}}catch{}
    await delay(100);
  }
  if(!alive){child.kill();throw new Error('Gateway startup failed: '+errors);}
  let seq=0;
  const headers={'authorization':'Bearer '+secret,'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
  async function call(client,method,params={}){
    const body=JSON.stringify({jsonrpc:'2.0',id:++seq,method,params});
    const result=await fetch(url+'/mcp',{method:'POST',headers:{...headers,...client&&{'Mcp-Session-Id':client}},body});
    return {status:result.status,sid:result.headers.get('mcp-session-id'),body:await result.json()};
  }
  try{
    const denied=await fetch(url+'/mcp',{method:'POST',headers:{...headers,authorization:'Bearer bad'},body:'{}'});
    assert.equal(denied.status,401);
    const a=await call(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'chatgpt'},capabilities:{}});
    const b=await call(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'claude'},capabilities:{}});
    assert.equal(a.status,200);assert.notEqual(a.sid,b.sid);
    const [la,lb]=await Promise.all([call(a.sid,'tools/list'),call(b.sid,'tools/list')]);
    for(const l of [la,lb]) assert.deepEqual(l.body.result.tools.map(t=>t.name),['desktop__WaitFor','desktop__Plan','desktop__Health','desktop__Observe','desktop__Act','remote__Status','remote__Finish','gateway_status','gateway_desktop_acquire','gateway_desktop_release']);
    const acquired=await call(a.sid,'tools/call',{name:'gateway_desktop_acquire',arguments:{}});
    assert.equal(acquired.body.result.content[0].type,'text');
    const reconnect=await call(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'chatgpt'},capabilities:{}});
    assert.notEqual(a.sid,reconnect.sid);
    const sameClient=await call(reconnect.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.equal(sameClient.body.result.content.at(-1).type,'image','same client must retain desktop across MCP sessions');
    const originalClosed=await fetch(url+'/mcp',{method:'DELETE',headers:{authorization:'Bearer '+secret,'Mcp-Session-Id':a.sid}});
    assert.equal(originalClosed.status,200);
    const afterOriginalClosed=await call(reconnect.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.equal(afterOriginalClosed.body.result.content.at(-1).type,'image','closing first session must not break reconnected owner');
    const blocked=await call(b.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.match(blocked.body.error.message,/reserved by another client/);
    const blockedAct=await call(b.sid,'tools/call',{name:'desktop__Act',arguments:{observationId:'unknown',tool:'Type',arguments:{text:'unsafe'}}});
    assert.match(blockedAct.body.error.message,/reserved by another client/);
    const blockedRelease=await call(b.sid,'tools/call',{name:'gateway_desktop_release',arguments:{}});
    assert.match(blockedRelease.body.error.message,/another client/);
    const released=await call(reconnect.sid,'tools/call',{name:'gateway_desktop_release',arguments:{}});
    assert.equal(JSON.parse(released.body.result.content[0].text).released,true);
    const nowAllowed=await call(b.sid,'tools/call',{name:'desktop__Observe',arguments:{}});
    assert.equal(nowAllowed.body.result.content.at(-1).type,'image');
    const git=await Promise.all([call(reconnect.sid,'tools/call',{name:'git_status',arguments:{}}),call(b.sid,'tools/call',{name:'git_status',arguments:{}})]);
    assert.equal(git[0].body.error.code,-32602);
    assert.equal(git[1].body.error.code,-32602);
    const sessionEnding=await fetch(url+'/mcp',{method:'DELETE',headers:{authorization:'Bearer '+secret,'Mcp-Session-Id':b.sid}});
    assert.equal(sessionEnding.status,200);
    assert.equal((await call(b.sid,'tools/list')).status,404);
  }finally{child.kill('SIGTERM');await delay(120);await rm(tmp,{recursive:true,force:true});}
});
