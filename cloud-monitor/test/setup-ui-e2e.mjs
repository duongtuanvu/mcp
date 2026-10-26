// Real setup client -> signed HTTP enrollment -> dashboard -> synthetic screen agent.
// Disposable device, database, browser profile and files. Never runs installer/services.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeEnv,deviceIdentity,seedUser,postLive} from './live-fixture.mjs';
import worker from '../src/worker.mjs';
import {ScreenHub} from '../src/screen-hub.mjs';
import {completeMonitorSetup} from '../client/setup-monitor.mjs';
import {createScreenAgent} from '../client/screen-agent.mjs';
import {guardRoot,protectedState} from '../client/protected-state.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),tempBase=path.join(root,'cloud-monitor/.dev-d1-test');
await fs.mkdir(tempBase,{recursive:true});const temp=await fs.mkdtemp(path.join(tempBase,'setup-ui-'));
const env=makeEnv(),hubs=new Map();env.MONITOR_VAULT_KEY=randomBytes(32).toString('base64url');env.SCREEN_HUB={idFromName:id=>id,get:id=>{if(!hubs.has(id))hubs.set(id,new ScreenHub());return hubs.get(id)}};
const pc=deviceIdentity(env),errors=[];let browser,agent,agentTimer,state=null,opened=null,launches=0,captures=0,indicatorAlive=true,reads=0;
const store={read:async()=>state&&structuredClone(state),write:async value=>{state=structuredClone(value)}};
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1:'+server.address().port);
 if(['/','/app.js','/style.css','/action-context.mjs','/screen-view.mjs'].includes(url.pathname)){
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1);res.writeHead(200,{'content-type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':'text/javascript','cache-control':'no-store'});res.end(await fs.readFile(path.join(root,'cloud-monitor/public',name)));return;
 }
 if(req.method==='GET'&&url.pathname.startsWith('/api/screen/'))reads++;
 const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
 const response=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{})}),env),headers=Object.fromEntries(response.headers);
 // Loopback test transport only. The production cookie remains Secure.
 if(headers['set-cookie'])headers['set-cookie']=headers['set-cookie'].replace('; Secure','');
 res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));
}catch(e){errors.push(e.message);res.writeHead(500);res.end('fixture failure')}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){const start=Date.now();while(Date.now()-start<12000){if(await fn())return;await sleep(100)}throw Error('Timeout: '+label)}
try{
 for(const dir of ['extensions/secrets','extensions/provision','mcp-gateway/secrets','cloud-monitor/client'])await fs.mkdir(path.join(temp,dir),{recursive:true});
 await fs.writeFile(path.join(temp,'extensions/secrets/device.json'),JSON.stringify({deviceId:pc.deviceId,publicKey:pc.publicKey,privateKeyPem:pc.privateKeyPem}));
 const mcpUrl='https://pc-'+pc.deviceId.replaceAll('-','')+'.linhsumi.io.vn/mcp';
 await fs.writeFile(path.join(temp,'extensions/provision/device-info.json'),JSON.stringify({mcpUrl}));
 await fs.writeFile(path.join(temp,'mcp-gateway/secrets/clients.json'),JSON.stringify({existing:'a'.repeat(64)}));
 const options={root:temp,baseUrl:base,stateStore:store,launchAgent:()=>launches++,openBrowser:url=>{opened=url}};
 const results=await Promise.all([completeMonitorSetup(options),completeMonitorSetup(options)]);assert.equal(results.filter(x=>x.ready).length,1,'exclusive first setup');
 assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) n FROM users').get().n,1);assert.ok(opened.includes('/#setup='));
 const clients=JSON.parse(await fs.readFile(path.join(temp,'mcp-gateway/secrets/clients.json'),'utf8'));assert.equal(clients.existing,'a'.repeat(64));assert.equal(clients['monitor-user'],createHash('sha256').update(state.mcpToken).digest('hex'));
 const consentFile=path.join(temp,'runtime/monitor/activity-consent.json');let consent=JSON.parse(await fs.readFile(consentFile,'utf8'));assert.equal(consent.screen,true);assert.equal(consent.descriptive,true);
 consent.enabled=false;await fs.writeFile(consentFile,JSON.stringify(consent));await completeMonitorSetup({...options,open:false});assert.equal(JSON.parse(await fs.readFile(consentFile,'utf8')).enabled,false,'rerun preserves Pause');
 consent.enabled=true;await fs.writeFile(consentFile,JSON.stringify(consent));
 for(const denied of ['D:/mcp','D:/MCP-V2-ZIP-TEST-R3'])assert.throws(()=>guardRoot(denied));
 if(process.platform==='win32'){
  await fs.copyFile(path.join(root,'cloud-monitor/client/protected-state.ps1'),path.join(temp,'cloud-monitor/client/protected-state.ps1'));
  const dpapi=protectedState(temp),sample={generatedFixture:randomBytes(32).toString('hex')};await dpapi.write(sample);assert.deepEqual(await dpapi.read(),sample);assert.ok(!(await fs.readFile(path.join(temp,'runtime/monitor/setup-state.dpapi'),'utf8')).includes(sample.generatedFixture));
 }
 const require=createRequire(import.meta.url),{chromium}=require(process.env.MONITOR_PLAYWRIGHT_MODULE||'playwright');browser=await chromium.launch({headless:true,channel:'chrome'});
 const context=await browser.newContext({viewport:{width:1365,height:1050}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(opened);await page.locator('#setup-credentials-panel').waitFor({state:'visible'});assert.equal(new URL(page.url()).hash,'','one-use ticket removed from address bar');
 assert.ok((await page.locator('#setup-connections').textContent()).includes(mcpUrl));assert.ok(!(await page.content()).includes(state.mcpToken));assert.equal(await page.locator('#setup-connections button:disabled').count(),2);
 await page.locator('#setup-username').fill('browser-owner');await page.locator('#setup-password').fill('browser-owner-password-1234');await page.locator('#setup-password-confirm').fill('browser-owner-password-1234');await page.locator('#setup-credentials-form button').click();
 await page.locator('#dashboard').waitFor({state:'visible'});assert.ok((await page.locator('#account-label').textContent()).includes('browser-owner'));
 await page.getByRole('button',{name:'Hiện token',exact:true}).click();await until(async()=>await page.locator('.mcp-token').textContent()===state.mcpToken,'token reveal');await page.getByRole('button',{name:'Ẩn token',exact:true}).click();assert.ok(!(await page.content()).includes(state.mcpToken));
 const jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=960;c.height=540;const g=c.getContext('2d');g.fillStyle='#f5f8ff';g.fillRect(0,0,960,540);g.fillStyle='#2341a5';g.font='28px Arial';g.fillText('EXCEL · PC KIEM THU',48,70);g.strokeStyle='#c8d3e7';g.font='22px Arial';for(let y=110;y<480;y+=60){g.strokeRect(45,y,870,60)}g.fillStyle='#e4f1e9';g.fillRect(45,170,290,60);g.fillStyle='#24563b';g.fillText('A2 · Du lieu mau',60,208);return c.toDataURL('image/jpeg',0.7).split(',')[1]});
 agent=createScreenAgent({root:temp,stateStore:store,bootstrap:async()=>({ready:true}),indicator:{start:async()=>{if(!indicatorAlive)throw Error('indicator_off')},alive:()=>indicatorAlive,close:()=>{}},captureDriver:{capture:async()=>{captures++;return {state:'sharing',jpegBase64:jpeg}},close:()=>{}}});
 await agent.tick();await sleep(1200);await agent.tick();await until(async()=>page.locator('#screen-image').evaluate(img=>!img.hidden&&img.naturalWidth===960),'decoded live image');assert.ok(captures>0);let ticking=false;agentTimer=setInterval(async()=>{if(ticking)return;ticking=true;try{await agent.tick()}finally{ticking=false}},500);
 const callId=randomUUID(),contextHint={application:'excel',operation:'write',target:'A2',verified:false};
 assert.equal((await postLive(env,pc,{protocolVersion:3,callId,toolName:'desktop__type',context:contextHint})).status,201);
 await until(async()=>(await page.locator('#active-calls').textContent()).includes('Đang nhập dữ liệu vào ô A2'),'friendly signed v3 log');
 if(process.env.MONITOR_SCREENSHOT_DIR){await fs.mkdir(process.env.MONITOR_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.MONITOR_SCREENSHOT_DIR,'monitor-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(process.env.MONITOR_SCREENSHOT_DIR,'monitor-mobile.png'),fullPage:true})}
 assert.equal((await postLive(env,pc,{protocolVersion:3,eventType:'completed',callId,toolName:'desktop__type',outcome:'ok',durationMs:1000,context:contextHint})).status,201);
 await until(async()=>(await page.locator('#activity-list').textContent()).includes('chưa xác nhận dữ liệu đích'),'unverified write is honest');
 clearInterval(agentTimer);agentTimer=null;await sleep(600);indicatorAlive=false;const before=captures;await agent.tick();assert.equal(captures,before,'no capture without a visible indicator');indicatorAlive=true;
 consent.enabled=false;await fs.writeFile(consentFile,JSON.stringify(consent));await agent.tick();await until(async()=>await page.locator('#screen-image').isHidden()&&(await page.locator('#screen-status').textContent()).includes('tạm dừng'),'pause clears screen and reports reason');
 const other=seedUser(env,'outsider-ui'),foreign=await context.request.get(base+'/api/screen/'+state.deviceId+'/frame',{headers:{cookie:other.cookie}});assert.equal(foreign.status(),404);
 await page.locator('#logout').click();await page.locator('#auth').waitFor({state:'visible'});await sleep(150);const afterLogout=reads;await sleep(1300);assert.equal(reads,afterLogout);assert.equal(await page.locator('#screen-image').getAttribute('src'),null);assert.ok(!(await page.content()).includes(state.mcpToken));
 assert.deepEqual(errors,[]);console.log('PASS: concurrent setup client, preserved MCP clients/Pause, actual Windows DPAPI, one-use browser login, mandatory credentials, retained login, token masking, v3 friendly logs, decoded synthetic screen, indicator gate, Pause, owner isolation, mobile layout and logout cleanup');
}finally{
 clearInterval(agentTimer);agent?.stop();await browser?.close();await new Promise(r=>server.close(r));env.DB.sqlite.close();const resolved=path.resolve(temp);assert.ok(resolved.startsWith(path.resolve(tempBase)+path.sep));await fs.rm(resolved,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
