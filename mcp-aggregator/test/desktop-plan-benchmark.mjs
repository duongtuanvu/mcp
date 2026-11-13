// Deterministic desktop-tool transport benchmark using a fake Windows-MCP
// worker, NOT a real desktop and NOT a paid Codex SDK run. Avoid interpreting
// these results as LLM latency, token usage or real-world UI performance.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {performance} from 'node:perf_hooks';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const candidates=[process.env.LINSUMI_PYTHON,process.env.PYTHON,'python3','python'].filter(Boolean);
let python=null;
for(const name of candidates){
  const located=spawnSync(process.platform==='win32'?'where.exe':'which',[name],
    {encoding:'utf8',timeout:3000,windowsHide:true});
  for(const value of [name,...(located.status===0?located.stdout.trim().split(/\r?\n/):[])]){
    const binary=value.trim();
    if(path.isAbsolute(binary)&&fsSync.existsSync(binary)&&
      spawnSync(binary,['-c','import sys; assert sys.version_info>=(3,10)'],
        {timeout:3000,windowsHide:true}).status===0){python=binary;break;}
  }
  if(python)break;
}
assert.ok(python,'Absolute Python 3.10+ required. Set LINSUMI_PYTHON.');
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-plan-benchmark-'));
const config=path.join(tmp,'children.json');
await fs.writeFile(config,JSON.stringify({
  local:{command:process.execPath,args:[path.join(dir,'fake-child.mjs'),'local']},
  desktop:{command:process.execPath,args:[path.join(dir,'observed-child.mjs')]}
}));
const steps=[
  {id:'click',tool:'Click',arguments:{loc:[4,7]}},
  {id:'type',tool:'Type',arguments:{text:'benchmark marker'}},
  {id:'save',tool:'Shortcut',arguments:{shortcut:'ctrl+s'}}
];
let sent=0,nextId=0;const pending=new Map();
const proc=spawn(process.execPath,[path.join(root,'mcp-aggregator','server.mjs')],{
  env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config,MCP_PLAN_PYTHON:python},
  windowsHide:true,stdio:['pipe','pipe','pipe']
});
let stderr='';proc.stderr.on('data',c=>stderr=(stderr+String(c)).slice(-1500));
createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
  let packet;try{packet=JSON.parse(line);}catch{return;}
  const slot=pending.get(packet.id);
  if(slot){clearTimeout(slot.timer);pending.delete(packet.id);slot.resolve(packet);}
});
const rpc=(method,params={})=>{
  sent++;
  const id=++nextId;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('RPC_TIMEOUT '+stderr))},15000);
    pending.set(id,{resolve,reject,timer});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  });
};
async function call(name,args={}){
  const packet=await rpc('tools/call',{name,arguments:args});
  if(packet.error||!packet.result||packet.result.isError)
    throw Error('TOOL_ERROR '+name+' '+JSON.stringify(packet.error||packet.result?.structuredContent));
  return packet.result.structuredContent;
}
const measurements={legacy:[],plan:[]};
try{
  await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'isolated-benchmark',version:'1'}});
  await rpc('tools/list');
  const trials=Number(process.env.LINSUMI_BENCHMARK_TRIALS||5);
  assert.ok(Number.isInteger(trials)&&trials>=1&&trials<=20,'Invalid trials');
  for(let i=0;i<trials;i++){
    for(const method of i%2===0?['legacy','plan']:['plan','legacy']){
      const before=sent,start=performance.now();
      if(method==='legacy'){
        for(const step of steps){
          const observed=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
          const action=await call('desktop__Act',{
            observationId:observed.observationId,tool:step.tool,arguments:step.arguments,includeScreenshot:false
          });
          assert.equal(action.actionCompleted,true);
        }
      }else{
        const observed=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
        const report=await call('desktop__Plan',{plan:{
          version:1,target:observed.foreground,steps
        }});
        assert.equal(report.status,'completed');
        assert.deepEqual(report.completed,steps.map(s=>s.id));
      }
      measurements[method].push({
        ms:Math.round((performance.now()-start)*100)/100,
        mcpCalls:sent-before
      });
    }
  }
  const summarize=(rows)=>{
    const ms=rows.map(x=>x.ms).sort((a,b)=>a-b);
    return {trials:rows.length,mcpCallsPerTrial:rows[0].mcpCalls,
      averageMs:Math.round(ms.reduce((a,b)=>a+b,0)/ms.length*100)/100,
      medianMs:ms[Math.floor(ms.length/2)],
      minMs:ms[0],maxMs:ms.at(-1)};
  };
  const result={
    benchmark:'isolated_fake_desktop_transport',
    simulatedDesktop:true,
    actualCodexModel:false,
    modelTokens:null,
    modelTurns:null,
    scenario:'same 3 actions, each action observed and guarded',
    legacy:summarize(measurements.legacy),
    pythonPlan:summarize(measurements.plan)
  };
  console.log(JSON.stringify(result,null,2));
}finally{
  proc.kill('SIGTERM');
  await fs.rm(tmp,{recursive:true,force:true});
}
