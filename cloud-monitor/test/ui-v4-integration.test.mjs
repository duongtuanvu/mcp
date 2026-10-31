import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public');
const files=Object.fromEntries(await Promise.all(
 ['index.html','ui-v4-live.mjs','ui-v4-live.css','ui-v4-styles.css','ui-v4-ios26.css','ui-v4-responsive.css','legacy-monitor.html','app.js','job-errors.mjs']
 .map(async name=>[name,await fs.readFile(path.join(dir,name),'utf8')])
));
const html=await fs.readFile(path.resolve(dir,'../frontend/shell.html'),'utf8'),js=files['ui-v4-live.mjs'];
const reactSource=await fs.readFile(path.resolve(dir,'../frontend/src/main.tsx'),'utf8'),entry=files['index.html'];
test('new Liquid Glass UI is the default entry, existing fallback remains separate',()=>{
 assert.match(html,/<main class="app" id="linsumi-app" hidden>/);
 assert.match(html,/<section id="auth-screen"/);
 assert.match(reactSource,/ui-v4-live\.mjs/);
 assert.match(entry,/react-assets\/|\/src\/main\.tsx/);
 for(const f of ['ui-v4-styles.css','ui-v4-ios26.css','ui-v4-responsive.css','ui-v4-live.css'])
  assert.ok(entry.includes('href="/'+f+'"'),'missing live stylesheet '+f);
 assert.ok(files['legacy-monitor.html'].includes('/app.js'),'preserved previous functional UI fallback');
 assert.doesNotMatch(html,/<div class="(?:environment|device)"/);
 assert.doesNotMatch(html,/Bản duyệt giao diện|Giao diện mẫu|Dữ liệu mẫu|Báo cáo Q3|Nhấn thử/);
 assert.doesNotMatch(html,/<script defer src="\/ui-v4.js"/,'prototype JS must not be loaded');
});
test('every runtime DOM selector has an element in live markup',()=>{
 const targets=[...js.matchAll(/(?:\$\(['"]#([a-zA-Z][\w-]*)['"]\))/g)].map(v=>v[1]);
 const missing=[...new Set(targets)].filter(v=>!html.includes('id="'+v+'"'));
 assert.deepEqual(missing,[],'unbound runtime DOM ids would crash new interface');
});
test('security: auth, account setup, recovery and logout are backed by existing endpoints',()=>{
 for(const selector of ['login-form','username','password','account-setup-form','force-password-form',
   'recovery-form','create-form','auth-result','logout','password-form','rotate-recovery-form'])
  assert.match(html,new RegExp('id="'+selector+'"'));
 for(const route of ['/api/login','/api/me','/api/logout','/api/setup/credentials','/api/password',
   '/api/recovery/reset','/api/recovery/rotate','/api/accounts/from-device'])
  assert.ok(js.includes(route),'missing authentication route '+route);
 assert.ok(js.includes('credentials:')&&js.includes("'same-origin'"));
 assert.doesNotMatch(js,/demo-user|demo-only|MockCodex|fakedResponse/);
});
test('conversation panel is backed by D1, tabs close without deleting conversation',()=>{
 for(const target of ['conversation-list','new-chat','chat-text','composer','messages'])assert.ok(html.includes('id="'+target+'"'));
 for(const route of ['/api/ai/conversations','/api/ai/jobs'])assert.ok(js.includes(route));
 assert.match(js,/function closeTab\(id\)/);
 const closeBody=js.split('function closeTab(id)')[1].split('\nfunction ')[0];
 assert.doesNotMatch(closeBody,/\/delete|fetch\(|api\(/,'tab close must be UI only');
 assert.match(js,/sessionStorage\.setItem\('linsumi-ai-active-conversation'/);
 assert.match(js,/crypto\.randomUUID\(\)/);
 assert.match(js,/node\('div','message-bubble',text\)/,'render user content using textContent, not HTML');
});
test('actual live video and job notifications use authenticated session and WS push',()=>{
 for(const id of ['live-screen-frame','screen-play','screen-state-label','fullscreen-control',
  'pc-options','pc-button','pc-name','pc-status-dot','offline-mask','job-actions-dialog','job-event-timeline'])
  assert.ok(html.includes('id="'+id+'"'));
 for(const route of ['/api/devices','/api/screen/','/api/activity/events','/api/activity/live',
  '/api/ai/ws/viewer','/api/ai/jobs/'])
  assert.ok(js.includes(route),route);
 assert.match(js,/ws\.onmessage=/);
 assert.match(js,/sendScreen\('screen\.start'\)/);
 assert.match(js,/sendScreen\('screen\.stop'/);
 assert.doesNotMatch(js,/\/api\/screen\/agent\/demand/);
 assert.match(js,/msg\.type==='job\.logs'/);
 assert.match(js,/msg\.type\?\.startsWith\('job\.'\)/);
 assert.doesNotMatch(js,/claimJob\(|pollOnce\(/,'browser must not run PC claim or legacy Agent polling');
 assert.match(js,/viewerId:crypto\.randomUUID\(\)|const viewerId=crypto\.randomUUID\(\)/);
});
test('iPhone SE retained: dock, 35px tabs, no simulator wrappers',()=>{
 assert.match(files['ui-v4-ios26.css'],/35px/);
 assert.match(files['ui-v4-responsive.css'],/@media\(max-width:559px\)/);
 assert.match(files['ui-v4-responsive.css'],/100dvh/);
 for(const id of ['page-desktop','page-chat','page-logs','page-settings'])
  assert.ok(html.includes('id="'+id+'"'));
 const buttons=[...html.matchAll(/data-tab="(desktop|chat|logs|settings)"/g)].map(v=>v[1]);
 assert.deepEqual(buttons,['desktop','logs','chat','settings']);
 assert.match(files['ui-v4-live.mjs'],/\/api\/ai\/logs/);
 assert.match(files['ui-v4-live.mjs'],/tokenCell/);
 assert.match(files['ui-v4-live.css'],/#page-logs \.log-card/);
 assert.ok(html.includes('id="fullscreen-control"'));
});
test('OpenAI authentication failures stay understandable in Vietnamese', async () => {
 const { jobFailureText, adminJobStatus } = await import('../public/job-errors.mjs');
 assert.equal(jobFailureText('OPENAI_AUTH_FAILED'), 'Không thể xác thực OpenAI API key (401). Vui lòng kiểm tra cấu hình API key trên PC.');
 assert.equal(jobFailureText('OPENAI_AUTH_FAILED', 403), 'Không thể xác thực OpenAI API key (403). Vui lòng kiểm tra cấu hình API key trên PC.');
 assert.match(jobFailureText('OPENAI_API_KEY_MISSING'), /Chưa cấu hình OpenAI API key/);
 assert.match(jobFailureText('MCP_SESSION_EXPIRED'), /404/);
 assert.doesNotMatch(jobFailureText('MCP_SESSION_EXPIRED'), /xác thực OpenAI API key \(401\)/);
 assert.match(files['ui-v4-live.mjs'], /jobFailureText\(turn\.error_code\)/);
 assert.match(files['app.js'], /jobFailureText\(turn\.error_code\)/);
 assert.match(adminJobStatus({ status: 'failed', errorCode: 'OPENAI_AUTH_FAILED', stage: 'codex_responses_websocket', jobId: 'dd89ce3e-8b0b-4c02-ae31-bf94847b34e9', relatedCode: 'MCP_SESSION_EXPIRED' }), /OPENAI_AUTH_FAILED · codex_responses_websocket/);
});

test('Authenticator 2FA is real Cloud Monitor UI, never a localStorage login simulation',()=>{
 for(const id of ['two-factor-login-form','two-factor-login-code',
   'two-factor-start-form','two-factor-confirm-form','two-factor-disable-form',
   'two-factor-secret','two-factor-backup-codes','two-factor-status'])
   assert.ok(html.includes('id="'+id+'"'),'missing 2FA UI '+id);
 for(const route of ['/api/2fa/login','/api/2fa/status','/api/2fa/start',
   '/api/2fa/confirm','/api/2fa/disable'])
   assert.ok(js.includes(route),'missing 2FA API '+route);
 assert.ok(js.includes('requiresTwoFactor'));
 assert.doesNotMatch(js,/localStorage\.setItem\(['"]twoFactor/);
});