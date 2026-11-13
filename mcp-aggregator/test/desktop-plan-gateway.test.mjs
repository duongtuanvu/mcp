import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const pythonCandidates=[process.env.LINSUMI_PYTHON,process.env.PYTHON,'python3','python'].filter(Boolean);
const python=pythonCandidates.map(name=>{
  if(fs.existsSync(name))return name;
  const located=spawnSync(process.platform==='win32'?'where.exe':'which',[name],{encoding:'utf8',windowsHide:true});
  return located.status===0?located.stdout.split(/\r?\n/)[0].trim():null;
}).find(Boolean);

test('MCP gateway executes JSON plan through the real Python bridge and guarded Act', {skip:!python}, async()=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'linsumi-plan-gateway-'));
  const config=path.join(temp,'children.json');
  await writeFile(config,JSON.stringify({
    local:{command:process.execPath,args:[path.join(dir,'fake-child.mjs'),'local']},
    desktop:{command:process.execPath,args:[path.join(dir,'observed-child.mjs')]}
  }));
  const proc=spawn(process.execPath,[path.join(root,'mcp-aggregator','server.mjs')],{
    env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config,MCP_PLAN_PYTHON:python},
    stdio:['pipe','pipe','pipe']
  });
  let id=0;const pending=new Map(),errors=[];
  proc.stderr.on('data',d=>errors.push(String(d)));
  createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
    const value=JSON.parse(line),slot=pending.get(value.id);
    if(slot){pending.delete(value.id);clearTimeout(slot.timeout);slot.resolve(value);}
  });
  function rpc(method,params={}){
    const requestId=++id;
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{pending.delete(requestId);reject(Error('Timed out '+method+' '+errors.join('').slice(-500)));},15000);
      pending.set(requestId,{resolve,reject,timeout});
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})+'\n');
    });
  }
  const call=(name,args={})=>rpc('tools/call',{name,arguments:args});
  try{
    await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'plan-test',version:'1'}});
    const listed=(await rpc('tools/list')).result.tools.map(x=>x.name);
    assert.ok(listed.includes('desktop__Plan'));
    const observed=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
    const target=observed.result.structuredContent.foreground;
    assert.deepEqual(target,{pid:42,hwnd:100});
    const batch=await call('desktop__Plan',{plan:{version:1,target,steps:[
      {id:'click',tool:'Click',arguments:{loc:[5,6]}},
      {id:'type',tool:'Type',arguments:{text:'safe example'}}
    ]}});
    assert.equal(batch.result.isError,false);
    assert.equal(batch.result.structuredContent.status,'completed');
    assert.deepEqual(batch.result.structuredContent.completed,['click','type']);

    const failed=await call('desktop__Plan',{plan:{version:1,target,steps:[
      {id:'change',tool:'Click',arguments:{loc:[7,8],testChangeForeground:true}},
      {id:'must_not_run',tool:'Type',arguments:{text:'should not execute'}}
    ]}});
    assert.equal(failed.result.isError,true);
    assert.equal(failed.result.structuredContent.status,'stopped');
    assert.equal(failed.result.structuredContent.actionsAttempted,1);

    const rejected=await call('desktop__Plan',{plan:{version:1,target:{pid:42,hwnd:200},steps:[
      {id:'bad',tool:'Python',arguments:{script:'print(1)'}}
    ]}});
    assert.equal(rejected.result.isError,true);
    assert.equal(rejected.result.structuredContent.status,'rejected');
  } finally {
    proc.kill('SIGTERM');
    await rm(temp,{recursive:true,force:true});
  }
});
