#!/usr/bin/env node
// V2 Control Center - per-PC local dashboard; NEVER expose this port through Cloudflare.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {oauthStatus} from '../../mcp-gateway/oauth.mjs';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const portText=process.env.MCP_DASHBOARD_PORT||'8888';
const PORT=Number(portText);
if(!/^\d+$/.test(portText)||!Number.isInteger(PORT)||PORT<1024||PORT>65535)
  throw Error('Invalid MCP_DASHBOARD_PORT');
const infoPath=path.join(root,'extensions','provision','device-info.json');
const secretPath=path.join(root,'extensions','secrets','oauth-passphrase');
const csrf=randomBytes(32).toString('base64url');
const security={
  'cache-control':'no-store','x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer','x-frame-options':'DENY',
  'cross-origin-resource-policy':'same-origin',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};
const publicFiles=new Map([
  ['/style.css',{name:'style.css',type:'text/css; charset=utf-8'}],
  ['/app.js',{name:'app.js',type:'text/javascript; charset=utf-8'}]
]);
const allowedHost=h=>h===`localhost:${PORT}`||h===`127.0.0.1:${PORT}`;
function json(res,status,data){res.writeHead(status,{...security,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
async function info(){try{return JSON.parse(await fs.readFile(infoPath,'utf8'));}catch(e){if(e.code==='ENOENT')return {};throw e;}}
const server=http.createServer(async(req,res)=>{
  if(!allowedHost(req.headers.host)){json(res,403,{error:'invalid_host'});return;}
  try{
    const requestUrl=new URL(req.url||'/',`http://localhost:${PORT}`);
    const pathname=requestUrl.pathname;
    if(req.method==='GET'&&pathname==='/'){
      const page=await fs.readFile(path.join(dir,'index.html'),'utf8');
      res.writeHead(200,{...security,'content-type':'text/html; charset=utf-8'});
      res.end(page.replace('__DASHBOARD_CSRF__',csrf));return;
    }
    const asset=publicFiles.get(pathname);
    if(req.method==='GET'&&asset){
      res.writeHead(200,{...security,'content-type':asset.type});
      res.end(await fs.readFile(path.join(dir,asset.name)));return;
    }
    if(req.method==='GET'&&pathname==='/api/health'){
      json(res,200,{ready:true,oauth:oauthStatus().enabled});return;
    }
    if(req.method==='GET'&&pathname==='/api/config'){
      const device=await info();
      json(res,200,{
        deviceId:device.deviceId||null,hostname:device.hostname||null,
        mcpUrl:device.mcpUrl||null,gatewayPort:device.gatewayPort||null,
        dashboardPort:PORT,oauth:oauthStatus().enabled
      });return;
    }
    if(req.method==='POST'&&pathname==='/api/reveal'){
      if(req.headers.origin!==`http://localhost:${PORT}`&&req.headers.origin!==`http://127.0.0.1:${PORT}`){
        json(res,403,{error:'invalid_origin'});return;
      }
      if(req.headers['x-dashboard-key']!==csrf){json(res,403,{error:'forbidden'});return;}
      const secret=(await fs.readFile(secretPath,'utf8')).trim();
      json(res,200,{passphrase:secret});return;
    }
    json(res,404,{error:'not_found'});
  }catch(error){
    if(error.code==='ENOENT'){json(res,404,{error:'not_found_or_unprovisioned'});return;}
    console.error('[dashboard]',String(error.message||error).slice(0,120));
    json(res,500,{error:'internal_error'});
  }
});
server.listen(PORT,'127.0.0.1',()=>console.log(`[DASHBOARD] http://localhost:${PORT}`));
