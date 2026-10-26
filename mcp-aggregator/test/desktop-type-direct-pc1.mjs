import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='D:\\mcp-all-in-one-v2',hwnd=24255588,marker='V2_DESKTOP_TOOL_REAL_TEST_PASS';
const key=(await fs.readFile(root+'\\mcp-gateway\\secrets\\gateway-token','utf8')).trim();
let sid='',seq=0;
async function rpc(method,params){
 const r=await fetch('http://127.0.0.1:31878/mcp',{method:'POST',headers:{authorization:'Bearer '+key,accept:'application/json, text/event-stream','content-type':'application/json',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++seq,method,params}),signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 sid=r.headers.get('mcp-session-id')||sid;
 const d=await r.json();if(d.error)throw Error(d.error.message);if(d.result?.isError)throw Error('Tool error '+d.result.content?.[0]?.text?.slice(0,500));return d.result;
}
const call=(name,args={})=>rpc('tools/call',{name,arguments:args});
const text=x=>(x.content||[]).filter(c=>c.type==='text').map(c=>{try{const v=JSON.parse(c.text);return Array.isArray(v)?v.join('\n'):typeof v==='string'?v:c.text}catch{return c.text}}).join('\n');
await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'V2 desktop type focused test',version:'1'}});
try{
 await call('gateway_desktop_acquire');
 let o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 let a=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'App',arguments:{mode:'switch',hwnd},includeScreenshot:false});
 assert.equal(a.structuredContent.actionCompleted,true);
 o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 const s=text(o);const f=s.slice(s.indexOf('Focused Window:'),s.indexOf('Opened Windows:'));
 assert.match(f,/Process:\s*notepad\.exe/i);
 const editor=s.match(/\((\d+),(\d+)\) edit "Text Editor"/);
 assert.ok(editor);
 console.log('DESKTOP_TEST_WINDOW_VERIFIED=PASS');
 a=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'Type',arguments:{text:marker,loc:[Number(editor[1]),Number(editor[2])]},includeScreenshot:false});
 assert.equal(a.structuredContent.actionCompleted,true);
 const resultText=text(a);
 const actualEdit=resultText.split('\n').find(l=>l.includes('edit "Text Editor"'))||'';
 console.log('DESKTOP_TYPE_TOOL_CALLED=PASS');
 console.log('DESKTOP_TYPED_TEXT_IN_UI='+actualEdit.includes(marker));
 if(actualEdit.includes(marker)){
  console.log('DESKTOP_TYPE_UI_VERIFIED=PASS');
  const focused=resultText.slice(resultText.indexOf('Focused Window:'),resultText.indexOf('Opened Windows:'));
  if(/Process:\s*notepad\.exe/i.test(focused)&&a.structuredContent.observationId){
   const save=await call('desktop__Act',{observationId:a.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'ctrl+s'},includeScreenshot:false});
   assert.equal(save.structuredContent.actionCompleted,true);
   await new Promise(r=>setTimeout(r,250));
   const file=await fs.readFile(root+'\\logs\\desktop-v2-live-smoke.txt','utf8');
   console.log('DESKTOP_SAVED_FILE_VERIFIED='+file.includes(marker));
  }else console.log('DESKTOP_SAVE_NOT_RUN=focus_changed');
 }
}finally{try{await call('gateway_desktop_release');}catch{}try{await call('remote__Finish');}catch{}}
