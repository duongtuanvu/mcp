import fs from 'node:fs/promises';
const key=(await fs.readFile('D:\\mcp-all-in-one-v2\\mcp-gateway\\secrets\\gateway-token','utf8')).trim();
let sid='',id=0;
async function rpc(method,params){const r=await fetch('http://127.0.0.1:31878/mcp',{method:'POST',headers:{authorization:'Bearer '+key,accept:'application/json, text/event-stream','content-type':'application/json',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})});sid=r.headers.get('mcp-session-id')||sid;const x=await r.json();if(x.error)throw Error(x.error.message);return x.result;}
await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'V2 desktop UI diagnostics',version:'1'}});
const s=await rpc('tools/call',{name:'desktop__Observe',arguments:{use_vision:false,use_ui_tree:true}});
const t=(s.content||[]).filter(c=>c.type==='text').map(c=>{try{const p=JSON.parse(c.text);return Array.isArray(p)?p.join('\n'):typeof p==='string'?p:c.text}catch{return c.text}}).join('\n');
const lines=t.split('\n');
const fi=lines.findIndex(l=>l.includes('Focused Window:'));
console.log('FOREGROUND_LINES='+lines.slice(fi,fi+9).join(' | ').slice(0,950));
const ui=lines.findIndex(l=>l.includes('UI Tree:'));
console.log('UI_EDIT_PANE_LINES='+lines.slice(ui,ui+140).filter(l=>/edit |pane |document |window |text editor|Notepad|text area/i.test(l)).slice(0,24).join('\n').slice(0,2400));
console.log('UI_TREE_HEAD='+lines.slice(ui,ui+25).join(' | ').slice(0,1700));
await rpc('tools/call',{name:'gateway_desktop_release',arguments:{}});console.log('V2_DESKTOP_DIAGNOSTIC_LEASE_RELEASED=YES');
