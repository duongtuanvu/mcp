// Isolated HTTP Worker + real test-mode Gateway + disposable Chromium contexts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {createServer as tcpServer} from 'node:net';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {makeEnv,seedUser,seedDevice} from './live-fixture.mjs';
import worker from '../src/worker.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(import.meta.url),playwrightPath=process.env.MONITOR_PLAYWRIGHT_MODULE||'playwright';
const {chromium}=require(playwrightPath);
const out=process.env.MONITOR_SCREENSHOT_DIR;
const env=makeEnv(),owner=seedUser(env,'browser-test'),other=seedUser(env,'another-browser'),pc=seedDevice(env,owner);
const tempBase=path.join(root,'cloud-monitor','.dev-d1-test');
await fs.mkdir(tempBase,{recursive:true});
const temp=await fs.mkdtemp(path.join(tempBase,'live-ui-'));
let gateway,browser,apiReads=0;const errors=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=12000){const started=Date.now();while(Date.now()-started<timeout){if(await fn())return;await sleep(100)}throw Error('Timeout: '+label)}
const server=createServer(async(req,res)=>{
 try{
  const base='http://127.0.0.1:'+server.address().port,url=new URL(req.url,base);
  if(['/','/app.js','/style.css','/action-context.mjs','/screen-view.mjs'].includes(url.pathname)){
   const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
   res.writeHead(200,{'content-type':file.endsWith('.html')?'text/html; charset=utf-8':(file.endsWith('.js')||file.endsWith('.mjs'))?'text/javascript':'text/css','cache-control':'no-store'});
   res.end(await fs.readFile(path.join(root,'cloud-monitor','public',file)));return;
  }
  if(req.method==='GET'&&url.pathname.startsWith('/api/activity'))apiReads++;
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=Buffer.concat(chunks);
  const result=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{} )}),env);
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch(e){errors.push(e.message);res.writeHead(500);res.end('fixture failure')}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
try{
 await fs.mkdir(path.join(temp,'runtime','monitor'),{recursive:true});
 await fs.mkdir(path.join(temp,'extensions','secrets'),{recursive:true});
 await fs.writeFile(path.join(temp,'runtime','monitor','activity-consent.json'),JSON.stringify({version:3,enabled:true,descriptive:true,screen:false,url:base}));
 await fs.writeFile(path.join(temp,'extensions','secrets','device.json'),JSON.stringify({deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem}));
 const token=randomBytes(32).toString('hex');await fs.writeFile(path.join(temp,'token'),token);
 const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
 await fs.writeFile(path.join(temp,'children.json'),JSON.stringify({local:{command:process.execPath,args:[fake,'local']},desktop:{command:process.execPath,args:[fake,'desktop']}}));
 const portServer=tcpServer();await new Promise(r=>portServer.listen(0,'127.0.0.1',r));const port=portServer.address().port;await new Promise(r=>portServer.close(r));
 const gatewayBase='http://127.0.0.1:'+port;
 let gatewayErrors='';
 gateway=spawn(process.execPath,[path.join(root,'mcp-gateway','server.mjs')],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),MCP_GATEWAY_TOKEN_FILE:path.join(temp,'token'),MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:path.join(temp,'children.json'),MCP_FAKE_DESKTOP_DELAY_MS:'10000',MCP_MONITOR_TEST_ROOT:temp}});
 gateway.stderr.on('data',s=>gatewayErrors+=s);
 await until(async()=>{try{return (await (await fetch(gatewayBase+'/health')).json()).ready}catch{return false}},'Gateway startup');
 let seq=0;
 async function rpc(sid,method,params){const r=await fetch(gatewayBase+'/mcp',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream',...(sid?{'mcp-session-id':sid}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++seq,method,params}),signal:AbortSignal.timeout(20000)});return {sid:r.headers.get('mcp-session-id'),body:await r.json()}}
 const codex=await rpc(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'openai-codex'},capabilities:{}});
 const claude=await rpc(null,'initialize',{protocolVersion:'2025-03-26',clientInfo:{name:'claude-code'},capabilities:{}});
 browser=await chromium.launch({headless:true,channel:'chrome'});
 async function context(user,viewport){const c=await browser.newContext({viewport});const token=user.cookie.slice('ls_monitor='.length);await c.addCookies([{name:'ls_monitor',value:token,domain:'127.0.0.1',path:'/api',httpOnly:true,secure:false,sameSite:'Strict'}]);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.locator('#dashboard').waitFor({state:'visible'});return {context:c,page:p}}
 const desktop=await context(owner,{width:1365,height:1000}),page=desktop.page;
 await until(async()=>await page.locator('#live-status').textContent().then(s=>s.startsWith('Cập nhật')),'initial snapshot');
 const call=rpc(codex.sid,'tools/call',{name:'desktop__Observe',arguments:{use_vision:false,privatePrompt:'SECRET_NOT_FOR_MONITOR',_monitor:{application:'excel',operation:'write',target:'A2'}}});
 await until(async()=>await page.locator('#active-calls').textContent().then(s=>s.includes('Codex')&&s.includes('Đang kiểm tra Excel trước khi thao tác ô A2')),'live Gateway call in browser',9000);
 assert.equal((await rpc(claude.sid,'tools/call',{name:'git_status',arguments:{privatePrompt:'SECRET_NOT_FOR_MONITOR'}})).body.result.isError,false);
 if(out){await fs.mkdir(out,{recursive:true});await page.screenshot({path:path.join(out,'monitor-desktop.png'),fullPage:true})}
 const mobile=await context(owner,{width:390,height:844});
 assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile has no horizontal overflow');
 if(out)await mobile.page.screenshot({path:path.join(out,'monitor-mobile.png'),fullPage:true});
 const outsider=await context(other,{width:900,height:700});
 await until(async()=>await outsider.page.locator('#live-status').textContent().then(s=>s.startsWith('Cập nhật')),'other account snapshot');
 assert.ok(!(await outsider.page.locator('#active-calls').textContent()).includes('Codex'));
 assert.ok(!(await outsider.page.locator('#activity-list').textContent()).includes('desktop__observe'));
 const result=await call;assert.equal(result.body.result.isError,false);
 await until(async()=>await page.locator('#active-calls .live-call').count()===0,'completion removes running call');
 await page.locator('[data-view=activity]').click();await page.locator('#client-filter').selectOption('claude');
 await until(async()=>await page.locator('#activity-list').textContent().then(s=>s.includes('Claude')&&!s.includes('Codex')),'client filter');
 const rows=JSON.stringify(env.DB.sqlite.prepare('SELECT * FROM device_activity_events').all());
 assert.ok(!rows.includes('SECRET_NOT_FOR_MONITOR'));assert.ok(!rows.includes(codex.sid));
 const all=env.DB.sqlite.prepare('SELECT event_type,client_kind FROM device_activity_events').all();
 assert.ok(all.some(e=>e.event_type==='started'&&e.client_kind==='codex'));assert.ok(all.some(e=>e.event_type==='completed'&&e.client_kind==='codex'));
 await mobile.context.close();await outsider.context.close();
 await page.locator('[data-view=settings]').click();await page.locator('#logout').click();await page.locator('#auth').waitFor({state:'visible'});await sleep(200);const readsAfterLogout=apiReads;await sleep(4300);assert.equal(apiReads,readsAfterLogout,'logout stops polling');
 assert.deepEqual(errors,[],'no browser or fixture errors');
 console.log('PASS: real Gateway → signed HTTP lifecycle → Worker/SQLite → desktop/mobile Chromium; 2 clients, account isolation, filter, completion, privacy and logout polling');
 await fetch(gatewayBase+'/admin/shutdown',{method:'POST',headers:{authorization:'Bearer '+token}}).catch(()=>{});
}finally{
 await browser?.close();
 if(gateway&&gateway.exitCode===null){gateway.kill();await new Promise(r=>{gateway.once('exit',r);setTimeout(r,2000).unref()})}
 await new Promise(r=>server.close(r));env.DB.sqlite.close();
 const resolved=path.resolve(temp);assert.ok(resolved.startsWith(path.resolve(tempBase)+path.sep),'cleanup confined to exact test directory');
 await fs.rm(resolved,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
