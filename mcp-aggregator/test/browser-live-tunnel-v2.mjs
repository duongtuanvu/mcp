// Real browser tool smoke test through isolated MCP V2 Gateway. No production browser/profile access.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const ROOT='D:\\mcp-all-in-one-v2';
const PORT=31877;
const TEST_PORT=31989;
const html='<!doctype html><html lang="en"><head><title>V2 Browser Isolation Test</title></head><body><h1>V2 Browser Isolation Test</h1><label for="entry">Test Input</label><input id="entry" aria-label="Test Input"/><button id="check">Run Check</button><p id="result" role="status">Not run</p><script>document.getElementById("check").addEventListener("click",()=>{document.getElementById("result").textContent=document.getElementById("entry").value==="V2 Browser OK"?"PASS: V2 Browser OK":"FAIL";});</script></body></html>';
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(html);});
const key=(await fs.readFile(path.join(ROOT,'mcp-gateway/secrets/gateway-token'),'utf8')).trim();
let sid='',number=0;
async function rpc(method,params){
 const response=await fetch('https://pc-f40a4d63fde54498a9d60262fa1ee9dd.linhsumi.io.vn/mcp',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json',accept:'application/json, text/event-stream',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++number,method,params}),signal:AbortSignal.timeout(45000)});
 if(!response.ok)throw Error('MCP HTTP '+response.status+' '+method);
 sid=response.headers.get('mcp-session-id')||sid;
 const obj=await response.json();
 if(obj.error)throw Error('MCP RPC '+method+': '+obj.error.message);
 if(obj.result?.isError)throw Error('MCP tool error: '+obj.result.content?.filter(c=>c.type==='text').map(c=>c.text).join('').slice(0,500));
 return obj.result;
}
async function call(name,args){const x=await rpc('tools/call',{name,arguments:args});return x.structuredContent??JSON.parse(x.content.find(c=>c.type==='text').text);}
await new Promise((resolve,reject)=>server.once('error',reject).listen(TEST_PORT,'127.0.0.1',resolve));
let tab;
try {
 await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'v2-browser-live-test',version:'1'}});
 const tools=(await rpc('tools/list',{})).tools.map(t=>t.name);
 assert.ok(tools.includes('browser__Open')&&tools.includes('browser__Act')&&tools.includes('desktop__Observe'));
 console.log('V2_BROWSER_EXPOSED=TRUE TOTAL_TOOLS='+tools.length);
 const opened=await call('browser__Open',{url:'http://127.0.0.1:'+TEST_PORT+'/'});
 tab=opened.tabId;
 assert.equal(opened.title,'V2 Browser Isolation Test');
 assert.match(opened.aria,/Run Check/);
 console.log('BROWSER_OPEN=PASS BROWSER_PROFILE=V2');
 let result=await call('browser__Act',{observationId:opened.observationId,action:'fill',role:'textbox',name:'Test Input',value:'V2 Browser OK'});
 assert.equal(result.actionCompleted,true);
 result=await call('browser__Act',{observationId:result.observationId,action:'click',role:'button',name:'Run Check'});
 assert.equal(result.actionCompleted,true);
 const observed=await rpc('tools/call',{name:'browser__Observe',arguments:{tabId:tab,includeScreenshot:true}});
 const state=observed.structuredContent;
 assert.match(state.aria,/PASS: V2 Browser OK/);
 const image=observed.content?.find(x=>x.type==='image');
 assert.ok(image?.data?.length>1000);
 console.log('BROWSER_FILL=PASS BROWSER_CLICK=PASS BROWSER_OBSERVE=PASS BROWSER_SCREENSHOT=PASS');
 const closed=await call('browser__Act',{observationId:state.observationId,action:'close'});
 assert.equal(closed.closedTabId,tab);
 tab=null;
 console.log('BROWSER_CLOSE=PASS');
 console.log('BROWSER_LIVE_E2E=PASS');
}finally{
 if(tab){try{const s=await call('browser__Observe',{tabId:tab});await call('browser__Act',{observationId:s.observationId,action:'close'});}catch{}}
 try{await call('remote__Finish',{});}catch{}
 await new Promise(resolve=>server.close(resolve));
}
