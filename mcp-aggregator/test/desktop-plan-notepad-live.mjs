// Manual Windows smoke: Python Plan -> EXISTING authenticated GUI Gateway.
// This test NEVER starts another desktop worker, gateway or AI Agent.
// Run with LINSUMI_LIVE_GATEWAY_ROOT pointing at the installed LinSuMi
// installation and LINSUMI_DESKTOP_TEST_PYTHON pointing at its Windows-MCP Python.
// A user must approve the interactive Notepad scratch-file test before executing.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runDesktopPythonPlan} from '../desktop-plan.mjs';

if(process.platform!=='win32')throw Error('WINDOWS_INTERACTIVE_SESSION_REQUIRED');
const python=process.env.LINSUMI_DESKTOP_TEST_PYTHON;
const gatewayRoot=process.env.LINSUMI_LIVE_GATEWAY_ROOT;
const port=Number(process.env.LINSUMI_LIVE_GATEWAY_PORT||31876);
if(!python||!path.isAbsolute(python)||!fssync.existsSync(python))
  throw Error('LINSUMI_DESKTOP_TEST_PYTHON_REQUIRED');
if(!gatewayRoot||!path.isAbsolute(gatewayRoot)||!fssync.existsSync(path.join(gatewayRoot,'mcp-gateway','secrets','gateway-token')))
  throw Error('LINSUMI_LIVE_GATEWAY_ROOT_INVALID');
if(!Number.isInteger(port)||port<1024||port>65535)
  throw Error('LINSUMI_LIVE_GATEWAY_PORT_INVALID');
if(spawnSync(python,['-c','import windows_mcp'],{timeout:6000,windowsHide:true}).status!==0)
  throw Error('WINDOWS_MCP_PYTHON_IMPORT_FAILED');

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const script=path.join(root,'desktop-mcp','plan_executor.py');
const scratch=path.join(await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-plan-notepad-')),
  'linsumi-plan-'+randomUUID().slice(0,12)+'.txt');
const marker='LINSUMI_DESKTOP_PLAN_WINDOWS_LIVE_'+randomUUID();
await fs.writeFile(scratch,'LIN-SUMI PLAN TEST INPUT\r\n',{flag:'wx'});
const secret=(await fs.readFile(path.join(gatewayRoot,'mcp-gateway','secrets','gateway-token'),'utf8')).trim();
const endpoint='http://127.0.0.1:'+port+'/mcp';
let session='',sequence=0,leased=false,launched=false,target=null,stopped=false;

async function rpc(method,params={},timeout=80000){
  const headers={
    authorization:'Bearer '+secret,
    'content-type':'application/json',
    accept:'application/json, text/event-stream',
    ...(session?{'mcp-session-id':session}:{})
  };
  const res=await fetch(endpoint,{method:'POST',headers,signal:AbortSignal.timeout(timeout),
    body:JSON.stringify({jsonrpc:'2.0',id:++sequence,method,params})});
  if(!res.ok)throw Error('GATEWAY_HTTP_'+res.status);
  if(method==='initialize'){
    session=res.headers.get('mcp-session-id')||'';
    if(!session)throw Error('MCP_SESSION_MISSING');
  }
  const data=await res.json();
  if(data.error)throw Error('GATEWAY_RPC_'+(data.error.message||data.error.code));
  return data.result;
}
async function call(name,args={},timeout=80000){
  const result=await rpc('tools/call',{name,arguments:args},timeout);
  if(!result||result.isError===true)
    throw Error(name+'_FAILED '+JSON.stringify(result?.structuredContent||result).slice(0,600));
  return result;
}
const short=(result)=>result?.structuredContent||{};
const text=(result)=>(result.content||[]).filter(x=>x.type==='text').map(x=>{
  try{
    const parsed=JSON.parse(x.text);
    return Array.isArray(parsed)?parsed.join('\n'):typeof parsed==='string'?parsed:x.text;
  }catch{return x.text;}
}).join('\n');
async function ensureOverlay(){
  if(stopped)throw Error('DESKTOP_PLAN_USER_CANCELLED');
  const state=short(await call('remote__Status'));
  if(state.active!==true){stopped=true;throw Error('DESKTOP_PLAN_REMOTE_STOPPED');}
}

try {
  await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},
    clientInfo:{name:'linsumi-live-plan-notepad-test',version:'1.0'}});
  const tools=(await rpc('tools/list')).tools;
  for(const name of ['gateway_desktop_acquire','gateway_desktop_release','desktop__Observe','desktop__Act','remote__Status'])
    assert.ok(tools.some(t=>t.name===name),'MISSING_PRODUCTION_TOOL '+name);
  await call('gateway_desktop_acquire');
  leased=true;
  console.log('EXISTING_GATEWAY_LEASE=PASS');

  // Launch only the temporary Notepad document through the protected gateway.
  const initial=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
  await ensureOverlay();
  const opened=await call('desktop__Act',{observationId:short(initial).observationId,
    tool:'App',arguments:{mode:'launch_executable',executable:'C:\\Windows\\System32\\notepad.exe',args:[scratch]},
    includeScreenshot:false});
  launched=short(opened).actionCompleted===true;
  assert.ok(launched,'NOTEPAD_LAUNCH_UNCONFIRMED');
  await ensureOverlay();

  let state=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
  const name=path.basename(scratch);
  const foregroundBlock=source=>(source.match(/Focused Window:\s*\n([\s\S]*?)(?:\n\s*Opened Windows:|$)/i)||[])[1]||'';
  const ourNotepad=block=>/\bProcess:\s*notepad\.exe\b/i.test(block)&&
    block.toLowerCase().includes(name.toLowerCase());
  let source=text(state),focused=foregroundBlock(source);
  if(!ourNotepad(focused)){
    // Window launches can lose foreground to Chrome or an unrelated app.
    // A single exact HWND/PID switch is allowed only if the scratch document
    // is unambiguously present in a fresh Windows-MCP observation.
    const windows=source.split('Opened Windows:')[1]?.split('UI Tree:')[0]||'';
    const matches=windows.split(/\r?\n/).map(line=>line.trim()).filter(line=>
      line.toLowerCase().startsWith(('Name: '+name+' - Notepad | Process: notepad.exe |').toLowerCase()));
    assert.equal(matches.length,1,'SCRATCH_NOTEPAD_WINDOW_NOT_UNIQUE: refusing focus guess');
    const match=matches[0].match(/\bPID:\s*(\d+)\s*\|\s*HWND:\s*(\d+)/i);
    assert.ok(match,'SCRATCH_NOTEPAD_IDENTITY_UNAVAILABLE');
    const pid=Number(match[1]),hwnd=Number(match[2]);
    assert.ok(Number.isSafeInteger(pid)&&pid>0&&Number.isSafeInteger(hwnd)&&hwnd>0);
    const switched=await call('desktop__Act',{
      observationId:short(state).observationId,
      tool:'App',arguments:{mode:'switch',pid,hwnd},includeScreenshot:false
    });
    assert.equal(short(switched).actionCompleted,true,'SCRATCH_NOTEPAD_FOCUS_UNCONFIRMED');
    state=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
    source=text(state);
    focused=foregroundBlock(source);
  }
  assert.ok(ourNotepad(focused),'SCRATCH_NOTEPAD_NOT_IN_FOREGROUND: refusing to type');
  target=short(state).foreground;
  assert.ok(Number.isInteger(target?.pid)&&Number.isInteger(target?.hwnd),'FOREGROUND_IDENTITY_MISSING');
  const editor=source.match(/\((\d+),(\d+)\)\s+edit "Text Editor"/i);
  assert.ok(editor,'NOTEPAD_EDITOR_UIA_NOT_FOUND');
  const loc=[Number(editor[1]),Number(editor[2])];
  const plan={version:1,target,steps:[
    {id:'focus_editor',tool:'Click',arguments:{loc,button:'left',clicks:1}},
    {id:'type_marker',tool:'Type',arguments:{text:marker,loc}},
    {id:'save_file',tool:'Shortcut',arguments:{shortcut:'ctrl+s'}}
  ]};
  const report=await runDesktopPythonPlan({
    plan,python,script,timeoutMs:65000,
    guard(){if(stopped)throw Error('DESKTOP_PLAN_USER_CANCELLED');},
    async observe(){
      await ensureOverlay();
      const result=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
      await ensureOverlay();
      return short(result);
    },
    async act(args){
      await ensureOverlay();
      const result=await call('desktop__Act',args);
      await ensureOverlay();
      return short(result);
    }
  });
  assert.equal(report.status,'completed','PLAN_STOPPED '+JSON.stringify(report));
  assert.deepEqual(report.completed,['focus_editor','type_marker','save_file']);
  console.log('PYTHON_PLAN_VIA_EXISTING_GATEWAY=PASS '+report.actionsAttempted);

  let contents='';
  for(let i=0;i<10;i++){
    contents=await fs.readFile(scratch,'utf8');
    if(contents.includes(marker))break;
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.ok(contents.includes(marker),'NOTEPAD_SAVE_CONTENT_MISMATCH');
  console.log('NOTEPAD_SAVED_CONTENT=PASS');

  // Close our own test window only if it is still the same foreground window.
  const last=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
  if(short(last).foreground.pid===target.pid&&short(last).foreground.hwnd===target.hwnd){
    const closed=await call('desktop__Act',{
      observationId:short(last).observationId,tool:'Shortcut',
      arguments:{shortcut:'alt+f4'},includeScreenshot:false});
    if(short(closed).actionCompleted)console.log('TEST_NOTEPAD_CLOSED=PASS');
  }
  console.log('WINDOWS_REAL_DESKTOP_PLAN=PASS');
}catch(error){
  console.error('WINDOWS_REAL_DESKTOP_PLAN=FAIL '+error.message);
  if(launched)console.error('Scratch Notepad may remain open; do not close unrelated windows.');
  process.exitCode=1;
}finally{
  if(leased){
    try{await call('remote__Finish')}catch{}
    try{await call('gateway_desktop_release')}catch{}
  }
  console.log('SCRATCH_FILE='+scratch);
  console.log('PRODUCTION_AGENT_AND_GATEWAY_UNMODIFIED=YES');
}
