import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR=path.dirname(fileURLToPath(import.meta.url));
const AGG=path.join(DIR,'..','server.mjs');
const NORMAL=path.join(DIR,'fake-child.mjs');
const DESKTOP=path.join(DIR,'supervisor-child.mjs');

test('Desktop Supervisor: guarded actions, timeout recovery and safe no-replay',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'desktop-supervisor-'));
  const conf=path.join(dir,'children.json');
  await writeFile(conf,JSON.stringify({local:{command:process.execPath,args:[NORMAL,'local']},desktop:{command:process.execPath,args:[DESKTOP]}}));
  const proc=spawn(process.execPath,[AGG],{
    env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:conf,MCP_DESKTOP_TOOL_TIMEOUT_MS:'220',MCP_DESKTOP_INIT_TIMEOUT_MS:'2500'},
    stdio:['pipe','pipe','pipe']
  });
  const pending=new Map();let nextId=1,stderr='';
  proc.stderr.on('data',c=>stderr+=c);
  createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
    let obj;try{obj=JSON.parse(line);}catch{return;}
    const item=pending.get(obj.id);if(item){pending.delete(obj.id);clearTimeout(item.timer);item.resolve(obj);}
  });
  function rpc(method,params={}){
    const id=nextId++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`No reply for ${method}: ${stderr.slice(-1500)}`));},8000);
      pending.set(id,{resolve,reject,timer});
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    });
  }
  const call=(name,args={})=>rpc('tools/call',{name,arguments:args});
  try{
    const hello=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'supervisor-test',version:'1.0'}});
    assert.equal(hello.result.serverInfo.name,'mcp-all-in-one');
    const list=await rpc('tools/list');
    assert.deepEqual(list.result.tools.map(t=>t.name),['git_status','desktop__WaitFor','desktop__Health','desktop__Observe','desktop__Act','remote__Status','remote__Finish']);
    assert.equal((await call('desktop__Screenshot')).error.code,-32602);
    assert.equal((await call('desktop__Click')).error.code,-32602);
    const screenshot=await call('desktop__Observe');
    assert.equal(screenshot.result.content.at(-1).type,'image');
    const firstPid=(await call('desktop__Health')).result.structuredContent.workerPid;
    // Burst traffic must serialize Desktop calls without blocking independent local tools.
    const burst=await Promise.all(Array.from({length:10},()=>call('desktop__Observe',{use_vision:false})));
    assert.equal(burst.length,10);
    assert.ok(burst.every(x=>x.result?.structuredContent?.foreground?.pid===firstPid));
    const clicked=await call('desktop__Act',{observationId:screenshot.result.structuredContent.observationId,tool:'Click',arguments:{loc:[1,1]}});
    assert.equal(clicked.result.structuredContent.actionCompleted,true);
    const hung=call('desktop__WaitFor',{timeout:0,hang:true});
    const local=await call('git_status');
    assert.equal(local.result.content[0].text,'working tree clean','Local MCP must not be stalled by Desktop hang');
    const timeout=await hung;
    assert.equal(timeout.error.code,-32603);
    assert.match(timeout.error.message,/DESKTOP_WORKER_TIMEOUT/);
    const health=(await call('desktop__Health')).result.structuredContent;
    assert.equal(health.recent.at(-1).tool,'WaitFor');
    assert.equal(health.recent.at(-1).outcome,'timeout');
    const subsequent=await call('desktop__Observe');
    const secondPid=(await call('desktop__Health')).result.structuredContent.workerPid;
    assert.ok(secondPid!==firstPid,'Desktop worker PID must change after timeout');
    const crash=await call('desktop__Act',{observationId:subsequent.result.structuredContent.observationId,tool:'App',arguments:{crash:true}});
    assert.equal(crash.error.code,-32603,'Crash must surface; do not silently replay App');
    assert.match(crash.error.message,/exited|unavailable|not running/i);
    const recovered=await call('desktop__Observe');
    assert.ok(recovered.result.structuredContent.observationId);
    assert.notEqual((await call('desktop__Health')).result.structuredContent.workerPid,secondPid,'Worker must restart after unexpected exit');
    assert.match(stderr,/desktop worker recovered/);
    assert.equal((await call('remote__Stop')).error.code,-32602);
    assert.equal((await call('remote__Resume')).error.code,-32602);
    assert.equal((await call('git_status')).result.content[0].text,'working tree clean');
  }finally{
    proc.kill('SIGTERM');
    await rm(dir,{recursive:true,force:true});
  }
});
