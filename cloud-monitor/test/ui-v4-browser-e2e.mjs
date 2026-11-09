// Real Chromium visual/interaction smoke using localhost-only preview backend.
// Run after npm install --no-save playwright && npx playwright install chromium.
// This is NOT Cloudflare production E2E; it validates rendered Login/Dashboard + mock API.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const portServer=createServer();
await new Promise(resolve=>portServer.listen(0,'127.0.0.1',resolve));
const port=portServer.address().port;
await new Promise(resolve=>portServer.close(resolve));
const base='http://127.0.0.1:'+port;
const preview=spawn(process.execPath,[path.join(root,'cloud-monitor/test/local-ui-preview.mjs')],{
  cwd:root,env:{...process.env,LINSUMI_UI_PREVIEW_PORT:String(port)},
  stdio:['ignore','pipe','pipe']
});
let browser,output='',errors=[];
preview.stdout.on('data',d=>{output+=String(d);});
preview.stderr.on('data',d=>{output+=String(d);});
async function ready(){
 for(let i=0;i<120;i++){
  if(preview.exitCode!==null)throw Error('Preview exited '+preview.exitCode+'\n'+output);
  try{if((await fetch(base+'/api/health')).ok)return;}
  catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Preview start timeout: '+output);
}
const check=async(page,label)=>{
 const width=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));
 assert.equal(width.scroll,width.viewport,label+': horizontal page overflow at 375px');
};
try{
 await ready();
 browser=await chromium.launch({headless:true});
 // Public desktop header must keep Login in the top-right and navigation
 // links together, without horizontal scroll.
 const desktopContext=await browser.newContext({viewport:{width:1280,height:800}});
 const desktopPage=await desktopContext.newPage();
 await desktopPage.goto(base,{waitUntil:'domcontentloaded'});
 await desktopPage.locator('#public-landing').waitFor({state:'visible'});
 const header=await desktopPage.locator('.public-topbar').boundingBox();
 const loginBox=await desktopPage.locator('.public-topbar .public-login').boundingBox();
 const navBox=await desktopPage.locator('.public-navigation').boundingBox();
 assert.ok(loginBox.x>navBox.x+navBox.width-2,'desktop Login stays to the right of public menus');
 assert.ok(loginBox.x+loginBox.width<=header.x+header.width+1,'desktop Login fits header');
 assert.ok(Math.abs(loginBox.y-navBox.y)<20,'desktop header uses one row');
 assert.equal(await desktopPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,
   'desktop public Home has no horizontal overflow');
 await desktopPage.locator('.public-topbar .public-navigation').getByRole('button',{name:'Hướng dẫn cài đặt',exact:true}).click();
 await desktopPage.getByRole('heading',{name:'Hướng dẫn cài đặt LinSuMi'}).waitFor();
 await desktopPage.locator('.public-topbar .public-login').click();
 await desktopPage.locator('#auth-screen').waitFor({state:'visible'});
 await desktopContext.close();
 const context=await browser.newContext({viewport:{width:375,height:667},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const page=await context.newPage();
 // Deterministic Web Speech mock: no microphone or third-party STT connection in CI.
 await page.addInitScript(() => {
   // Keep a reference to the real viewer WS, so reconnect can be simulated
   // during dictation without network calls or a real microphone.
   const OriginalWebSocket = window.WebSocket;
   window.__voiceWsInstances = [];
   window.WebSocket = class extends OriginalWebSocket {
     constructor(...args) {
       super(...args);
       window.__voiceWsInstances.push(this);
     }
   };
   const MockSpeechRecognition = class {
     constructor() { window.__speechTestInstance = this; }
     start() { this.started = true; }
     stop() { this.stopped = true; this.onend?.(); }
     abort() { this.aborted = true; this.onend?.(); }
   };
   window.SpeechRecognition = MockSpeechRecognition;
   window.webkitSpeechRecognition = MockSpeechRecognition;
 });
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.locator('#public-landing').waitFor({state:'visible'});
 assert.equal(await page.locator('#auth-screen').isVisible(),false,'visitors land on public Home, not Login');
 assert.equal(await page.getByRole('heading',{name:/Trợ lý AI làm việc cùng/}).count(),1);
 await check(page,'Public Home iPhone SE 375px');
 await page.locator('.public-navigation').getByRole('button',{name:'Hướng dẫn cài đặt',exact:true}).click();
 await page.getByRole('heading',{name:'Hướng dẫn cài đặt LinSuMi'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Nhấp đúp để cài đặt'}).count(),1,
  'public setup is one-click, without command-line instructions');
 assert.equal(await page.getByRole('heading',{name:'Đổi tên đăng nhập và mật khẩu'}).count(),1,
  'public setup explains the mandatory first-time credential change');
 assert.equal(await page.getByText(/Tên đăng nhập mới/).count()>0,true);
 assert.equal(await page.getByText(/Xác nhận mật khẩu/).count()>0,true);
 assert.equal(await page.getByText(/Hoàn tất thiết lập/).count()>0,true);
 assert.equal(await page.getByText(/chọn.*Yes/i).count()>0,true);
 const visibleGuide=await page.locator('#public-main').innerText();
 assert.doesNotMatch(visibleGuide,/LinSuMi V4|V2|Provisioner|Cloudflare Worker|PowerShell|D1 migration|Dành cho Admin|setup-v4\.ps1|setup\.cmd/,
  'public guide must not expose administrator or internal installer details');
 await check(page,'Public installation guide iPhone SE 375px');
 await page.locator('.public-navigation').getByRole('button',{name:'Hướng dẫn sử dụng',exact:true}).click();
 await page.getByRole('heading',{name:'Hướng dẫn sử dụng'}).waitFor();
 await check(page,'Public usage guide iPhone SE 375px');
 await page.locator('.public-topbar .public-login').click();
 await page.locator('#auth-screen').waitFor({state:'visible'});
 assert.equal(await page.locator('#public-landing').count(),0,'Login replaces the public page');
 await page.locator('#public-back-home').click();
 await page.locator('#public-landing').waitFor({state:'visible'});
 await page.locator('.public-topbar .public-login').click();
 await page.locator('#auth-screen').waitFor({state:'visible'});
 await check(page,'Login iPhone SE');
 await page.locator('#username').fill('demo-user');
 await page.locator('#password').fill('demo-only');
 await page.locator('#login-form button[type=submit]').click();
 await page.locator('#linsumi-app').waitFor({state:'visible',timeout:15000});
 assert.equal(await page.locator('#pc-name').textContent(),'My Work PC');
 await check(page,'Desktop iPhone SE');
 await page.locator('#page-chat').waitFor({state:'visible'});
 // Attachment button is first in the composer and opens the native picker.
 const attach=page.locator('#chat-attach');
 await attach.waitFor({state:'visible'});
 const composerOrder=await page.locator('#composer .composer-tools').evaluate(el=>[...el.children]
  .filter(x=>x.tagName==='BUTTON'||['chat-remote-tools','chat-model-picker'].includes(x.id)).map(x=>x.id));
 assert.deepEqual(composerOrder,['chat-attach','chat-remote-tools','chat-model-picker','chat-mic','chat-send-stop'],
   'toolbar order is plus, PC, Model, voice, Send');
 await attach.click();
 assert.equal(await page.locator('#chat-text').inputValue(),'','attachment click must not send');
 // Empty-history iPhone regression: the PC toggle must not silently ignore
 // touches when there is no active conversation/composerTab.
 const emptyContext=await browser.newContext({viewport:{width:375,height:667},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const emptyPage=await emptyContext.newPage();
 await emptyPage.route('**/api/ai/conversations',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({conversations:[]})
 }));
 await emptyPage.goto(base,{waitUntil:'domcontentloaded'});
 await emptyPage.locator('.public-topbar .public-login').click();
 await emptyPage.locator('#username').fill('demo-user');
 await emptyPage.locator('#password').fill('demo-only');
 await emptyPage.locator('#login-form button[type=submit]').tap();
 await emptyPage.locator('#page-chat').waitFor({state:'visible'});
 assert.equal(await emptyPage.locator('#conversation-list .conversation-tab').count(),0,
  'empty account has no composer tab initially');
 await emptyPage.locator('#chat-remote-toggle').tap();
 const emptySwitch=emptyPage.locator('#chat-remote-popover [role="switch"]');
 await emptySwitch.waitFor({state:'visible'});
 assert.equal(await emptySwitch.getAttribute('aria-checked'),'false');
 await emptySwitch.tap();
 assert.equal(await emptySwitch.getAttribute('aria-checked'),'true',
  'iPhone touch enables PC tools with empty chat history');
 assert.equal(await emptyPage.locator('#conversation-list .conversation-tab').count(),1,
  'enabling PC creates one draft conversation');
 assert.equal(await emptyPage.locator('#chat-text').evaluate(el=>document.activeElement===el),false,
  'enabling PC does not trigger iPhone keyboard');
 await emptySwitch.tap();
 assert.equal(await emptySwitch.getAttribute('aria-checked'),'false',
  'iPhone touch disables PC tools');
 assert.equal(await emptyPage.locator('#conversation-list .conversation-tab').count(),1,
  'disabling PC does not create extra draft tabs');
 assert.equal(await emptyPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,
  '375px empty-chat PC popup does not introduce horizontal scrolling');
 await emptyContext.close();
 const composerGeometry=async()=>page.locator('#composer').evaluate(form=>{
  const rect=selector=>form.querySelector(selector).getBoundingClientRect();
  const attachments=rect('#chat-attachments'),input=rect('.composer-text-row');
  const plus=rect('#chat-attach'),pc=rect('#chat-remote-toggle'),model=rect('#chat-model-toggle'),mic=rect('#chat-mic'),send=rect('#chat-send-stop');
  const icons=[plus,pc,model,mic,send];
  return {attachmentsBottom:attachments.bottom,attachmentsHeight:attachments.height,
   inputTop:input.top,inputBottom:input.bottom,
   iconCenters:icons.map(r=>r.top+r.height/2),
   iconLefts:icons.map(r=>r.left),
   iconRights:icons.map(r=>r.right),
   inputWidth:input.width,
   inputCenter:(input.top+input.bottom)/2,
   composerHeight:form.getBoundingClientRect().height,
   scroll:document.documentElement.scrollWidth,viewport:innerWidth};
 });
 const collapsed=await composerGeometry();
 assert.equal(collapsed.attachmentsHeight,0,'empty attachment row is hidden');
 assert.ok(collapsed.iconCenters.every(y=>Math.abs(y-collapsed.inputCenter)<13),
   'unfocused composer places text and icons in one line');
 assert.ok(collapsed.composerHeight<82,'unfocused composer stays in one compact line');
 assert.ok(collapsed.inputWidth>=70,'375px compact composer keeps a usable textarea');
 assert.ok(collapsed.iconLefts.every((x,i)=>i===0||x>collapsed.iconLefts[i-1]),'five compact buttons do not overlap');
 assert.ok(collapsed.iconLefts[0]>=0&&collapsed.iconRights.at(-1)<=375,'five compact buttons fit inside 375px');
 await page.locator('#chat-text').focus();
 const focused=await composerGeometry();
 assert.ok(focused.iconCenters.every(y=>y>focused.inputBottom-3),
   'focusing text separates the toolbar into its own line');
 assert.ok(focused.composerHeight>collapsed.composerHeight+18,
   'focused composer expands by one row');
 assert.ok(focused.iconLefts.every((x,i)=>i===0||x>focused.iconLefts[i-1]),'focused buttons do not overlap');
 assert.ok(focused.iconLefts[0]>=0&&focused.iconRights.at(-1)<=375,'focused buttons stay inside 375px');
 await page.locator('#chat-model-toggle').click();
 await page.locator('#chat-model-popover').waitFor({state:'visible'});
 await page.locator('#chat-model-popover [role="menuitem"]').first().waitFor({state:'visible'});
 assert.equal(await page.locator('#chat-model-popover [role="menuitem"]').count(),3,'only enabled providers appear');
 const popup=await page.locator('#chat-model-popover').boundingBox();
 assert.ok(popup.x>=0&&popup.x+popup.width<=375,'provider picker fits iPhone 375px');
 assert.ok(popup.y>=0&&popup.y+popup.height<=667,'provider picker fits height');
 await check(page,'375px provider popover');
 await page.locator('#chat-model-popover [role="menuitem"]').first().click();
 await page.locator('#chat-model-popover [role="menuitemradio"]').first().waitFor({state:'visible'});
 assert.equal(await page.locator('#chat-model-popover [role="menuitemradio"]').count(),1,'only enabled model appears');
 const submenu=await page.locator('#chat-model-popover').boundingBox();
 assert.ok(submenu.x>=0&&submenu.x+submenu.width<=375,'model submenu fits iPhone 375px');
 await check(page,'375px model submenu');
 await page.locator('#chat-model-popover [role="menuitemradio"]').first().click();
 await page.locator('#chat-model-popover').waitFor({state:'detached'});
 assert.equal(await page.locator('#chat-model-popover').count(),0,'model picker closes on selection');
 assert.equal(await page.locator('#chat-text').inputValue(),'','choosing model does not send message');
 await page.locator('#chat-model-toggle').click();
 await page.locator('#chat-model-popover [role="menuitem"]').first().waitFor({state:'visible'});
 await page.locator('#chat-model-popover [role="menuitem"]').first().click();
 await page.locator('#chat-model-popover [aria-checked="true"]').waitFor({state:'visible'});
 assert.equal(await page.locator('#chat-model-popover [aria-checked="true"]').count(),1,'chosen model stays selected');
 await page.locator('#chat-model-toggle').click();
 await check(page,'375px after model selection');
 await page.locator('#chat-text').evaluate(el=>el.blur());
 await page.waitForTimeout(260);
 const collapsedAgain=await composerGeometry();
 assert.ok(Math.abs(collapsedAgain.composerHeight-collapsed.composerHeight)<5,
   'blur returns to compact single line: '+JSON.stringify({before:collapsed,after:collapsedAgain}));
 assert.equal(await page.locator('#chat-files').count(),1,'native multiple-file chooser exists');
 const micBorder=await page.locator('#chat-mic').evaluate(el=>getComputedStyle(el).borderLeftWidth);
 assert.equal(micBorder,'0px','voice icon has no border on mobile');
 // Regression: each conversation owns its own unsent composer draft.
 // The old React controller cleared #chat-text on every tab switch.
 const switchTabs=page.locator('#conversation-list .conversation-tab-select');
 await page.locator('#new-chat').click(); // Start with one saved tab plus one new draft tab.
 await switchTabs.nth(1).waitFor();
 await switchTabs.nth(0).click();
 await page.locator('#chat-text').fill('NHAP_BAO_CAO_123');
 await switchTabs.nth(1).click();
 assert.equal(await page.locator('#chat-text').inputValue(),'','other tab must start with its own empty draft');
 await page.locator('#chat-text').fill('NHAP_EXCEL_456');
 await switchTabs.nth(0).click();
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_BAO_CAO_123','switch back must restore first tab draft');
 await switchTabs.nth(1).click();
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_EXCEL_456','switch back must restore second tab draft');
 // Auto WS history refresh must never wipe drafts even without an active mic.
 await page.waitForFunction(() => window.__voiceWsInstances?.length > 0);
 await page.evaluate(() => window.__voiceWsInstances.at(-1).dispatchEvent(new Event('open')));
 await page.waitForTimeout(450);
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_EXCEL_456','background refresh must preserve typed text');
 await page.locator('#new-chat').click();
 assert.equal(await page.locator('#chat-text').inputValue(),'','new conversation must start empty');
 await page.locator('#chat-text').fill('NHAP_CHAT_MOI_789');
 await switchTabs.nth(0).click();
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_BAO_CAO_123');
 await switchTabs.last().click();
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_CHAT_MOI_789','unsent new-chat draft must be restored');
 await page.locator('#conversation-list .conversation-tab.active .conversation-tab-close').click();
 assert.equal(await page.locator('#chat-text').inputValue(),'NHAP_EXCEL_456','closing active draft must restore preceding tab');
 await page.locator('#chat-text').fill('');
 // Keep microphone and partial draft alive on a silent background history
 // refresh triggered by an unexpected viewer WebSocket reconnect.
 await page.locator('#conversation-list .conversation-tab-select').first().waitFor();
 await page.waitForFunction(() => window.__voiceWsInstances?.length > 0);
 await page.locator('#chat-mic').click();
 assert.equal(await page.locator('#chat-mic').getAttribute('aria-pressed'),'true');
 await page.evaluate(() => window.__speechTestInstance.onresult({results:[[{transcript:'giữ lời nói khi reconnect'}]]}));
 await page.evaluate(() => {
   const ws=window.__voiceWsInstances.at(-1);
   ws.dispatchEvent(new Event('open'));
 });
 await page.waitForTimeout(400);
 assert.equal(await page.locator('#chat-mic').getAttribute('aria-pressed'),'true',
   'background history refresh must never abort dictation');
 assert.equal(await page.locator('#chat-text').inputValue(),'giữ lời nói khi reconnect',
   'background history refresh must preserve partial recognized text');
 // Leave this test clean for existing navigation and Chat send checks.
 await page.locator('#chat-mic').click();
 await page.locator('#chat-text').fill('');
 // Gesture contract: drag should move the bubble, not open it or tap the chat.
 const bubble=page.locator('#mobile-quick-toggle');
 const before=await bubble.boundingBox();
 assert.ok(before,'mobile floating menu exists');
 await page.mouse.move(before.x+26,before.y+26);
 await page.mouse.down();
 await page.mouse.move(46,162,{steps:8});
 await page.mouse.up();
 const after=await bubble.boundingBox();
 assert.ok(after.x<before.x-50&&after.y<before.y-25,
  'bubble follows drag across the mobile screen');
 assert.equal(await bubble.getAttribute('aria-expanded'),'false',
  'drag release does not accidentally toggle the menu');
 // Dispatch real touchscreen pointer events. Assert every intermediate frame
 // follows the finger continuously; old React-state drag jumped on first move.
 const cdpsession=await page.context().newCDPSession(page);
 const touchStart={x:after.x+26,y:after.y+26};
 await cdpsession.send('Input.dispatchTouchEvent',{type:'touchStart',
  touchPoints:[{...touchStart,id:1}]});
 let current=touchStart,previous=after;
 for(const [dx,dy] of [[12,15],[25,32],[42,53],[60,72]]){
  current={x:touchStart.x+dx,y:touchStart.y+dy};
  await cdpsession.send('Input.dispatchTouchEvent',{type:'touchMove',
   touchPoints:[{...current,id:1}]});
  await page.waitForTimeout(25);
  const frame=await bubble.boundingBox();
  assert.ok(Math.abs(frame.x-(after.x+dx))<11&&Math.abs(frame.y-(after.y+dy))<11,
   'touch drag must track the finger without an initial jump or lag');
  assert.ok(frame.x>=previous.x-2&&frame.y>=previous.y-2,
   'drag must progress smoothly without jumping backward');
  previous=frame;
 }
 const beforeRelease=await bubble.boundingBox();
 // Imitate an iPhone Safari chrome resize while touch is still captured:
 // the app container changes size, but the menu should remain exactly at
 // the position under the user's finger when released.
 await page.evaluate(()=>{
  const host=document.getElementById('linsumi-app');
  host.style.height='calc(100% - 37px)';
 });
 await cdpsession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const afterTouch=await bubble.boundingBox();
 assert.ok(Math.abs(afterTouch.x-beforeRelease.x)<3&&Math.abs(afterTouch.y-beforeRelease.y)<3,
  'touch release may not jump even when Safari viewport dimensions change');
 await page.waitForTimeout(60);
 const afterRender=await bubble.boundingBox();
 assert.ok(Math.abs(afterRender.x-beforeRelease.x)<3&&Math.abs(afterRender.y-beforeRelease.y)<3,
  'React reconciliation after pointerup must preserve the final on-screen location');
 await page.evaluate(()=>{
  document.getElementById('linsumi-app').style.removeProperty('height');
  window.dispatchEvent(new Event('resize'));
 });
 // A real resize event updates the normalized bubble position from the newly
 // available viewport height; compare reload with that settled position.
 await page.waitForTimeout(70);
 const afterResize=await bubble.boundingBox();
 assert.ok(afterResize.x>=0&&afterResize.y>=0,'restored viewport keeps bubble in bounds');
 assert.equal(await bubble.getAttribute('aria-expanded'),'false',
  'touch drag must not trigger an unintended menu tap');
 await bubble.click();
 const backdrop=page.locator('#mobile-quick-overlay');
 await backdrop.waitFor({state:'visible',timeout:5000});
 const dimmedOverlay=await backdrop.evaluate(el=>({
  color:getComputedStyle(el).backgroundColor,
  pointer:getComputedStyle(el).pointerEvents
 }));
 assert.notEqual(dimmedOverlay.color,'rgba(0, 0, 0, 0)','backdrop dims the underlying screen');
 assert.equal(dimmedOverlay.pointer,'auto','backdrop intercepts underlying touches');
 const panelBox=await page.locator('#mobile-quick-panel').boundingBox();
 assert.ok(panelBox.x>=0&&panelBox.x+panelBox.width<=375,
  'opened menu remains inside the mobile viewport when bubble is moved');
 await backdrop.click({position:{x:185,y:375}});
 assert.equal(await bubble.getAttribute('aria-expanded'),'false','tapping backdrop closes menu');
 assert.equal(await backdrop.isVisible(),false,'closed menu removes backdrop');
 // Dragged placement persists through the browser refresh.
 // React-owned mobile bubble must switch actual backend pages without remounting Chat.
 await bubble.click();
 await page.locator('[data-mobile-target="settings"]').click();
 await page.locator('#page-settings').waitFor({state:'visible'});
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="chat"]').click();
 await page.locator('#page-chat').waitFor({state:'visible'});
 assert.equal(await page.locator('#chat-mic').isEnabled(),true,'speech recognition mock enables mic');

 const dimension=await page.locator('#conversation-list').evaluate(el=>el.getBoundingClientRect().height);
 assert.ok(dimension>33&&dimension<37,'35px chat tabs');
 await page.locator('#new-chat').click();
 const tabA=await page.locator('#conversation-list .conversation-tab').count()-1;
 const pc=page.locator('#chat-remote-toggle');
 assert.match(await pc.getAttribute('aria-label'),/Đang tắt/,'new Chat tab starts with remote tools OFF');
 await pc.click();
 const pcSwitch=page.locator('#chat-remote-popover [role="switch"]');
 assert.equal(await pcSwitch.getAttribute('aria-checked'),'false');
 await pcSwitch.tap();
 assert.equal(await pcSwitch.getAttribute('aria-checked'),'true','iPhone tap enables Desktop and Browser');
 await pcSwitch.tap();
 assert.equal(await pcSwitch.getAttribute('aria-checked'),'false','second iPhone tap disables Desktop and Browser');
 await pcSwitch.tap();
 assert.equal(await pcSwitch.getAttribute('aria-checked'),'true','third iPhone tap restores Desktop and Browser');
 await page.locator('#new-chat').click();
 assert.match(await pc.getAttribute('aria-label'),/Đang tắt/,'second new tab defaults OFF');
 await page.locator('#conversation-list .conversation-tab-select').nth(tabA).click();
 assert.match(await pc.getAttribute('aria-label'),/Đang bật/,'return to first tab restores tool policy');
 await page.locator('#chat-mic').click();
 assert.equal(await page.locator('#chat-mic').getAttribute('aria-pressed'),'true','mic is recording');
 assert.equal(await page.locator('#chat-mic-status').isVisible(),true,'visible feedback while microphone starts');
 // A silent onend must explain the issue instead of pretending recognition worked.
 await page.evaluate(() => window.__speechTestInstance.onend());
 assert.match(await page.locator('#chat-mic-status').textContent(),/chưa nhận được chữ/);
 assert.equal(await page.evaluate(() => window.__speechTestInstance.aborted),true,
   'natural recognition end must explicitly release the native microphone');
 await page.locator('#chat-mic').click();
 assert.equal(await page.locator('#chat-mic').getAttribute('aria-pressed'),'true');

 await page.evaluate(() => window.__speechTestInstance.onresult({results:[[{transcript:'Kiểm tra file Excel'}]]}));
 assert.equal(await page.locator('#chat-text').inputValue(),'Kiểm tra file Excel','speech fills draft only');
 await page.locator('#chat-send-stop').click();
 assert.equal(await page.locator('#chat-text').inputValue(),'Kiểm tra file Excel','Send during dictation must stop, not submit');
 assert.equal(await page.locator('#chat-mic').getAttribute('aria-pressed'),'false','mic stopped');
 assert.equal(await page.evaluate(() => window.__speechTestInstance.aborted),true,
   'Send must release native audio after flushing the dictated text');
 assert.match(await page.locator('#chat-mic-status').textContent(),/Đã nhận giọng nói/);
 await page.waitForTimeout(3000);
 assert.equal(await page.locator('#chat-mic-status').isVisible(),false,
   'success tooltip should auto-hide after recognition finishes');
 assert.equal(await page.locator('#chat-text').inputValue(),'Kiểm tra file Excel',
   'auto-hide must not clear user draft');
 // Real multi-file preview: short filename + X; image thumbnail + X.
 const fileInput=page.locator('#chat-files');
 const csv={name:'BANG_DOANH_THU_RAT_DAI_2026.csv',mimeType:'text/csv',
  buffer:Buffer.from('code,total\nA,12\n')};
 const image={name:'ANH_THUMBNAIL_LINSUMI_2026.png',mimeType:'image/png',
  buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')};
 await fileInput.setInputFiles([csv,image]);
 assert.equal(await page.locator('#chat-attachments .chat-attachment-item').count(),1,'ordinary files keep filename chips');
 assert.equal(await page.locator('#chat-attachments .chat-attachment-image').count(),1,'image uses a separate thumbnail tile');
 assert.equal(await page.locator('#chat-attachments .chat-attachment-thumb').count(),1,'image thumbnail is shown');
 assert.equal(await page.locator('#chat-attachments .chat-attachment-image .chat-attachment-label').count(),0,
   'image must not display its filename');
 const xPosition=await page.locator('#chat-attachments .chat-attachment-image').evaluate(tile=>{
  const outer=tile.getBoundingClientRect(),close=tile.querySelector('button').getBoundingClientRect();
  return {right:outer.right-close.right,top:close.top-outer.top};
 });
 assert.ok(xPosition.right>=0&&xPosition.right<12&&xPosition.top>=0&&xPosition.top<12,
   'image X must overlay the thumbnail in its upper right corner');
 // With attachments, blur must give exactly two lines:
 // attachment carousel + compact input/tools row.
 await page.locator('#chat-text').evaluate(el=>el.blur());
 const attachedCompact=await composerGeometry();
 assert.ok(attachedCompact.attachmentsHeight>40,'attached files are a visible separate row');
 assert.ok(attachedCompact.attachmentsBottom<=attachedCompact.inputTop+5,
   'attachments stay above the compact text/tools row');
 assert.ok(attachedCompact.iconCenters.every(y=>Math.abs(y-attachedCompact.inputCenter)<13),
   'attachments do not force a third line until the input is focused');
 assert.ok(attachedCompact.composerHeight<170,'two-line attached composer stays compact');
 await page.locator('#chat-text').focus();
 const attachedExpanded=await composerGeometry();
 assert.ok(attachedExpanded.iconCenters.every(y=>y>attachedExpanded.inputBottom-3),
   'focused composer separates text and tools beneath attachments');
 assert.ok(attachedExpanded.composerHeight>attachedCompact.composerHeight+18,
   'focus expands the attached composer from two rows to three');
 assert.ok(attachedExpanded.scroll<=attachedExpanded.viewport+2,'focus never introduces horizontal overflow');
 const composerLayout=await page.locator('#composer').evaluate(form=>{
  const a=form.querySelector('#chat-attachments').getBoundingClientRect();
  const t=form.querySelector('.composer-text-row').getBoundingClientRect();
  const r=form.querySelector('.composer-tools').getBoundingClientRect();
  const tools=[...form.querySelectorAll('#chat-attach,#chat-remote-toggle,#chat-mic,#chat-send-stop')]
   .map(el=>el.getBoundingClientRect());
  return {attachmentBottom:a.bottom,textTop:t.top,textBottom:t.bottom,rowTop:r.top,
   controls:tools.map(x=>({top:x.top,width:x.width})),
   fits:form.querySelector('.composer-tools').scrollWidth<=form.querySelector('.composer-tools').clientWidth+2};
 });
 assert.ok(composerLayout.attachmentBottom<=composerLayout.textTop+3,'attachment row above textarea');
 await page.locator('#chat-text').evaluate(el=>el.blur());
 const returnedCompact=await composerGeometry();
 assert.ok(returnedCompact.iconCenters.every(y=>Math.abs(y-returnedCompact.inputCenter)<13),
   'blurring text collapses attached composer back to two rows');
 await page.locator('#chat-text').focus();
 assert.ok(composerLayout.textBottom<=composerLayout.rowTop+3,'textarea above tool row');
 assert.ok(composerLayout.controls.every(x=>x.width>0),'all tool icons visible');
 assert.ok(composerLayout.controls.every(x=>Math.abs(x.top-composerLayout.controls[0].top)<10),
   'plus, PC, mic and send are on one row');
 assert.equal(composerLayout.fits,true,'tool row fits mobile viewport');
 assert.match(await page.locator('#chat-attachments .chat-attachment-label').first().textContent(),/BANG_DOANH_THU/);
 const clipped=await page.locator('#chat-attachments .chat-attachment-label').first().evaluate(el=>
  getComputedStyle(el).textOverflow);
 assert.equal(clipped,'ellipsis','long filename must truncate');
 await page.locator('#chat-attachments .chat-attachment-image .chat-attachment-remove').click();
 await page.locator('#chat-attachments .chat-attachment-image').waitFor({state:'detached',timeout:5000});
 assert.equal(await page.locator('#chat-attachments .chat-attachment-item').count(),1,
  'X preserves the ordinary file chip');
 assert.equal(await page.locator('#chat-attachments .chat-attachment-image').count(),0,
  'X removes the image thumbnail');
 await fileInput.setInputFiles(image);
 assert.equal(await page.locator('#chat-attachments .chat-attachment-thumb').count(),1,'thumbnail can be added again');
 const composerHeight=await page.locator('#composer').evaluate(el=>el.getBoundingClientRect().height);
 assert.ok(composerHeight<235,'three-row image+file composer must stay compact');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,
   'attachments must never cause horizontal page scroll');
 // Additional narrow-screen regression: image thumbnail + file chip must not
 // turn the composer into a tall multi-row oval on physical Safari devices.
 await page.setViewportSize({width:320,height:667});
 const narrow=await page.locator('#composer').evaluate(el=>{
  const row=el.querySelector('.composer-tools');
  return {height:el.getBoundingClientRect().height,
   scrollWidth:row.scrollWidth,clientWidth:row.clientWidth,
   pageWidth:document.documentElement.scrollWidth};
 });
 assert.ok(narrow.height<235,'320px viewport must keep three-row composer compact');
 assert.ok(narrow.scrollWidth<=narrow.clientWidth+2,'320px controls must stay on one row');
 assert.ok(narrow.pageWidth<=322,'320px page must not scroll horizontally');
 await page.setViewportSize({width:375,height:667});
 await page.locator('#chat-text').fill('E2E_APPROVED_LIQUID_GLASS');
 assert.equal(await page.locator('#chat-text').evaluate(el=>getComputedStyle(el).fontSize),'16px','mobile chat input must not trigger iOS auto-zoom');
 await page.locator('#composer button[type=submit]').click();
 assert.equal(await page.locator('#chat-text').evaluate(el=>document.activeElement===el),false,'Send must release textarea focus');
 try {
  await page.getByText(/Đã nhận yêu cầu: E2E_APPROVED_LIQUID_GLASS/).waitFor({timeout:15000});
  await page.getByText(/File đã nhận: BANG_DOANH_THU_RAT_DAI_2026.csv/).waitFor({timeout:15000});
  await page.getByText(/Desktop \+ Browser: ON/).waitFor({timeout:15000});
 } catch (error) {
  console.error('Chat React smoke diagnostics:',JSON.stringify({
    errors,
    visible:await page.locator('#messages').innerText().catch(()=>null),
    toast:await page.locator('#toast').innerText().catch(()=>null),
    tabs:await page.locator('#conversation-list').innerText().catch(()=>null),
    activeJob:await page.locator('#chat-send-stop').getAttribute('title').catch(()=>null)
  }));
  throw error;
 }
 assert.equal(await page.locator('#chat-text').inputValue(),'');
 await check(page,'Chat iPhone SE');
 const overlay=await page.evaluate(()=>{
  const composer=document.querySelector('.composer').getBoundingClientRect();
  return {composerBottom:composer.bottom,viewportBottom:window.innerHeight};
 });
 assert.ok(overlay.composerBottom<=overlay.viewportBottom,'composer must remain inside mobile viewport');
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#linsumi-app').waitFor({state:'visible'});
 await page.locator('#page-chat').waitFor({state:'visible'});
 const restored=await page.locator('#mobile-quick-toggle').boundingBox();
 assert.ok(Math.abs(restored.x-afterResize.x)<6&&Math.abs(restored.y-afterResize.y)<6,
  'bubble position persists after reload');
 // V4 currently reopens its first tab after reload; explicitly select the saved job.
 // This tests persisted conversation results without changing unrelated tab-selection logic.
 const savedTab=page.locator('#conversation-list .conversation-tab-select').filter({hasText:'E2E_APPROVED_LIQUID_GLASS'});
 await savedTab.waitFor({timeout:10000});
 await savedTab.click();
 assert.match(await page.locator('#chat-remote-toggle').getAttribute('aria-label'),/Đang bật/,
  'tab PC permission survives draft-to-saved conversion and browser refresh');
 await page.getByText('Đã nhận yêu cầu: E2E_APPROVED_LIQUID_GLASS').waitFor({timeout:15000});
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="logs"]').click();
 await page.locator('#page-logs').waitFor({state:'visible'});
 await page.getByText('PREVIEW_TEST_PROMPT').waitFor({timeout:10000});
 assert.match(await page.locator('#log-list').innerText(),/150/,'React logs show input tokens');
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="settings"]').click();
 await page.locator('#page-settings').waitFor({state:'visible'});
 await page.locator('#page-settings .setting-card').filter({hasText:'Giao diện'}).locator(':scope > summary').click();
 await page.locator('#page-settings [data-theme="neon"]').click();
 assert.equal(await page.evaluate(()=>document.body.dataset.theme),'neon','React owns the theme');
 await page.locator('#page-settings .setting-card').nth(1).locator(':scope > summary').click();
 await page.locator('#settings-device-list').getByText('My Work PC').waitFor();
 await page.locator('#page-settings .setting-card').filter({hasText:'Quyền riêng tư'}).locator(':scope > summary').click();
 await page.locator('#two-factor-enable').click();
 await page.locator('#two-factor-setup-modal').waitFor({state:'visible'});
 const qr=page.locator('#two-factor-qr svg');
 await qr.waitFor({state:'visible',timeout:10000});
 assert.equal(await qr.getAttribute('data-testid'),'two-factor-qr-svg');
 assert.ok(await qr.locator('path').count()>0,'QR SVG must contain encoded modules');
 assert.equal(await page.locator('#two-factor-secret').isVisible(),false,
   'secret should be hidden in the manual fallback by default');
 assert.equal(await page.locator('.two-factor-manual').evaluate(el=>el.open),false);
 assert.equal(await page.locator('#two-factor-uri').getAttribute('href'),
   'otpauth://totp/LinSuMi%20Preview?secret=TESTONLY',
   'the same-device iPhone link must be preserved');
 await page.locator('.two-factor-manual summary').click();
 await page.locator('#two-factor-secret').filter({hasText:'PREVIEW-ONLY-TEST-SECRET'}).waitFor({timeout:10000});
 assert.equal(await page.locator('#two-factor-confirm-form').isVisible(),true,
  'six-digit confirmation form must be inside modal');
 await page.locator('#two-factor-confirm-code').fill('123456');
 await page.locator('#two-factor-confirm-form button[type="submit"]').click();
 await page.locator('#two-factor-backup-codes').filter({hasText:/TEST-RECOVERY-1/}).waitFor({timeout:10000});
 assert.equal(await page.locator('#two-factor-setup-modal').count(),0,
  'successful confirmation closes and unmounts QR modal');
 assert.equal(await qr.count(),0,'QR must leave DOM');
 assert.equal(await page.locator('#two-factor-secret').count(),0,'secret must leave DOM');
 assert.match(await page.locator('#two-factor-status').innerText(),/Đã bật/);
 await page.locator('#two-factor-backups-done').click();
 await page.locator('#two-factor-disable-password').fill('preview-password');
 await page.locator('#two-factor-disable-code').fill('654321');
 await page.locator('#two-factor-disable-form button[type="submit"]').click();
 await page.getByText('Chưa bật xác thực hai bước.').waitFor({timeout:10000});
 await page.locator('#conversation-library-card summary').click();
 await page.getByRole('button',{name:/E2E_APPROVED_LIQUID_GLASS/}).first().waitFor({timeout:10000});
 await check(page,'Settings iPhone SE');
 // Workflow editor lives in Settings and must not overflow an iPhone SE.
 await page.locator('#page-settings .setting-card').filter({hasText:'Tạo và gọi quy trình qua @workflow'})
  .locator(':scope > summary').click();
 await page.locator('#workflow-settings').getByRole('button',{name:/Tạo mới/}).click();
 await page.locator('#workflow-settings').getByPlaceholder('Kiểm tra tin nhắn Zalo').fill('Kiểm tra Zalo');
 await page.locator('#workflow-settings').getByPlaceholder('kiem-tra-zalo').fill('kiem-tra-zalo');
 await page.locator('#workflow-settings textarea').first().fill('1. Mở Zalo Web\\n2. Tìm AAA\\n3. Tổng hợp');
 await check(page,'375px Workflow editor');
 await page.locator('#workflow-settings').getByRole('button',{name:'Lưu Workflow'}).click();
 await page.locator('#workflow-settings').getByText('@kiem-tra-zalo').waitFor();
 await check(page,'375px Workflow list');
 // @autocomplete must select a workflow without sending the message.
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="chat"]').click();
 await page.locator('#page-chat').waitFor({state:'visible'});
 await page.locator('#chat-text').fill('@kiem');
 await page.locator('#workflow-mention-popup [role="option"]').first().waitFor({state:'visible'});
 const suggest=await page.locator('#workflow-mention-popup').boundingBox();
 assert.ok(suggest.x>=0&&suggest.x+suggest.width<=375,'Workflow mention fits iPhone width');
 await page.locator('#workflow-mention-popup [role="option"]').first().click();
 assert.equal(await page.locator('#chat-text').inputValue(),'@kiem-tra-zalo ','mention fills message without dispatch');
 await check(page,'375px Chat @workflow');
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="settings"]').click();
 await page.locator('#page-settings').waitFor({state:'visible'});
 await page.locator('#page-settings .setting-card').first().locator('summary').click();
 await page.locator('#logout').click();
 await page.locator('#public-landing').waitFor({state:'visible'});
 assert.equal(await page.locator('#auth-screen').isVisible(),false,'Logout returns to public Home');
 await check(page,'Logout to public Home iPhone SE');
 assert.equal(await page.locator('#account-name').innerText(),'Tài khoản: ',
   'logout must not retain the previous account name in hidden dashboard');
 assert.equal(await page.locator('#conversation-list .conversation-tab').count(),0,
   'logout must remove old-user conversation tabs');
 // Session-expiry requests must immediately clear the UI, not leave an
 // authenticated React dashboard showing stale PC or prior-user content.
 await page.locator('.public-topbar .public-login').click();
 await page.locator('#username').fill('demo-user');
 await page.locator('#password').fill('demo-only');
 await page.locator('#login-form button[type=submit]').click();
 await page.locator('#linsumi-app').waitFor({state:'visible'});
 await page.route('**/api/ai/logs?*',route=>route.fulfill({
  status:401,contentType:'application/json',body:JSON.stringify({error:'unauthorized'})
 }));
 await page.locator('#mobile-quick-toggle').click();
 await page.locator('[data-mobile-target="logs"]').click();
 await page.locator('#public-landing').waitFor({state:'visible',timeout:10000});
 assert.equal(await page.locator('#conversation-list .conversation-tab').count(),0,
   '401 session expiration must clear account-bound chat history');
 assert.deepEqual(errors,[],'No uncaught client JavaScript errors');
 console.log(JSON.stringify({status:'PASS',viewport:'iPhone SE 375x667',checks:['login','D1-style mock history','send job','WS result','reload','Settings history','logout','no overflow','dock spacing'],chrome:'headless Chromium'}));
}finally{
 await browser?.close().catch(()=>{});
 preview.kill();
}
