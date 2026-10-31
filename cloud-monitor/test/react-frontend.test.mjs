import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const read=p=>fs.readFile(new URL('../'+p,import.meta.url),'utf8');
test('React is the sole frontend runtime and renders every V4 screen',async()=>{
 const source=await read('frontend/src/main.tsx'),view=await read('frontend/src/ReactViews.jsx');
 const hook=await read('frontend/src/useMonitorApp.jsx');
 const html=await read('frontend/shell.html');
 for(const id of ['auth-screen','login-form','two-factor-login-form','linsumi-app','page-chat',
 'conversation-list','chat-mic','chat-text','composer','page-settings','job-actions-dialog',
 'page-logs','two-factor-enable','two-factor-disable-form'])
  assert.ok(html.includes('id="'+id+'"'),'missing '+id);
 assert.doesNotMatch(source,/ui-v4-live\.mjs|ui-v4-mobile-input\.js/);
 assert.match(source,/MonitorView/);
 for(const key of ['function ChatMessages','function Tabs','function LogRows',
 'function SavedHistory','function MobileMenu','function DeviceOptions'])
  assert.ok(view.includes(key),key);
 for(const route of ['/api/login','/api/2fa/login','/api/ai/jobs',
 '/api/ai/ws/viewer','/api/ai/conversations','/api/ai/logs',
 '/api/recovery/reset','/api/logout','/api/device-claims/approve'])
  assert.ok(hook.includes(route),'missing '+route);
 assert.match(hook,/idempotencyKey:crypto\.randomUUID/);
 assert.match(hook,/recover\(submission\)/,'never resend on ambiguous job outcome');
 assert.match(hook,/sessionStorage/);
 assert.match(view,/React\.createElement/);
 assert.doesNotMatch(view,/dangerouslySetInnerHTML/);
});
test('Vite preserves existing Cloudflare Worker assets and builds React',async()=>{
 const vite=await read('vite.config.js'),pkg=JSON.parse(await read('package.json'));
 assert.ok(vite.includes('emptyOutDir:false'));
 assert.ok(vite.includes("outDir:path.join(dir,'public')"));
 assert.equal(pkg.dependencies.react,'19.2.0');
 assert.ok(pkg.scripts['build:frontend']);
});

test('Composer attach icon is before text and microphone, with no silent fake upload',async()=>{
 const shell=await read('frontend/shell.html');
 const logic=await read('frontend/src/useMonitorApp.jsx');
 const style=await read('public/ui-v4-live.css');
 const composer=shell.slice(shell.indexOf('<form class="composer"'),shell.indexOf('</form>',shell.indexOf('<form class="composer"')));
 assert.ok(composer.indexOf('id="chat-attach"')<composer.indexOf('id="chat-text"'));
 assert.ok(composer.indexOf('id="chat-text"')<composer.indexOf('id="chat-mic"'));
 assert.match(composer,/href="#i-paperclip"/);
 assert.match(logic,/id==='chat-attach'/);
 assert.match(logic,/chưa khả dụng/);
 assert.match(style,/#page-chat \.chat-mic-button,#page-chat \.chat-mic-button\.is-listening/);
});
