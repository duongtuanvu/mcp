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
const pc=deviceIdentity(env),errors=[];let browser,agent,agentTimer,state=null,opened=null,launches=0,captures=0,reads=0;
const store={read:async()=>state&&structuredClone(state),write:async value=>{state=structuredClone(value)}};
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1:'+server.address().port);
 if(['/','/app.js','/style.css','/action-context.mjs','/screen-view.mjs'].includes(url.pathname)){
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1);res.writeHead(200,{'content-type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':'text/javascript','cache-control':'no-store'});res.end(await fs.readFile(path.join(root,'cloud-monitor/public',name)));return;
 }
 if(req.method==='GET'&&/^\/api\/screen\/[a-f0-9-]+\/(?:status|frame)$/.test(url.pathname))reads++;
 const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
 const response=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{})}),env),headers=Object.fromEntries(response.headers);
 if(req.method==='POST'&&response.ok){
  const action=/^\/api\/screen\/[0-9a-f-]+\/(play|stop)$/.exec(url.pathname);
  if(action){let payload={};try{payload=JSON.parse(body.toString()||'{}')}catch{}if(typeof payload.viewerId==='string'&&agent)await agent.handleControl({type:action[1]==='play'?'screen.start':'screen.stop',sessionId:payload.viewerId,viewerId:payload.viewerId})}
 }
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
 await page.locator('#setup-username').fill('browser-owner');await page.locator('#setup-password').fill('Browser-owner-password-1234!');await page.locator('#setup-password-confirm').fill('Browser-owner-password-1234!');await page.locator('#setup-credentials-form button').click();
 await page.locator('#dashboard').waitFor({state:'visible'});assert.ok((await page.locator('#account-label').textContent()).includes('browser-owner'));
 await page.locator('[data-view=settings]').click();assert.equal(await page.locator('.connections-panel').isVisible(),true);await page.getByRole('button',{name:'Hiện token',exact:true}).click();await until(async()=>await page.locator('.mcp-token').textContent()===state.mcpToken,'token reveal');await page.getByRole('button',{name:'Ẩn token',exact:true}).click();assert.ok(!(await page.content()).includes(state.mcpToken));
 assert.equal(await page.locator('.connection-guide').isVisible(),true);
 for(const platform of ['chatgpt','claude','cursor']){await page.locator('#tab-'+platform).click();assert.equal(await page.locator('#panel-'+platform).isVisible(),true);assert.ok(await page.locator('#panel-'+platform+' .visual').count()>=3)}
 assert.equal(JSON.parse(await page.locator('#cursor-config').textContent()).mcpServers['mcp-v2'].url,mcpUrl);await page.locator('#tab-chatgpt').click();
 for(const width of [320,390]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'guide fits mobile '+width)}await page.setViewportSize({width:1365,height:1050});
 if(process.env.MONITOR_SCREENSHOT_DIR){await fs.mkdir(process.env.MONITOR_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.MONITOR_SCREENSHOT_DIR,'monitor-settings-guides.png'),fullPage:true})}
 await page.locator('[data-view=home]').click();
 const jpeg=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=960;c.height=720;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,960,720);g.fillStyle='#14734d';g.fillRect(0,0,960,74);g.fillStyle='#fff';g.font='12px Arial';g.fillText('Book1 · Excel · PC KIEM THU',382,23);g.fillText('File',16,60);g.fillText('Home',62,60);g.fillText('Insert',118,60);g.fillText('Page Layout',170,60);g.fillText('Formulas',265,60);g.fillText('Data',345,60);g.fillText('Review',394,60);g.fillText('View',456,60);
  g.fillStyle='#f8faf9';g.fillRect(0,74,960,93);g.fillStyle='#d5ded8';for(let x=68;x<920;x+=128)g.fillRect(x,86,1,64);g.fillStyle='#31483a';g.font='12px Arial';g.fillText('Paste',14,145);g.fillText('Calibri',85,100);g.fillText('11',196,100);g.font='bold 17px Arial';g.fillText('B  I  U',85,134);g.font='12px Arial';g.fillText('Alignment',300,145);g.fillText('Number',432,145);g.fillText('Conditional Formatting',553,110);g.fillText('Format as Table',715,110);g.fillText('Styles',840,145);
  g.fillStyle='#eff3f0';g.fillRect(0,167,960,27);g.fillStyle='#fff';g.fillRect(5,171,77,19);g.fillRect(160,171,795,19);g.fillStyle='#59665e';g.fillText('A2',13,185);g.fillText('fx',124,185);
  g.fillStyle='#f3f5f4';g.fillRect(0,194,960,24);g.fillRect(0,218,31,448);g.strokeStyle='#e3e8e4';g.lineWidth=1;g.font='11px Arial';g.fillStyle='#67736c';for(let x=31,i=0;x<960;x+=54,i++){g.beginPath();g.moveTo(x,194);g.lineTo(x,666);g.stroke();g.fillText(String.fromCharCode(65+i),x+23,210)}for(let y=218,i=1;y<667;y+=22,i++){g.beginPath();g.moveTo(0,y);g.lineTo(960,y);g.stroke();g.fillText(String(i),10,y+16)}g.strokeStyle='#198151';g.lineWidth=2;g.strokeRect(31,240,54,22);
  g.fillStyle='#eff3f0';g.fillRect(0,666,960,22);g.fillStyle='#fff';g.fillRect(80,666,62,21);g.fillStyle='#198151';g.fillText('Sheet1',94,681);g.fillRect(80,685,62,2);g.fillStyle='#172029';g.fillRect(0,688,960,32);g.fillStyle='#e7edf3';g.fillRect(12,698,6,6);g.fillRect(20,698,6,6);g.fillRect(12,706,6,6);g.fillRect(20,706,6,6);g.fillStyle='#dfe7ed';g.fillRect(42,688,170,32);g.fillStyle='#55616b';g.fillText('Type here to search',53,708);g.fillStyle='#4e8ef6';g.fillRect(260,699,14,14);g.fillStyle='#ffcb4e';g.fillRect(300,699,17,13);g.fillStyle='#4bb66a';g.fillRect(344,698,15,15);g.fillStyle='#e7edf3';g.fillText('SYNTHETIC TEST SCREEN',774,708);return c.toDataURL('image/jpeg',.8).split(',')[1];
 });
 agent=createScreenAgent({root:temp,stateStore:store,bootstrap:async()=>({ready:true}),captureDriver:{capture:async()=>{captures++;return {state:'sharing',jpegBase64:jpeg}},close:()=>{}}});
 await agent.tick();await sleep(1200);await agent.tick();assert.equal(captures,0,'Home does not capture before Play');assert.equal(await page.locator('#screen-toggle').getAttribute('aria-label'),'Bắt đầu xem trực tiếp');assert.equal(reads,0,'Home does not poll screen before Play');
 await page.locator('#screen-toggle').click();await sleep(100);await agent.tick();await until(async()=>page.locator('#screen-image').evaluate(img=>!img.hidden&&img.naturalWidth===960),'decoded live image');assert.ok(captures>0);let ticking=false;agentTimer=setInterval(async()=>{if(ticking)return;ticking=true;try{await agent.tick()}finally{ticking=false}},500);
 const callId=randomUUID(),contextHint={application:'excel',operation:'write',target:'A2',verified:false};
 assert.equal((await postLive(env,pc,{protocolVersion:3,callId,toolName:'desktop__type',context:contextHint})).status,201);
 await until(async()=>(await page.locator('#active-calls').textContent()).includes('Đang nhập dữ liệu vào ô A2'),'friendly signed v3 log');

 // Exercise all navigation actions, theme persistence and the reference layout.
 const samples=[['read_source_file','files','read'],['folder_list','files','read'],['desktop__open','excel','open'],['git_status','git','inspect']];
 for(let i=0;i<samples.length;i++){const [toolName,application,operation]=samples[i];assert.equal((await postLive(env,pc,{protocolVersion:3,eventType:'completed',callId:randomUUID(),toolName,outcome:'ok',durationMs:7+i*200,eventTime:Math.floor(Date.now()/1000)-10-i*10,context:{application,operation,target:null,verified:false}})).status,201)}
 await until(async()=>await page.locator('#activity-list .activity-entry').count()>=5,'five real signed fixture events');
 await page.locator('[data-view=ai]').click();assert.equal(await page.locator('#live-section').isVisible(),true);assert.ok((await page.locator('#active-calls').textContent()).includes('Đang nhập dữ liệu vào ô A2'));
 await sleep(300);const hiddenReads=reads;await sleep(1200);assert.equal(reads,hiddenReads,'leaving the screen stops frame polling');
 await page.locator('[data-view=home]').click();assert.equal(await page.locator('#screen-image').isHidden(),true,'return Home stays stopped');await page.locator('#screen-toggle').click();await until(async()=>await page.locator('#screen-image').isVisible(),'Play resumes screen');
 await page.locator('#activity-list .activity-row').first().click();assert.equal(await page.locator('#activity-list .entry-detail').first().isVisible(),true);await page.locator('#refresh-activity').dispatchEvent('click');await sleep(200);assert.equal(await page.locator('#activity-list .activity-row').first().getAttribute('aria-expanded'),'true','refresh preserves expanded row');await page.locator('#activity-list .activity-row').first().click();
 await page.locator('#notice').waitFor({state:'hidden'});
 async function assertRefinedLayout(){
  const layout=await page.evaluate(()=>{
   const panel=document.querySelector('.screen-panel'),style=getComputedStyle(panel),select=document.querySelector('.screen-selector').getBoundingClientRect(),image=document.querySelector('#screen-image').getBoundingClientRect(),full=document.querySelector('#screen-fullscreen').getBoundingClientRect(),time=document.querySelector('.entry-time').getBoundingClientRect(),copy=document.querySelector('.entry-copy').getBoundingClientRect(),more=document.querySelector('.entry-more').getBoundingClientRect();
   return {border:style.borderTopWidth,background:style.backgroundColor,shadow:style.boxShadow,selectAbove:select.bottom<=image.top,fullscreenInside:full.left>=image.left&&full.top>=image.top&&full.right<=image.right&&full.bottom<=image.bottom,timeRight:time.left>=copy.right&&time.right<=more.left};
  });
  assert.deepEqual(layout,{border:'0px',background:'rgba(0, 0, 0, 0)',shadow:'none',selectAbove:true,fullscreenInside:true,timeRight:true});
  assert.match(await page.locator('.entry-date').first().textContent(),/^\d{2}\/\d{2}\/\d{4}$/);assert.equal(await page.locator('.activity-row .entry-more use').first().getAttribute('href'),'#icon-more');
 }
 await assertRefinedLayout();
 if(process.env.MONITOR_SCREENSHOT_DIR){
  const out=process.env.MONITOR_SCREENSHOT_DIR;await fs.mkdir(out,{recursive:true});await page.screenshot({path:path.join(out,'monitor-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await assertRefinedLayout();
  assert.equal(await page.locator('#activity-list .activity-entry:visible').count(),5,'Home displays five real events');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#activity-list .activity-entry')[4].getBoundingClientRect().bottom<=document.querySelector('.bottom-nav').getBoundingClientRect().top-8),true,'fifth event stays above fixed mobile navigation');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(out,'monitor-mobile.png'),fullPage:false});
  for(const width of [360,320,768]){await page.setViewportSize({width,height:844});await assertRefinedLayout();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow at '+width)}
  await page.setViewportSize({width:390,height:844});await page.locator('[data-theme-choice=dark]').click();assert.equal(await page.locator('body').getAttribute('data-theme'),'dark');await page.screenshot({path:path.join(out,'monitor-dark.png'),fullPage:false});await page.reload();await page.locator('#dashboard').waitFor({state:'visible'});assert.equal(await page.locator('body').getAttribute('data-theme'),'dark','theme survives reload');await page.locator('[data-theme-choice=light]').click();assert.equal(await page.locator('#screen-image').isHidden(),true,'reload requires Play');await page.locator('#screen-toggle').click();await until(async()=>await page.locator('#screen-image').isVisible(),'Play after reload');
 }
 await page.setViewportSize({width:390,height:844});
 async function assertLandscapeFullscreen(){
  await until(async()=>page.locator('.screen-panel').evaluate(panel=>{
   const r=panel.getBoundingClientRect();return panel.classList.contains('is-expanded')&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;
  }),'fullscreen covers viewport');
  const view=await page.evaluate(()=>{
   const panel=document.querySelector('.screen-panel'),viewer=document.querySelector('.screen-viewer'),r=viewer.getBoundingClientRect(),canvas=document.querySelector('.screen-canvas'),toolbar=document.querySelector('.screen-toolbar'),full=document.querySelector('#screen-fullscreen');
   return {edgeToEdge:Math.abs(r.left)<2&&Math.abs(r.top)<2&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2,landscape:viewer.offsetWidth>=viewer.offsetHeight,fillsViewer:getComputedStyle(document.querySelector('#screen-image')).objectFit==='fill',selectorOverlay:getComputedStyle(toolbar).position==='absolute'&&toolbar.offsetLeft<80&&toolbar.offsetTop<80,buttonBottomRight:full.offsetLeft+full.offsetWidth<=canvas.clientWidth&&full.offsetTop+full.offsetHeight<=canvas.clientHeight&&full.offsetLeft>canvas.clientWidth-100&&full.offsetTop>canvas.clientHeight-100,scrollLocked:document.body.classList.contains('screen-expanded'),portraitRotated:innerHeight<=innerWidth||getComputedStyle(viewer).transform!=='none'};
  });assert.deepEqual(view,{edgeToEdge:true,landscape:true,fillsViewer:true,selectorOverlay:true,buttonBottomRight:true,scrollLocked:true,portraitRotated:true});
 }
 await page.locator('#screen-fullscreen').click();await assertLandscapeFullscreen();
 if(process.env.MONITOR_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.MONITOR_SCREENSHOT_DIR,'monitor-fullscreen-auto-rotate.png'),fullPage:false});
 await page.setViewportSize({width:844,height:390});await assertLandscapeFullscreen();
 if(process.env.MONITOR_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.MONITOR_SCREENSHOT_DIR,'monitor-fullscreen-landscape.png'),fullPage:false});
 await page.locator('#screen-fullscreen').click();assert.equal(await page.locator('#screen-fullscreen').getAttribute('aria-pressed'),'false');assert.equal(await page.locator('body').evaluate(body=>body.classList.contains('screen-expanded')),false);
 // Safari-style fallback: no element Fullscreen API, portrait stays locked by the OS.
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>Object.defineProperty(document.querySelector('.screen-panel'),'requestFullscreen',{value:undefined,configurable:true}));
 await page.locator('#screen-fullscreen').click();await assertLandscapeFullscreen();assert.equal(await page.evaluate(()=>document.fullscreenElement===null),true);
 await page.keyboard.press('Escape');assert.equal(await page.locator('#screen-fullscreen').getAttribute('aria-pressed'),'false');await page.evaluate(()=>delete document.querySelector('.screen-panel').requestFullscreen);

 await page.locator('#recent-activity').click();assert.equal(await page.locator('body').getAttribute('data-page'),'activity');assert.equal(await page.locator('#activity-filters').getAttribute('open'),'');await page.locator('[data-view=home]').click();

 assert.equal((await postLive(env,pc,{protocolVersion:3,eventType:'completed',callId,toolName:'desktop__type',outcome:'ok',durationMs:1000,context:contextHint})).status,201);
 await until(async()=>(await page.locator('#activity-list').textContent()).includes('chưa xác nhận dữ liệu đích'),'unverified write is honest');
 await page.locator('#screen-toggle').click();await until(async()=>await page.locator('#screen-image').isVisible(),'start before Pause test');
 assert.equal(await page.locator('#screen-toggle').isVisible(),false,'Play hides during Live');await page.locator('#screen-stage').click({position:{x:20,y:20}});assert.equal(await page.locator('#screen-toggle').getAttribute('aria-label'),'Dừng xem trực tiếp');await page.locator('#screen-toggle').click();assert.equal(await page.locator('#screen-image').getAttribute('src'),null,'Pause immediately discards image');
 await sleep(600);const before=captures;await agent.tick();assert.equal(captures,before,'no capture after mobile Pause');const pausedReads=reads;await sleep(1200);assert.equal(reads,pausedReads,'Pause stops screen polling');
 await page.locator('#screen-toggle').click();await until(async()=>await page.locator('#screen-image').isVisible(),'Play resumes after Pause');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});await sleep(200);assert.equal(await page.locator('#screen-image').getAttribute('src'),null,'hidden tab clears image');await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});await sleep(200);assert.equal(await page.locator('#screen-toggle').getAttribute('aria-label'),'Bắt đầu xem trực tiếp','visible tab does not resume automatically');
 await page.locator('#screen-toggle').click();await until(async()=>await page.locator('#screen-image').isVisible(),'Play after tab hide');
 clearInterval(agentTimer);agentTimer=null;await sleep(600);
 consent.enabled=false;await fs.writeFile(consentFile,JSON.stringify(consent));await agent.tick();await until(async()=>await page.locator('#screen-image').isHidden()&&(await page.locator('#screen-status').textContent()).includes('tạm dừng'),'pause clears screen and reports reason');
 const other=seedUser(env,'outsider-ui'),foreign=await context.request.get(base+'/api/screen/'+state.deviceId+'/frame',{headers:{cookie:other.cookie}});assert.equal(foreign.status(),404);
 await page.locator('[data-view=settings]').click();await page.locator('#logout').click();await page.locator('#auth').waitFor({state:'visible'});await sleep(150);const afterLogout=reads;await sleep(1300);assert.equal(reads,afterLogout);assert.equal(await page.locator('#screen-image').getAttribute('src'),null);assert.ok(!(await page.content()).includes(state.mcpToken));
 assert.deepEqual(errors,[]);console.log('PASS: concurrent setup client, preserved MCP clients/Pause, actual Windows DPAPI, one-use browser login, mandatory credentials, retained login, token masking, v3 friendly logs, decoded synthetic screen, explicit Play/Pause, no capture before Play or after Pause, tab hide, five visible mobile logs, owner isolation, mobile layout and logout cleanup');
}finally{
 clearInterval(agentTimer);agent?.stop();await browser?.close();await new Promise(r=>server.close(r));env.DB.sqlite.close();const resolved=path.resolve(temp);assert.ok(resolved.startsWith(path.resolve(tempBase)+path.sep));await fs.rm(resolved,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
