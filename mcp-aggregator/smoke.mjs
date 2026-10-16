// Real MCP protocol smoke test (no mock): initialize both local and desktop children,
// enumerate tools, and exit. Does not require a tunnel key or touch files/desktop.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const configPath=path.join(root,'desktop-mcp','settings.json');
const desktopEnabled=process.platform==='win32' && fs.existsSync(configPath)&&JSON.parse(fs.readFileSync(configPath,'utf8')).enabled;
const proc=spawn(process.execPath,[path.join(root,'mcp-aggregator','server.mjs')],{stdio:['pipe','pipe','pipe']});
let nextId=0,errLog='';const pending=new Map();
proc.on('error',err=>{for(const [,p] of pending)p.reject(err);pending.clear();});
proc.on('exit',(code,signal)=>{for(const [,p] of pending)p.reject(new Error(`Aggregator exited early (${code??signal}). ${errLog.slice(-3000)}`));pending.clear();});
proc.stderr.setEncoding('utf8');proc.stderr.on('data',data=>{errLog+=data;process.stderr.write(data);});
createInterface({input:proc.stdout,crlfDelay:Infinity}).on('line',line=>{
  try{const obj=JSON.parse(line);const item=pending.get(obj.id);if(item){pending.delete(obj.id);if(obj.error)item.reject(new Error(obj.error.message));else item.resolve(obj.result);}}
  catch(error){process.stderr.write(`[SMOKE] Response parsing failed: ${error}\n`);}
});
function request(method,params={}){
  const id=++nextId;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`${method} did not respond within 120 seconds (startup may require Python packages or desktop login)`));},120000);
    pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  });
}
async function run(){
  try{
    await request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'all-in-one-smoke',version:'1.1.0'}});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
    const list=await request('tools/list');
    const names=list.tools.map(tool=>tool.name);
    const desktop=names.filter(name=>name.startsWith('desktop__'));
    const local=names.filter(name=>!name.startsWith('desktop__'));
    if(local.length===0)throw new Error('MCP Local tools are missing.');
    if(desktopEnabled&&desktop.length===0)throw new Error('Windows-MCP was enabled but no desktop tools were returned.');
    console.log(`[PASS] MCP Local tools: ${local.length}`);
    console.log(`[PASS] CursorTouch desktop tools: ${desktop.length}${desktopEnabled?' (required)':' (disabled for this OS/config)'}`);
    console.log(`[PASS] One combined MCP tools/list: ${names.length} tools`);
    console.log(`[INFO] Desktop tool names: ${desktop.join(', ')}`);
    const connections=await request('tools/call',{name:'db_list_connections',arguments:{}});
    if(connections?.isError||!Array.isArray(connections?.content))throw new Error('db_list_connections returned an MCP tool error or invalid content.');
    console.log('[PASS] Read-only db_list_connections tool call through stdio');
    if(desktopEnabled){
      const displays=await request('tools/call',{name:'desktop__DisplayInventory',arguments:{}});
      if(displays?.isError||!Array.isArray(displays?.content))throw new Error('desktop__DisplayInventory returned an MCP tool error or invalid content.');
      console.log('[PASS] Read-only desktop__DisplayInventory tool call through stdio');
    }
  }catch(error){console.error('[FAIL] Real MCP smoke test:',error.message);process.exitCode=1;}
  finally{proc.stdin.end();proc.kill('SIGTERM');}
}
await run();
