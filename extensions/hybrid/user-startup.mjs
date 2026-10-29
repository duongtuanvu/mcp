// Per-installation user logon launcher. Never changes Core services or AI-client config.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
if(root.toLowerCase()==='d:\\mcp')throw Error('Original MCP is protected');
let port=8888;
try{const config=JSON.parse(await fs.readFile(path.join(root,'runtime/hybrid/user-startup.json'),'utf8'));if(!Number.isInteger(config.dashboardPort)||config.dashboardPort<1024||config.dashboardPort>65535)throw Error('Invalid user startup port');port=config.dashboardPort}catch(e){if(e.code!=='ENOENT')throw e}
function launch(relative,args=[],extra={}){const child=spawn(process.execPath,[path.join(root,relative),...args],{cwd:root,env:{...process.env,MCP_V2_HYBRID_CORE:'0',...extra},detached:true,windowsHide:true,stdio:'ignore'});child.once('error',()=>{});child.unref()}
async function guiReady(){try{const state=JSON.parse(await fs.readFile(path.join(root,'runtime/gui-agent/gui-agent.json'),'utf8'));if(!Number.isInteger(state.port)||state.port<1024||state.port>65535||typeof state.secret!=='string'||!/^[a-f0-9]{64}$/.test(state.secret))return false;const r=await fetch('http://127.0.0.1:'+state.port+'/tools',{method:'POST',headers:{authorization:'Bearer '+state.secret,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)});if(!r.ok)return false;return (await r.json()).tools?.some(t=>/^(desktop__|browser__|remote__)/.test(t.name))===true}catch{return false}}
if(!await guiReady())launch('extensions/hybrid/gui-agent.mjs');
launch('extensions/dashboard/cli.mjs',['start'],{MCP_DASHBOARD_PORT:String(port)});
// Live screen is temporarily disabled. Keep implementation for future re-enable.
if(process.env.LINSUMI_ENABLE_SCREEN_LIVE==='1')launch('cloud-monitor/client/screen-agent.mjs');
let v4Enabled=process.env.LINSUMI_V4_AGENT==='1';
try{const v4=JSON.parse(await fs.readFile(path.join(root,'runtime/v4-agent/config.json'),'utf8'));v4Enabled=v4.enabled===true}catch(e){if(e.code!=='ENOENT')throw e}
if(v4Enabled)launch('extensions/hybrid/v4-pc-agent.mjs');
