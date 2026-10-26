// Real Desktop smoke test against isolated V2 Gateway, using only a private Notepad scratch file.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const ROOT='D:\\mcp-all-in-one-v2', PORT=31878;
const scratch=path.join(ROOT,'logs','desktop-v2-live-smoke.txt');
const marker='V2_DESKTOP_TOOL_REAL_TEST_PASS';
await fs.mkdir(path.dirname(scratch),{recursive:true});
try{await fs.writeFile(scratch,'V2 desktop tool scratch file\\r\\n',{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;const old=await fs.readFile(scratch,'utf8');if(!old.startsWith('V2 desktop tool scratch file'))throw Error('Unexpected scratch file content; refusing overwrite');}
const token=(await fs.readFile(path.join(ROOT,'mcp-gateway/secrets/gateway-token'),'utf8')).trim();
let session='',id=0;
async function rpc(method,params){
 const r=await fetch('http://127.0.0.1:'+PORT+'/mcp',{method:'POST',headers:{authorization:'Bearer '+token,accept:'application/json, text/event-stream','content-type':'application/json',...(session?{'mcp-session-id':session}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw Error('MCP HTTP '+r.status);
 session=r.headers.get('mcp-session-id')||session;
 const obj=await r.json();
 if(obj.error)throw Error(obj.error.message);
 const result=obj.result;
 if(result?.isError)throw Error(result.content?.filter(c=>c.type==='text').map(c=>c.text).join('').slice(0,700));
 return result;
}
async function call(name,args={}){return rpc('tools/call',{name,arguments:args});}
function snapshotText(result){return (result.content||[]).filter(c=>c.type==='text').map(c=>{try{const p=JSON.parse(c.text);return Array.isArray(p)?p.join('\n'):typeof p==='string'?p:c.text;}catch{return c.text;}}).join('\n');}
let created=false;
try {
 await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'v2-desktop-live-test',version:'1'}});
 const list=(await rpc('tools/list',{})).tools;
 for(const name of ['desktop__Health','desktop__Observe','desktop__Act','desktop__WaitFor'])assert.ok(list.some(t=>t.name===name),name+' not exposed');
 console.log('DESKTOP_TOOL_EXPOSURE=PASS');
 const lease=await call('gateway_desktop_acquire');
 console.log('DESKTOP_LEASE_ACQUIRED=PASS');
 const health=(await call('desktop__Health')).structuredContent;
 assert.equal(health.enabled,true);assert.equal(health.ready,true);
 console.log('DESKTOP_HEALTH=PASS WORKER_PID='+health.workerPid);
 let observe=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 assert.ok(observe.structuredContent?.observationId);
 assert.ok(observe.content?.some(c=>c.type==='text'&&c.text.includes('Focused Window')));
 console.log('DESKTOP_SNAPSHOT=PASS');
 const app=await call('desktop__Act',{observationId:observe.structuredContent.observationId,tool:'App',arguments:{mode:'launch_executable',executable:'C:\\Windows\\System32\\notepad.exe',args:[scratch]},includeScreenshot:true});
 assert.equal(app.structuredContent?.actionCompleted,true);
 assert.equal(app.structuredContent?.screenshotIncluded,true);
 created=true;
 console.log('DESKTOP_APP_LAUNCH=PASS SCREENSHOT=PASS');
 observe=await call('desktop__Observe',{use_vision:false,use_ui_tree:true});
 const text=snapshotText(observe); console.log('DESKTOP_FG_PROCESS='+(text.slice(text.indexOf('Focused Window:'),text.indexOf('Opened Windows:')).match(/Process:\s*([^\r\n]+)/)?.[1]??'unknown'));
 const windowPart=text.match(/Focused Window:\\s*\\n([\\s\\S]*?)(?:\\n\\s*Opened Windows:|$)/)?.[1]||'';
 assert.ok(text.includes('Focused Window:')&&text.includes('Opened Windows:')); assert.match(text.slice(text.indexOf('Focused Window:'),text.indexOf('Opened Windows:')),/Process:\s*notepad\.exe/i,'Notepad not in foreground; refusing to type');
 console.log('DESKTOP_NOTEPAD_FOCUSED=PASS');
const editor=text.match(/\((\d+),(\d+)\) edit "Text Editor"/); assert.ok(editor,'Notepad editor coordinates missing'); const typed=await call('desktop__Act',{observationId:observe.structuredContent.observationId,tool:'Type',arguments:{text:marker,loc:[Number(editor[1]),Number(editor[2])]},includeScreenshot:false});
 assert.equal(typed.structuredContent?.actionCompleted,true);
 console.log('DESKTOP_TYPE=PASS');
 observe=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
 const fg=snapshotText(observe);
 assert.ok(fg.includes('Focused Window:')&&fg.includes('Opened Windows:')); assert.match(fg.slice(fg.indexOf('Focused Window:'),fg.indexOf('Opened Windows:')),/Process:\s*notepad\.exe/i);
 const saved=await call('desktop__Act',{observationId:observe.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'ctrl+s'},includeScreenshot:false});
 assert.equal(saved.structuredContent?.actionCompleted,true);
 await new Promise(resolve=>setTimeout(resolve,300));
 const contents=await fs.readFile(scratch,'utf8');
 assert.ok(contents.includes(marker),'Typed marker missing from scratch file');
 console.log('DESKTOP_SHORTCUT_SAVE=PASS VERIFIED_SCRATCH=PASS');
 observe=await call('desktop__Observe',{use_vision:false,use_ui_tree:false});
 const close=await call('desktop__Act',{observationId:observe.structuredContent.observationId,tool:'Shortcut',arguments:{shortcut:'alt+f4'},includeScreenshot:false});
 assert.equal(close.structuredContent?.actionCompleted,true);
 console.log('DESKTOP_NOTEPAD_CLOSE=PASS');
 console.log('DESKTOP_LIVE_E2E=PASS');
}finally{
 try{await call('gateway_desktop_release');}catch{}
 try{await call('remote__Finish');}catch{}
 if(!created)console.log('DESKTOP_LAUNCH_NOT_COMPLETED');
}
