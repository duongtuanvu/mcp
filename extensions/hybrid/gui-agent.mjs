// Interactive Windows user session only: expose Desktop/Browser tools over authenticated loopback.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {isGuiTool,GUI_STATE} from '../../mcp-gateway/gui-bridge.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
if(process.platform!=='win32'&&process.env.MCP_V2_HYBRID_TEST_MODE!=='1')throw Error('Windows GUI agent requires Windows');
if(process.env.MCP_V2_HYBRID_CORE==='1')throw Error('GUI agent cannot run under system Core');
const key=randomBytes(32).toString('hex');
const log=msg=>console.error('[v2-gui]',msg);
let child,seq=0,ready=false;
const pending=new Map();
function rpc(method,params,timeoutMs=90000){
  if(!child||child.exitCode!==null)throw Error('GUI Aggregator not running');
  const id=++seq;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('GUI timeout: '+method));},timeoutMs);
    pending.set(id,{resolve,reject,timer});
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',err=>{
      if(err){clearTimeout(timer);pending.delete(id);reject(err);}
    });
  });
}
async function initialize(){
  child=spawn(process.execPath,[path.join(ROOT,'mcp-aggregator','server.mjs')],{
    cwd:ROOT,windowsHide:true,stdio:['pipe','pipe','pipe'],
    env:{...process.env,MCP_V2_HYBRID_GUI:'1',MCP_V2_HYBRID_CORE:'0'}
  });
  child.stderr.on('data',c=>log(c.toString('utf8').slice(0,1000)));
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
    let msg;try{msg=JSON.parse(line);}catch{return;}
    const p=pending.get(msg.id);if(!p)return;
    pending.delete(msg.id);clearTimeout(p.timer);
    if(msg.error)p.reject(Error(msg.error.message||'GUI RPC error'));
    else p.resolve(msg.result);
  });
  child.on('exit',()=>{ready=false;for(const [,p]of pending){clearTimeout(p.timer);p.reject(Error('GUI aggregator stopped'));}pending.clear();});
  await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'mcp-v2-interactive-agent',version:'1.0'}},120000);
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  const list=await rpc('tools/list',{},90000);
  if(!list?.tools?.some(t=>isGuiTool(t.name)))throw Error('Interactive GUI tools failed initialization');
  ready=true;log('GUI tools ready: '+list.tools.filter(t=>isGuiTool(t.name)).length);
}
function respond(res,status,data){
 res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(JSON.stringify(data));
}
const server=http.createServer(async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'&&req.socket.remoteAddress!=='::ffff:127.0.0.1')
    return respond(res,403,{error:'loopback_only'});
  if(req.method!=='POST'||!['/tools','/call'].includes(req.url))
    return respond(res,404,{error:'not_found'});
  if(req.headers.authorization!=='Bearer '+key)return respond(res,401,{error:'unauthorized'});
  if(!ready)return respond(res,503,{error:'desktop_not_ready'});
  let browserTool=false;
  try{
    let body='';
    for await(const chunk of req){body+=chunk;if(body.length>1024*1024)throw Error('Payload too large');}
    const data=JSON.parse(body);
    if(req.url==='/tools'){
      const list=await rpc('tools/list',{},15000);
      return respond(res,200,{tools:list.tools.filter(t=>isGuiTool(t.name))});
    }
    if(!isGuiTool(data.name)||!data.arguments||typeof data.arguments!=='object'||Array.isArray(data.arguments))
      return respond(res,400,{error:'invalid_gui_tool'});
    browserTool=data.name.startsWith('browser__');
    const result=await rpc('tools/call',{name:data.name,arguments:data.arguments},120000);
    return respond(res,200,result);
  }catch(e){
    log(e.message);
    if(browserTool){
      const message=String(e.message||'Browser operation failed').slice(0,900);
      return respond(res,200,{content:[{type:'text',text:'BROWSER_OPERATION_ERROR: '+message}],
        structuredContent:{error:'browser_operation_failed',message},isError:true});
    }
    // Tool failures are not proof the GUI Agent itself is offline.
    const message=String(e.message||'Desktop operation failed').slice(0,450);
    return respond(res,200,{content:[{type:'text',text:'DESKTOP_OPERATION_ERROR: '+message}],
      structuredContent:{error:'desktop_operation_failed',message},isError:true});
  }
});
function protectGuiState(file,isDir=false){
  if(process.platform!=='win32')return;
  const who=spawnSync('whoami',['/user'],{encoding:'utf8',windowsHide:true});
  const sid=who.stdout?.match(/S-1-[0-9]+(?:-[0-9]+)+/)?.[0];
  if(who.status!==0||!sid)throw Error('Cannot determine interactive user SID');
  const allow=isDir?':(OI)(CI)F':':F';
  const result=spawnSync('icacls.exe',[file,'/inheritance:r','/grant:r','*'+sid+allow,'*S-1-5-18'+allow,'*S-1-5-19'+allow],{encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw Error('Unable to protect GUI Agent credentials via NTFS ACL');
}
async function publish(){
  await fs.mkdir(path.dirname(GUI_STATE),{recursive:true});
  protectGuiState(path.dirname(GUI_STATE),true);
  const state={pid:process.pid,port:server.address().port,secret:key,startedAt:new Date().toISOString()};
  const temp=GUI_STATE+'.tmp-'+process.pid;
  await fs.writeFile(temp,JSON.stringify(state)+'\n',{mode:0o600,flag:'wx'});
  await fs.rename(temp,GUI_STATE);
  protectGuiState(GUI_STATE);
}
let closing=false;
async function stop(){
 if(closing)return;closing=true;
 server.close();try{child?.kill('SIGTERM');}catch{}
 try{const s=JSON.parse(await fs.readFile(GUI_STATE,'utf8'));if(s.pid===process.pid)await fs.unlink(GUI_STATE);}catch{}
 process.exit(0);
}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
await initialize();
await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
await publish();log('Registered authenticated loopback GUI endpoint');
