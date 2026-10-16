import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir=path.dirname(fileURLToPath(import.meta.url));
test('Observe/Act binds one action to one foreground observation',async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),'mcp-observation-'));
  const config=path.join(temp,'config.json');
  await writeFile(config,JSON.stringify({
    local:{command:process.execPath,args:[path.join(dir,'fake-child.mjs'),'local']},
    desktop:{command:process.execPath,args:[path.join(dir,'observed-child.mjs')]}
  }));
  const child=spawn(process.execPath,[path.join(dir,'..','server.mjs')],{
    env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config},stdio:['pipe','pipe','pipe']
  });
  let nextId=0;
  const pending=new Map();
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
    const packet=JSON.parse(line),slot=pending.get(packet.id);
    if(slot){pending.delete(packet.id);clearTimeout(slot.timer);slot.resolve(packet);}
  });
  function rpc(method,params={}){
    const id=++nextId;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`Timed out: ${method}`));},10000);
      pending.set(id,{resolve,reject,timer});
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    });
  }
  const call=(name,args={})=>rpc('tools/call',{name:`desktop__${name}`,arguments:args});
  try{
    await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'observation-test',version:'1'}});
    await rpc('tools/list');
    assert.equal((await call('TestActionCount')).error.code,-32602,'raw child tools are not callable');
    const first=await call('Observe');
    assert.equal(first.result.content.at(-1).type,'image');
    const initial=first.result.structuredContent;
    assert.equal(initial.foreground.hwnd,100);
    const waited=await call('WaitFor',{condition:'element_enabled',text:'Run action'});
    assert.equal(waited.result.structuredContent.foreground.hwnd,100);
    assert.ok(waited.result.structuredContent.observationId);
    assert.match(waited.result.content.map(item=>item.text).join('\n'),/WaitFor condition satisfied/);
    const waitAct=await call('Act',{observationId:waited.result.structuredContent.observationId,tool:'Click',arguments:{loc:[4,6]},includeScreenshot:true});
    assert.equal(waitAct.result.structuredContent.actionCompleted,true);
    assert.equal(waitAct.result.structuredContent.screenshotIncluded,true);
    assert.equal(waitAct.result.content.filter(item=>item.type==='image').length,1);
    assert.match((await call('Act',{observationId:waited.result.structuredContent.observationId,tool:'Click',arguments:{loc:[4,6]}})).error.message,/already used/);
    assert.match((await call('WaitFor',{condition:'element_enabled',text:'Run action',fail:true})).error.message,/condition not met/);
    const acted=await call('Act',{observationId:initial.observationId,tool:'Click',arguments:{loc:[5,6],expected_hwnd:999},includeScreenshot:false});
    assert.equal(acted.result.structuredContent.foreground.hwnd,100);
    assert.equal(acted.result.structuredContent.preActionForeground.hwnd,100);
    assert.equal(acted.result.structuredContent.foregroundChanged,false);
    assert.equal(acted.result.structuredContent.actionCompleted,true);
    assert.equal(acted.result.structuredContent.screenshotIncluded,false);
    assert.notEqual(acted.result.structuredContent.observationId,initial.observationId);
    assert.match((await call('Act',{observationId:initial.observationId,tool:'Type',arguments:{text:'unsafe'}})).error.message,/already used/);
    const stale=(await call('Observe')).result.structuredContent;
    const foregroundChange=(await call('Observe')).result.structuredContent;
    const changed=await call('Act',{observationId:foregroundChange.observationId,tool:'App',arguments:{testChangeForeground:true}});
    assert.equal(changed.result.structuredContent.foregroundChanged,true);
    assert.match((await call('Act',{observationId:stale.observationId,tool:'Type',arguments:{text:'unsafe'}})).error.message,/Foreground changed/);
    const beforeDialog=(await call('Observe')).result.structuredContent;
    const dialog=await call('Act',{observationId:beforeDialog.observationId,tool:'Click',arguments:{loc:[7,8],testOpensDialog:true}});
    assert.equal(dialog.result.structuredContent.preActionForeground.hwnd,200);
    assert.equal(dialog.result.structuredContent.foreground.hwnd,300);
    assert.equal(dialog.result.structuredContent.foregroundChanged,true);
    assert.equal(dialog.result.structuredContent.actionCompleted,true);
    const beforeLock=(await call('Observe')).result.structuredContent;
    const locked=await call('Act',{observationId:beforeLock.observationId,tool:'App',arguments:{testLockScreen:true}});
    assert.equal(locked.result.structuredContent.actionCompleted,true);
    assert.match(locked.result.structuredContent.observationError,/Desktop is locked/);
    assert.match((await call('Observe')).error.message,/Desktop is locked/);
  }finally{
    child.kill('SIGTERM');
    await rm(temp,{recursive:true,force:true});
  }
});
