import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
const BASE=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function availablePort(){const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(r=>server.close(r));return port;}

test('HTTPS Host whitelist accepts configured public hostname only; still requires bearer',async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-https-host-'));
  const root=path.join(temp,'mcp'),port=await availablePort();
  let proc;
  try{
    await fs.cp(BASE,root,{recursive:true,filter:src=>!/node_modules|gateway-audit\.jsonl|tunnel\.pid\.json/.test(src)});
    await fs.mkdir(path.join(root,'https-tunnel'),{recursive:true});
    await fs.writeFile(path.join(root,'https-tunnel','settings.json'),JSON.stringify({active:'cloudflare',providers:{cloudflare:{hostname:'mcp.example.com'}}}));
    const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
    const cfg=path.join(temp,'children.json');
    await fs.writeFile(cfg,JSON.stringify({local:{command:process.execPath,args:[fake,'local']}}));
    const tok=path.join(temp,'token');
    const env={...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),MCP_GATEWAY_TOKEN_FILE:tok,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:cfg};
    proc=spawn(process.execPath,[path.join(root,'mcp-gateway','server.mjs')],{env,stdio:['ignore','pipe','pipe']});
    let stderr='';proc.stderr.on('data',x=>stderr+=x.toString());
    const url=`http://127.0.0.1:${port}`;
    let ready=false;
    for(let i=0;i<70;i++){try{const res=await fetch(url+'/health');if(res.ok){ready=true;break;}}catch{}await sleep(100);}
    assert.ok(ready,stderr);
    const token=(await fs.readFile(tok,'utf8')).trim();
    const packet={jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}}};
    function req(host,authorization,origin){
      return new Promise((resolve,reject)=>{
        const body=JSON.stringify(packet);
        const r=http.request({host:'127.0.0.1',port,path:'/mcp',method:'POST',headers:{Host:host,Accept:'application/json, text/event-stream','Content-Type':'application/json',...(authorization?{Authorization:'Bearer '+authorization}:{}),...(origin?{Origin:origin}:{})}},res=>{
          let out='';res.on('data',chunk=>out+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:out}));
        });r.once('error',reject);r.end(body);
      });
    }
    assert.equal((await req('random.other.com',token)).status,403);
    assert.equal((await req('mcp.example.com')).status,401);
    const accepted=await req('mcp.example.com',token);
    assert.equal(accepted.status,200);
    assert.ok(accepted.headers['mcp-session-id']);
    assert.equal(JSON.parse(accepted.body).result.serverInfo.name,'mcp-all-in-one-multi-client');
    assert.equal((await req('mcp.example.com',token,'https://attacker.example')).status,403);
  }finally{if(proc){proc.kill('SIGTERM');await sleep(100);}await fs.rm(temp,{recursive:true,force:true});}
});
