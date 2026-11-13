// Isolated gateway integration: one in-flight Python plan must exclusively own
// Desktop, reject a competing client and serialize same-owner tool calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const getPython=()=>{
  const candidates=[process.env.LINSUMI_PYTHON,process.env.PYTHON,'python3','python'].filter(Boolean);
  for(const candidate of candidates){
    const find=spawnSync(process.platform==='win32'?'where.exe':'which',[candidate],{encoding:'utf8',timeout:3000});
    const paths=[candidate,...(find.status===0?find.stdout.split(/\r?\n/).filter(Boolean):[])];
    for(const executable of paths){
      if(!path.isAbsolute(executable)||!fsSync.existsSync(executable))continue;
      if(spawnSync(executable,['-c','import sys; assert sys.version_info >= (3,10)'],{timeout:3000}).status===0)
        return executable;
    }
  }
  return null;
};

async function freePort(){
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
test('Live in-flight plan keeps desktop lease across steps and serializes same-owner calls',async()=>{
  const python=getPython();
  assert.ok(python,'Python executable required for desktop gateway regression');
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-plan-multi-'));
  const marker=path.join(tmp,'action-started');
  const token='p'.repeat(43);
  const port=await freePort();
  const children=path.join(tmp,'children.json');
  await fs.writeFile(path.join(tmp,'gateway-token'),token+'\n');
  await fs.writeFile(children,JSON.stringify({
    local:{command:process.execPath,args:[path.join(dir,'fake-child.mjs'),'local']},
    desktop:{command:process.execPath,args:[path.join(dir,'observed-child.mjs')]}
  }));
  const env={
    ...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),
    MCP_GATEWAY_TOKEN_FILE:path.join(tmp,'gateway-token'),
    MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:children,
    MCP_PLAN_PYTHON:python,
    MCP_DESKTOP_TEST_ACTION_DELAY_MS:'650',
    MCP_DESKTOP_TEST_ACTION_MARKER:marker
  };
  const proc=spawn(process.execPath,[path.join(root,'mcp-gateway','server.mjs')],{
    env,stdio:['ignore','ignore','pipe'],windowsHide:true
  });
  let stderr='';
  proc.stderr.on('data',chunk=>{stderr=(stderr+String(chunk)).slice(-4000)});
  const url='http://127.0.0.1:'+port+'/mcp';
  let seq=0;
  const headers={authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
  const call=async(sid,method,params={})=>{
    const response=await fetch(url,{
      method:'POST',
      headers:{...headers,...(sid?{'Mcp-Session-Id':sid}:{})},
      body:JSON.stringify({jsonrpc:'2.0',id:++seq,method,params}),
      signal:AbortSignal.timeout(12000)
    });
    return {sid:response.headers.get('mcp-session-id'),body:await response.json(),status:response.status};
  };
  const tool=(sid,name,args={})=>call(sid,'tools/call',{name,arguments:args});
  try{
    let ready=false;
    for(let i=0;i<100;i++){
      try{const result=await fetch('http://127.0.0.1:'+port+'/health');
        if(result.ok&&(await result.json()).ready){ready=true;break;}}
      catch{}
      await delay(100);
    }
    assert.ok(ready,'Gateway failed to start '+stderr);
    const owner=await call(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'plan-owner'},capabilities:{}});
    const intruder=await call(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'plan-intruder'},capabilities:{}});
    assert.equal(owner.status,200);assert.equal(intruder.status,200);
    const sid=owner.sid,other=intruder.sid;
    await tool(sid,'gateway_desktop_acquire');
    const observed=await tool(sid,'desktop__Observe',{use_vision:false,use_ui_tree:false});
    const target=observed.body.result.structuredContent.foreground;
    assert.deepEqual(target,{pid:42,hwnd:100});
    const plan={version:1,target,steps:[
      {id:'first',tool:'Click',arguments:{loc:[10,12]}},
      {id:'second',tool:'Type',arguments:{text:'safe fixture'}}
    ]};
    const running=tool(sid,'desktop__Plan',{plan});
    let started=false;
    for(let i=0;i<100;i++){
      if(fsSync.existsSync(marker)){started=true;break;}
      await delay(20);
    }
    assert.ok(started,'Plan never started a fixture action '+stderr);
    // Issued while Python is between Observe/Act; gateway mutex MUST hold
    // the competing client and the same owner's interleaved Observe until end.
    const intruderCall=tool(other,'desktop__Observe',{use_vision:false,use_ui_tree:false});
    const sameOwnerCall=tool(sid,'desktop__Observe',{use_vision:false,use_ui_tree:false});
    const [result,blocked,after]=await Promise.all([running,intruderCall,sameOwnerCall]);
    assert.equal(result.body.result?.structuredContent?.status,'completed',
      'plan must complete first: '+JSON.stringify(result.body).slice(0,500));
    assert.deepEqual(result.body.result.structuredContent.completed,['first','second']);
    assert.match(blocked.body.error?.message||'',/reserved by another client/,
      'intruder must not gain desktop control between plan steps');
    assert.ok(after.body.result?.structuredContent?.observationId,
      'same owner observe must succeed once the plan releases the mutex');
    const unauthorizedRelease=await tool(other,'gateway_desktop_release');
    assert.match(unauthorizedRelease.body.error?.message||'',/another client/);
    const released=await tool(sid,'gateway_desktop_release');
    assert.equal(JSON.parse(released.body.result.content[0].text).released,true);
    const permitted=await tool(other,'desktop__Observe',{use_vision:false,use_ui_tree:false});
    assert.ok(permitted.body.result?.structuredContent?.observationId);
  }finally{
    proc.kill('SIGTERM');
    await delay(180);
    await fs.rm(tmp,{force:true,recursive:true});
  }
});
