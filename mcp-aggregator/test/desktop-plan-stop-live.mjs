// Manual Windows UI test: click the actual Stop button belonging ONLY to the
// isolated test aggregator overlay while its fake desktop action is in flight.
// Production gateway, worker, desktop lease and user files are never accessed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

if(process.platform!=='win32')throw Error('WINDOWS_INTERACTIVE_SESSION_REQUIRED');
const python=process.env.LINSUMI_DESKTOP_TEST_PYTHON;
if(!python||!path.isAbsolute(python)||!fssync.existsSync(python))
  throw Error('LINSUMI_DESKTOP_TEST_PYTHON_REQUIRED');
if(spawnSync(python,['-c','import tkinter,psutil'],{timeout:6000,windowsHide:true}).status!==0)
  throw Error('OVERLAY_TEST_DEPENDENCIES_UNAVAILABLE');

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const dir=path.join(root,'mcp-aggregator','test');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-plan-stop-'));
const config=path.join(temp,'children.json'),marker=path.join(temp,'action-started');
await fs.writeFile(config,JSON.stringify({
  desktop:{command:process.execPath,args:[path.join(dir,'observed-child.mjs')]}
}));
let seq=0;
const pending=new Map();
const proc=spawn(process.execPath,[path.join(root,'mcp-aggregator','server.mjs')],{
  cwd:root,
  env:{
    ...process.env,MCP_AGGREGATOR_TEST_MODE:'1',
    MCP_AGGREGATOR_TEST_CONFIG:config,
    MCP_PLAN_PYTHON:python,MCP_OVERLAY_PYTHON:python,
    MCP_AGGREGATOR_TEST_OVERLAY:'1',
    MCP_DESKTOP_TEST_ACTION_DELAY_MS:'2500',
    MCP_DESKTOP_TEST_ACTION_MARKER:marker
  },
  windowsHide:true,stdio:['pipe','pipe','pipe']
});
let stderr='',overlayClicked=false;
proc.stderr.on('data',chunk=>stderr=(stderr+String(chunk)).slice(-3000));
createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
  let packet;try{packet=JSON.parse(line);}catch{return;}
  const slot=pending.get(packet.id);
  if(slot){pending.delete(packet.id);clearTimeout(slot.timer);slot.resolve(packet);}
});
function rpc(method,params={},timeoutMs=15000){
  const id=++seq;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      pending.delete(id);reject(Error('TEST_RPC_TIMEOUT '+method+' '+stderr.slice(-450)));
    },timeoutMs);
    pending.set(id,{resolve,reject,timer});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  });
}
const call=(name,args={},timeout)=>rpc('tools/call',{name,arguments:args},timeout);
try {
  const initialized=await rpc('initialize',{
    protocolVersion:'2025-03-26',capabilities:{},
    clientInfo:{name:'isolated-real-stop-test',version:'1'}
  });
  assert.ok(initialized.result, 'Aggregator initialize failed');
  const tools=(await rpc('tools/list')).result.tools.map(tool=>tool.name);
  assert.ok(tools.includes('desktop__Plan')&&tools.includes('desktop__Observe'));
  const observed=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
  const target=observed.result.structuredContent.foreground;
  assert.deepEqual(target,{pid:42,hwnd:100});
  const task=call('desktop__Plan',{plan:{version:1,target,steps:[
    {id:'first_click',tool:'Click',arguments:{loc:[7,9]}},
    {id:'must_not_run',tool:'Type',arguments:{text:'NEVER EXECUTE'}},
    {id:'third_must_not_run',tool:'Shortcut',arguments:{shortcut:'ctrl+s'}}
  ]}},12000);
  let started=false;
  for(let i=0;i<100;i++){
    if(fssync.existsSync(marker)){started=true;break;}
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.ok(started,'FIRST_ACTION_NOT_STARTED');
  const clicked=spawnSync(python,[
    path.join(dir,'desktop-overlay-stop-click.py'),String(proc.pid)
  ],{encoding:'utf8',windowsHide:true,timeout:5000});
  assert.equal(clicked.status,0,'STOP_BUTTON_CLICK_FAILED '+String(clicked.stderr||clicked.stdout).slice(0,400));
  assert.match(clicked.stdout,/TEST_OVERLAY_STOP_BUTTON_CLICKED/);
  overlayClicked=true;
  const result=await task;
  assert.ok(result?.error||result?.result?.isError,'Stop must terminate the Python plan');
  const errorMessage=JSON.stringify(result.error||result.result?.structuredContent||result).slice(0,800);
  assert.match(errorMessage,/REMOTE_CANCELLED|Desktop.*(stopped|closing)|MCP_CHILD_TIMEOUT|worker.*unavailable/i,
    'Cancellation must be reported: '+errorMessage);
  await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal((await fs.readFile(marker,'utf8')).trim(),'1',
    'No second or third action may execute after Stop');
  console.log('REAL_STOP_BUTTON_CLICK=PASS');
  console.log('PLAN_CANCELLED_AFTER_FIRST_ACTION=PASS');
  console.log('NO_FOLLOWING_ACTION=PASS');
  console.log('PRODUCTION_GATEWAY_UNTOUCHED=YES');
}catch(error){
  console.error('REAL_STOP_INTEGRATION=FAIL '+String(error.message||error));
  console.error('Overlay clicked: '+overlayClicked);
  process.exitCode=1;
}finally{
  for(const slot of pending.values()){
    clearTimeout(slot.timer);
    slot.resolve({error:{code:-1,message:'TEST_TEARDOWN'}});
  }
  pending.clear();
  proc.kill('SIGTERM');
  await new Promise(resolve=>setTimeout(resolve,350));
  await fs.rm(temp,{recursive:true,force:true});
}
