// Recover the unsaved V2 Notepad scratch test without interacting with firewall alerts.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='D:\\mcp-all-in-one-v2',targetHwnd=24255588,marker='V2_DESKTOP_TOOL_REAL_TEST_PASS';
const key=(await fs.readFile(root+'\\mcp-gateway\\secrets\\gateway-token','utf8')).trim();
let sid='',id=0;
async function rpc(method,params){
 const r=await fetch('http://127.0.0.1:31878/mcp',{method:'POST',headers:{authorization:'Bearer '+key,accept:'application/json, text/event-stream','content-type':'application/json',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 sid=r.headers.get('mcp-session-id')||sid;
 const obj=await r.json();
 if(obj.error)throw Error(obj.error.message);
 if(obj.result?.isError)throw Error(obj.result.content?.filter(c=>c.type==='text').map(c=>c.text).join(' ').slice(0,400));
 return obj.result;
}
const call=(name,args={})=>rpc('tools/call',{name,arguments:args});
function st(x){return (x.content||[]).filter(v=>v.type==='text').map(v=>{try{const a=JSON.parse(v.text);return Array.isArray(a)?a.join('\n'):v.text;}catch{return v.text}}).join('\n');}
await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'V2 desktop scratch recovery',version:'1'}});
try{
 await call('gateway_desktop_acquire');
 let o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 let a=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'App',arguments:{mode:'switch',hwnd:targetHwnd},includeScreenshot:false});
 assert.equal(a.structuredContent?.actionCompleted,true);
 o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 const s=st(o);
 const fg=s.slice(s.indexOf('Focused Window:'),s.indexOf('Opened Windows:'));
 assert.match(fg,/Process:\s*notepad\.exe/i,'Notepad was not focused');
 const contentLine=s.split('\n').find(l=>l.includes('edit "Text Editor"'))||'';
 console.log('NOTEPAD_REFOCUSED=PASS');
 if(!contentLine.includes(marker)){console.log('NOTEPAD_UNSAVED_MARKER_NOT_FOUND;NO_SAVE_PERFORMED');process.exitCode=2;}
 else {
  const saved=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'ctrl+s'},includeScreenshot:false});
  assert.equal(saved.structuredContent?.actionCompleted,true);
  await new Promise(r=>setTimeout(r,300));
  assert.match(await fs.readFile(root+'\\logs\\desktop-v2-live-smoke.txt','utf8'),/V2_DESKTOP_TOOL_REAL_TEST_PASS/);
  console.log('DESKTOP_SHORTCUT_SAVE=PASS');
  o=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
  const f=st(o).slice(st(o).indexOf('Focused Window:'),st(o).indexOf('Opened Windows:'));
  if(/Process:\s*notepad\.exe/i.test(f)){
   const close=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'alt+f4'},includeScreenshot:false});
   assert.equal(close.structuredContent?.actionCompleted,true);
   console.log('DESKTOP_NOTEPAD_CLOSE=PASS');
  }
  console.log('DESKTOP_TYPE_AND_FILE_SAVE=PASS');
 }
}finally{try{await call('gateway_desktop_release');}catch{}try{await call('remote__Finish');}catch{}}
