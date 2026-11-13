// Manual Windows interactive-desktop smoke for desktop__Plan.
// Runs an isolated aggregator child, NOT the installed LinSuMi gateway.
// Usage: set LINSUMI_DESKTOP_TEST_PYTHON to installed Windows-MCP Python path,
// then node mcp-aggregator/test/desktop-plan-notepad-live.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

if(process.platform!=='win32')throw Error('WINDOWS_INTERACTIVE_SESSION_REQUIRED');
const python=process.env.LINSUMI_DESKTOP_TEST_PYTHON;
if(!python||!path.isAbsolute(python)||!fssync.existsSync(python))throw Error('LINSUMI_DESKTOP_TEST_PYTHON_REQUIRED');
if(spawnSync(python,['-c','import windows_mcp'],{timeout:5000,windowsHide:true}).status!==0)
  throw Error('WINDOWS_MCP_PYTHON_IMPORT_FAILED');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const provider=path.join(root,'desktop-mcp','provider.py');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-plan-notepad-'));
const scratch=path.join(temp,'test.txt');
const config=path.join(temp,'desktop-child.json');
const marker='LINSUMI_DESKTOP_PLAN_WINDOWS_LIVE_'+randomUUID();
await fs.writeFile(scratch,'LIN-SUMI PLAN TEST INPUT\r\n',{flag:'wx'});
await fs.writeFile(config,JSON.stringify({desktop:{
  command:python,args:[provider,'serve'],cwd:root,environment:{ANONYMIZED_TELEMETRY:'false'}
}}));
const proc=spawn(process.execPath,[path.join(root,'mcp-aggregator','server.mjs')],{
  cwd:root,env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config,MCP_PLAN_PYTHON:python},
  windowsHide:true,stdio:['pipe','pipe','pipe']
});
let nextId=0;const pending=new Map();let errors='';
proc.stderr.on('data',chunk=>{errors=(errors+String(chunk)).slice(-3000)});
createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
  let packet;try{packet=JSON.parse(line);}catch{return;}
  const slot=pending.get(packet.id);
  if(slot){pending.delete(packet.id);clearTimeout(slot.timer);slot.resolve(packet);}
});
const rpc=(method,params={},timeoutMs=80000)=>new Promise((resolve,reject)=>{
  const id=++nextId;
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('RPC_TIMEOUT '+method+' '+errors.slice(-500)))},timeoutMs);
  pending.set(id,{resolve,reject,timer});
  proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
});
const call=(name,arguments_,timeout=80000)=>rpc('tools/call',{name,arguments:arguments_},timeout);
function good(packet,name){
  if(packet?.error||packet?.result?.isError||!packet?.result)throw Error(
    name+' failed: '+JSON.stringify(packet?.error||packet?.result?.structuredContent||packet).slice(0,900)
  );
  return packet.result;
}
function snapshotText(data){
  return (data.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n');
}
let launched=false;
let target=null;
try {
  good(await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},
    clientInfo:{name:'linsumi-isolated-notepad-plan-test',version:'1'}}),'initialize');
  const list=good(await rpc('tools/list'),'tools/list').tools;
  for(const name of ['desktop__Observe','desktop__Act','desktop__Plan'])
    assert.ok(list.some(tool=>tool.name===name),'MISSING_TOOL '+name);
  console.log('EXPERIMENTAL_MCP_READY=PASS');

  // One-use observation, guarded App launch, then obtain a fresh window identity.
  const first=good(await call('desktop__Observe',{use_vision:false,use_ui_tree:false}),'Observe');
  const launch=good(await call('desktop__Act',{observationId:first.structuredContent.observationId,
    tool:'App',arguments:{mode:'launch_executable',executable:'C:\\Windows\\System32\\notepad.exe',args:[scratch]},
    includeScreenshot:false}),'Launch scratch Notepad');
  launched=Boolean(launch.structuredContent?.actionCompleted);
  assert.ok(launched,'NOTEPAD_NOT_LAUNCHED');

  const state=good(await call('desktop__Observe',{use_vision:false,use_ui_tree:true}),'Observe Notepad');
  const text=snapshotText(state);
  const focus=text.match(/Focused Window:\s*\n([\s\S]*?)(?:\n\s*Opened Windows:|$)/i)?.[1]||'';
  assert.match(focus,/\bProcess:\s*notepad\.exe/i,'NOTEPAD_NOT_IN_FOREGROUND');
  assert.ok(focus.toLowerCase().includes(path.basename(scratch).toLowerCase()),
    'FOREGROUND_NOT_OUR_SCRATCH_NOTEPAD: refusing to type into another document');
  target=state.structuredContent?.foreground;
  assert.ok(target&&Number.isInteger(target.pid)&&Number.isInteger(target.hwnd),'NO_TARGET');
  // Only use the UIA-reported editor target; never guess click coordinates.
  const editor=text.match(/\((\d+),(\d+)\)\s+edit "Text Editor"/i);
  assert.ok(editor,'NOTEPAD_EDITOR_UIA_NOT_FOUND');
  const loc=[Number(editor[1]),Number(editor[2])];
  const plan={version:1,target,steps:[
    {id:'focus_editor',tool:'Click',arguments:{loc,button:'left',clicks:1}},
    {id:'type_marker',tool:'Type',arguments:{text:marker,loc}},
    {id:'save_file',tool:'Shortcut',arguments:{shortcut:'ctrl+s'}}
  ]};
  const response=await call('desktop__Plan',{plan},105000);
  const report=response?.result?.structuredContent;
  if(response?.error||!report||report.status!=='completed'){
    throw Error('PLAN_NOT_COMPLETED '+JSON.stringify(response?.error||report).slice(0,1400));
  }
  assert.deepEqual(report.completed,['focus_editor','type_marker','save_file']);
  console.log('DESKTOP_PLAN_ACTIONS=PASS '+report.actionsAttempted);
  let contents='';
  for(let retry=0;retry<10;retry++){
    contents=await fs.readFile(scratch,'utf8');
    if(contents.includes(marker))break;
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.ok(contents.includes(marker),'SCRATCH_CONTENT_NOT_SAVED');
  console.log('NOTEPAD_FILE_VERIFIED=PASS');
  // Best effort close ONLY if the same Notepad window remains in foreground.
  const last=good(await call('desktop__Observe',{use_vision:false,use_ui_tree:false}),'Observe final');
  if(last.structuredContent.foreground.pid===target.pid &&
     last.structuredContent.foreground.hwnd===target.hwnd){
    const close=await call('desktop__Act',{observationId:last.structuredContent.observationId,
      tool:'Shortcut',arguments:{shortcut:'alt+f4'},includeScreenshot:false});
    if(!close?.error&&!close?.result?.isError)console.log('NOTEPAD_TEST_WINDOW_CLOSED=PASS');
  }
  console.log('WINDOWS_NOTEPAD_LIVE=PASS');
} catch(error) {
  console.error('WINDOWS_NOTEPAD_LIVE=FAIL '+error.message);
  if(launched)console.error('NOTE: scratch Notepad may remain open; never close any unverified window.');
  process.exitCode=1;
} finally {
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('SHUTDOWN'))}
  pending.clear();
  proc.kill('SIGTERM');
  console.log('TEST_SCRATCH='+scratch);
  console.log('PRODUCTION_GATEWAY_UNMODIFIED=YES');
}
