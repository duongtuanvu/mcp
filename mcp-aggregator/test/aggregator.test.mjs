import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const DIR=path.dirname(fileURLToPath(import.meta.url));
const MAIN=path.resolve(DIR,'../server.mjs');
const FIXTURE=path.join(DIR,'fake-child.mjs');
test('Aggregator exposes only Observe/Act desktop control and forwards images',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-aggregator-test-'));
  const config=path.join(dir,'children.json');
  const traceFile=path.join(dir,'desktop-timing.jsonl');
  await fs.writeFile(config,JSON.stringify({
    local:{command:process.execPath,args:[FIXTURE,'local']},
    desktop:{command:process.execPath,args:[FIXTURE,'desktop']}
  }));
  const proc=spawn(process.execPath,[MAIN],{env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config,MCP_DESKTOP_TRACE_FILE:traceFile},stdio:['pipe','pipe','pipe']});
  let seq=0;const pending=new Map();let stderr='';
  proc.stderr.on('data',data=>stderr+=data);
  createInterface({input:proc.stdout}).on('line',line=>{
    try{const obj=JSON.parse(line);const slot=pending.get(obj.id);if(slot){pending.delete(obj.id);slot.resolve(obj);}}
    catch(err){for(const [,p]of pending)p.reject(err);}
  });
  function rpc(method,params={}){
    const id=++seq;
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{pending.delete(id);reject(new Error(`Timed out waiting ${method}; stderr=${stderr}`));},12000);
      pending.set(id,{resolve:value=>{clearTimeout(timeout);resolve(value);},reject});
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    });
  }
  try{
    const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'integration-test',version:'1.0'}});
    assert.equal(init.result.serverInfo.name,'mcp-all-in-one');
    assert.equal(init.result.capabilities.tools.listChanged,true);
    const list=await rpc('tools/list');
    assert.deepEqual(list.result.tools.map(x=>x.name),['desktop__WaitFor','desktop__Plan','desktop__Health','desktop__Observe','desktop__Act','remote__Status','remote__Finish']);
    assert.match(list.result.tools.find(tool=>tool.name==='desktop__Act').description,/App:.*Arguments:/);
    const [git,desktop]=await Promise.all([
      rpc('tools/call',{name:'git_status',arguments:{repo:'D:/example'}}),
      rpc('tools/call',{name:'desktop__Observe',arguments:{sensitiveMarker:'DO_NOT_LOG_ACTION_ARGUMENTS'}})
    ]);
    assert.equal(git.error.code,-32602,'disabled local MCP tool is not directly callable');
    assert.equal(desktop.result.content.at(-1).type,'image');
    assert.equal(desktop.result.content.at(-1).mimeType,'image/png');
    assert.ok(desktop.result.structuredContent.observationId);
    assert.equal((await rpc('tools/call',{name:'desktop__State-Tool',arguments:{}})).error.code,-32602,'cached raw desktop calls must be rejected');
    assert.equal((await rpc('tools/call',{name:'remote__Stop',arguments:{}})).error.code,-32602);
    assert.equal((await rpc('tools/call',{name:'remote__Resume',arguments:{}})).error.code,-32602);
    const health=(await rpc('tools/call',{name:'desktop__Health',arguments:{}})).result.structuredContent;
    assert.equal(health.enabled,true);
    assert.equal(health.ready,true);
    assert.equal(health.pendingCalls,0);
    assert.equal(health.recent.at(-1).tool,'Observe');
    assert.equal(health.recent.at(-1).outcome,'ok');
    assert.ok(health.recent.at(-1).workerMs>=0);
    assert.ok(health.recent.at(-1).traceWriteMs>=0);
    assert.equal(health.timingLogEnabled,true);
    assert.ok(Date.parse(health.serverNow)>0);
    const traces=(await fs.readFile(traceFile,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(traces.at(-1).tool,'Observe');
    assert.ok(Date.parse(traces.at(-1).receivedAt)<=Date.parse(traces.at(-1).at));
    assert.equal(traces.at(-1).workerGeneration,health.workerGeneration);
    assert.equal(JSON.stringify(traces).includes('DO_NOT_LOG_ACTION_ARGUMENTS'),false,'tool arguments must not be logged');
    const action=await rpc('tools/call',{name:'desktop__Act',arguments:{observationId:desktop.result.structuredContent.observationId,tool:'Click',arguments:{loc:[1,1]}}});
    assert.equal(action.result.structuredContent.screenshotIncluded,true);
    assert.equal(action.result.content.at(-1).type,'image');
    assert.equal((await rpc('tools/call',{name:'missing',arguments:{}})).error.code,-32602);
    assert.equal((await rpc('ping')).result!==undefined,true);
  } finally {
    proc.kill('SIGTERM');await fs.rm(dir,{recursive:true,force:true});
  }
});
