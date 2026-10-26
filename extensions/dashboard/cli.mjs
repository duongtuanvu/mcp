#!/usr/bin/env node
import http from 'node:http';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const dir=path.dirname(fileURLToPath(import.meta.url));
const portText=process.env.MCP_DASHBOARD_PORT||'8888';
const PORT=Number(portText);
if(!/^\d+$/.test(portText)||!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw Error('Invalid MCP_DASHBOARD_PORT');
const health=()=>new Promise(resolve=>{
  const req=http.get(`http://127.0.0.1:${PORT}/api/health`,{timeout:800},res=>{
    res.resume();
    resolve(res.statusCode===200);
  });
  req.on('error',()=>resolve(false));
  req.on('timeout',()=>{req.destroy();resolve(false);});
});
if(process.argv[2]!=='start')throw Error('Usage: node extensions/dashboard/cli.mjs start');
if(!await health()){
  const child=spawn(process.execPath,[path.join(dir,'server.mjs')],{
    cwd:path.resolve(dir,'../..'),detached:true,windowsHide:true,stdio:'ignore'
  });
  child.unref();
  for(let n=0;n<24&&!await health();n++)await new Promise(r=>setTimeout(r,150));
  if(!await health())throw Error(`Dashboard did not start; port ${PORT} may already be in use`);
}
console.log(`[READY] http://localhost:${PORT}`);
