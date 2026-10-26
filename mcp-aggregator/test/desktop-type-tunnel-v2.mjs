// End-to-end Desktop control through the V2 Cloudflare hostname; only focuses and clicks the isolated scratch Notepad.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const ROOT='D:\\mcp-all-in-one-v2';
const base='https://pc-f40a4d63fde54498a9d60262fa1ee9dd.linhsumi.io.vn/mcp';
const token=(await fs.readFile(ROOT+'\\mcp-gateway\\secrets\\gateway-token','utf8')).trim();
let sid='',id=0;
async function rpc(method,params){
 const r=await fetch(base,{method:'POST',headers:{authorization:'Bearer '+token,accept:'application/json, text/event-stream','content-type':'application/json',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(50000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+method);
 sid=r.headers.get('mcp-session-id')||sid;
 const obj=await r.json();if(obj.error)throw Error('RPC '+obj.error.message);
 if(obj.result?.isError)throw Error('Tool '+obj.result.content?.find(x=>x.type==='text')?.text?.slice(0,350));
 return obj.result;
}
const call=(name,args={})=>rpc('tools/call',{name,arguments:args});
function snapshot(x){return (x.content||[]).filter(a=>a.type==='text').map(a=>{try{const v=JSON.parse(a.text);return Array.isArray(v)?v.join('\n'):typeof v==='string'?v:a.text;}catch{return a.text}}).join('\n');}
await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'v2-gui-https-test',version:'1'}});
const tools=(await rpc('tools/list',{})).tools.map(t=>t.name);
assert.equal(tools.length,52);
for(const t of ['desktop__Health','desktop__Observe','desktop__Act','desktop__WaitFor','browser__Open'])assert.ok(tools.includes(t));
console.log('GUI_TOOLS_OVER_TUNNEL=PASS COUNT='+tools.length);
try{
 await call('gateway_desktop_acquire');
 const health=(await call('desktop__Health')).structuredContent;
 assert.ok(health.enabled&&health.ready);
 console.log('DESKTOP_HEALTH_OVER_TUNNEL=PASS');
 let o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 assert.ok(o.structuredContent?.observationId);
 console.log('DESKTOP_OBSERVE_OVER_TUNNEL=PASS');
 const targetHwnd=24255588; // test-specific Notepad window, never a production application
 const opened=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'App',arguments:{mode:'switch',hwnd:targetHwnd},includeScreenshot:true});
 assert.equal(opened.structuredContent?.actionCompleted,true);
 assert.equal(opened.structuredContent?.screenshotIncluded,true);
 console.log('DESKTOP_APP_SWITCH_SCREENSHOT_OVER_TUNNEL=PASS');
 o=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 const text=snapshot(o);
 const f=text.slice(text.indexOf('Focused Window:'),text.indexOf('Opened Windows:'));
 assert.match(f,/Process:\s*notepad\.exe/i);
 assert.match(f,/desktop-v2-live-smoke\.txt/i);
 const editor=text.match(/\((\d+),(\d+)\) edit "Text Editor"/);
 assert.ok(editor);
 const click=await call('desktop__Act',{observationId:o.structuredContent.observationId,tool:'Click',arguments:{loc:[Number(editor[1]),Number(editor[2])]},includeScreenshot:false});
 assert.equal(click.structuredContent?.actionCompleted,true);
 console.log('DESKTOP_CLICK_SCRATCH_EDITOR_OVER_TUNNEL=PASS');
 const typedMarker='V2_DESKTOP_FROM_TUNNEL_VERIFIED';
 let ready=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 let readyText=snapshot(ready);
 let focus=readyText.slice(readyText.indexOf('Focused Window:'),readyText.indexOf('Opened Windows:'));
 if(!/Process:\s*notepad\.exe/i.test(focus))throw Error('Notepad lost foreground before typing');
 const target=readyText.match(/\((\d+),(\d+)\) edit "Text Editor"/);
 assert.ok(target);
 const typed=await call('desktop__Act',{observationId:ready.structuredContent.observationId,tool:'Type',arguments:{text:typedMarker,loc:[Number(target[1]),Number(target[2])]},includeScreenshot:false});
 assert.equal(typed.structuredContent?.actionCompleted,true);
 console.log('DESKTOP_TYPE_TOOL_OVER_TUNNEL=PASS');
 const after=snapshot(typed);
 const edit=after.split('\n').find(l=>l.includes('edit "Text Editor"'))||'';
 const afterFg=after.slice(after.indexOf('Focused Window:'),after.indexOf('Opened Windows:'));
 console.log('DESKTOP_TYPED_TEXT_IN_SNAPSHOT='+edit.includes(typedMarker));
 console.log('DESKTOP_FOCUS_RETAINED_AFTER_TYPE='+/Process:\s*notepad\.exe/i.test(afterFg));
 if(edit.includes(typedMarker)&&/Process:\s*notepad\.exe/i.test(afterFg)&&typed.structuredContent?.observationId){
   const saved=await call('desktop__Act',{observationId:typed.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'ctrl+s'},includeScreenshot:false});
   assert.equal(saved.structuredContent?.actionCompleted,true);
   await new Promise(r=>setTimeout(r,300));
   const file=await fs.readFile(ROOT+'\\logs\\desktop-v2-live-smoke.txt','utf8');
   console.log('DESKTOP_SAVED_FILE_VERIFIED='+file.includes(typedMarker));
 }
 console.log('DESKTOP_TUNNEL_ACTIONS_FINISHED=TRUE');
}finally{try{await call('gateway_desktop_release');}catch{}try{await call('remote__Finish');}catch{}}
