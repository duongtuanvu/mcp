import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../server.mjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fixture=async()=>{
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const url=`http://127.0.0.1:${port}`;
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-v2-dashboard-'));
  const dash=path.join(root,'extensions','dashboard');
  await fs.mkdir(dash,{recursive:true});
  await fs.mkdir(path.join(root,'extensions','provision'),{recursive:true});
  await fs.mkdir(path.join(root,'extensions','secrets'),{recursive:true});
  await fs.mkdir(path.join(root,'mcp-gateway'),{recursive:true});
  await fs.copyFile(source,path.join(dash,'server.mjs'));
  for(const name of ['index.html','app.js','style.css'])await fs.copyFile(path.join(path.dirname(source),name),path.join(dash,name));
  await fs.writeFile(path.join(root,'mcp-gateway','oauth.mjs'),"export const oauthStatus=()=>({enabled:true});\n");
  await fs.writeFile(path.join(root,'extensions','provision','device-info.json'),JSON.stringify({hostname:'pc-test.linhsumi.io.vn',mcpUrl:'https://pc-test.linhsumi.io.vn/mcp'}));
  await fs.writeFile(path.join(root,'extensions','secrets','oauth-passphrase'),'local-test-passphrase\n');
  const proc=spawn(process.execPath,[path.join(dash,'server.mjs')],{cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,MCP_DASHBOARD_PORT:String(port)}});
  for(let i=0;i<40;i++){
    if(proc.exitCode!==null)break;
    try{
      const r=await fetch(url+'/api/health',{signal:AbortSignal.timeout(200)});
      if(r.ok)return {root,proc,url,port};
    }catch{}
    await sleep(80);
  }
  proc.kill();await fs.rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
  throw Error('Isolated Dashboard fixture did not start');
};
const stop=async f=>{
  f.proc.kill();
  await Promise.race([new Promise(resolve=>f.proc.once('close',resolve)),sleep(1800)]);
  // Windows may retain file handles briefly after the child process exits.
  await fs.rm(f.root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
};
const getHostStatus=port=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path:'/api/health',headers:{Host:'malicious.example'}},res=>{res.resume();resolve(res.statusCode);});
  req.once('error',reject);req.end();
});
test('Dashboard: local URL, OAuth secret protection, origin/CSRF, invalid host',async()=>{
  const f=await fixture();
  const {url,port}=f;
  try{
    const health=await fetch(url+'/api/health');assert.equal(health.status,200);
    const page=await fetch(url+'/');assert.equal(page.status,200);
    const html=await page.text();
    const config=await fetch(url+'/api/config');assert.equal(config.status,200);
    assert.equal((await config.json()).mcpUrl,'https://pc-test.linhsumi.io.vn/mcp');
    assert.ok(html.includes('id="mcp-url"'));
    for(const asset of ['app.js','style.css'])assert.equal((await fetch(url+'/'+asset)).status,200);
    assert.ok(!html.includes('local-test-passphrase'));
    assert.ok(page.headers.get('content-security-policy').includes("default-src 'none'"));
    const csrf=html.match(/name="dashboard-key" content="([A-Za-z0-9_-]+)"/)?.[1];
    assert.ok(csrf?.length>20);
    assert.equal(await getHostStatus(port),403);
    assert.equal((await fetch(url+'/api/reveal',{method:'POST',headers:{Origin:`http://localhost:${port}`}})).status,403);
    assert.equal((await fetch(url+'/api/reveal',{method:'POST',headers:{Origin:'https://malicious.example','x-dashboard-key':csrf}})).status,403);
    const allowed=await fetch(url+'/api/reveal',{method:'POST',headers:{Origin:`http://localhost:${port}`,'x-dashboard-key':csrf}});
    assert.equal(allowed.status,200);
    assert.equal((await allowed.json()).passphrase,'local-test-passphrase');
    assert.equal((await fetch(url+'/other')).status,404);
  }finally{await stop(f);}
});
test('Dashboard: missing OAuth passphrase safely reports not found',async()=>{
  const f=await fixture();
  const {url,port}=f;
  try{
    await fs.rm(path.join(f.root,'extensions','secrets','oauth-passphrase'));
    const page=await fetch(url+'/');
    const html=await page.text(),csrf=html.match(/name="dashboard-key" content="([A-Za-z0-9_-]+)"/)?.[1];
    const response=await fetch(url+'/api/reveal',{method:'POST',headers:{Origin:`http://localhost:${port}`,'x-dashboard-key':csrf}});
    assert.equal(response.status,404);
    assert.ok(!(await response.text()).includes('local-test-passphrase'));
  }finally{await stop(f);}
});
