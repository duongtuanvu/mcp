import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const file=p=>fs.readFile(new URL(p,root),'utf8');
const [shell,entry,main,view,logic,styles,ios,responsive,worker]=await Promise.all([
 'frontend/shell.html','public/index.html','frontend/src/main.tsx','frontend/src/ReactViews.jsx',
 'frontend/src/useMonitorApp.jsx','public/ui-v4-live.css','public/ui-v4-ios26.css',
 'public/ui-v4-responsive.css','src/worker.mjs'
].map(file));
test('React handles all V4 views and old JS controller is not loaded',()=>{
 assert.match(shell,/<main class="app" id="linsumi-app" hidden>/);
 assert.match(shell,/<section id="auth-screen"/);
 assert.match(main,/MonitorView/);
 assert.doesNotMatch(main,/ui-v4-live\.mjs/);
 assert.match(view,/useMonitorApp/);
 assert.match(entry,/react-assets\/|\/src\/main\.tsx/);
 for(const path of ['ui-v4-styles.css','ui-v4-ios26.css','ui-v4-responsive.css','ui-v4-live.css'])
  assert.ok(entry.includes('href="/'+path+'"'),path);
 // Legacy static HTML controller was replaced by the React application.
 // Its removal must not affect the active public entrypoint.
});
test('auth, 2FA, recovery and device permissions use existing authenticated endpoints',()=>{
 for(const id of ['login-form','username','password','account-setup-form','force-password-form',
 'recovery-form','create-form','auth-result','logout','password-form','rotate-recovery-form',
 'two-factor-login-form','two-factor-login-code','two-factor-enable',
 'two-factor-disable-form','two-factor-backup-codes','two-factor-status'])
  assert.ok(shell.includes('id="'+id+'"'),id);
 for(const route of ['/api/login','/api/me','/api/logout','/api/setup/credentials','/api/password',
 '/api/recovery/reset','/api/recovery/rotate','/api/accounts/from-device','/api/2fa/login',
 '/api/2fa/status','/api/2fa/start','/api/2fa/confirm','/api/2fa/disable'])
  assert.ok(logic.includes(route),route);
 assert.match(logic,/credentials:'same-origin'/);
 assert.match(view,/function TwoFactorSetupModal/);
 assert.match(view,/id="two-factor-confirm-form"/);
 assert.match(view,/id="two-factor-secret"/);
 assert.doesNotMatch(logic,/demo-user|demo-only|MockCodex|localStorage\.setItem\('twoFactor/);
});
test('chat React UI retains idempotent job submission and tabs',()=>{
 for(const id of ['conversation-list','new-chat','chat-text','composer','messages'])
  assert.ok(shell.includes('id="'+id+'"'),id);
 for(const name of ['function ChatMessages','function Tabs','function SavedHistory'])
  assert.ok(view.includes(name),name);
 for(const route of ['/api/ai/conversations','/api/ai/jobs'])assert.ok(logic.includes(route));
 assert.match(logic,/pendingKey='linsumi-pending-chat-submission'/);
 assert.match(logic,/recover\(submission\)/);
 assert.match(logic,/crypto\.randomUUID/);
 assert.match(logic,/writeSession\('linsumi-ai-active-conversation'/);
 assert.doesNotMatch(view,/dangerouslySetInnerHTML|innerHTML\s*=/);
});
test('screen, events, logs and WebSocket viewer remain session bound',()=>{
 for(const id of ['live-screen-frame','screen-play','screen-state-label','fullscreen-control',
 'pc-options','pc-button','pc-name','pc-status-dot','offline-mask','job-actions-dialog',
 'job-event-timeline','page-logs'])assert.ok(shell.includes('id="'+id+'"'),id);
 for(const route of ['/api/devices','/api/screen/','/api/ai/ws/viewer','/api/ai/jobs/','/api/ai/logs'])
  assert.ok(logic.includes(route),route);
 assert.match(logic,/socket\.onmessage=/);
 assert.match(logic,/type:'screen\.start'/);
 assert.match(logic,/type:'screen\.stop'/);
 assert.match(logic,/job\.logs/);
 assert.doesNotMatch(logic,/\/api\/screen\/agent\/demand|claimJob\(|pollOnce\(/);
 assert.match(logic,/viewerId=crypto\.randomUUID/);
});
test('mobile iPhone SE and Neon/Linear layout contracts are preserved',()=>{
 assert.match(ios,/35px/);
 assert.match(responsive,/@media\(max-width:559px\)/);
 assert.match(responsive,/100dvh/);
 for(const id of ['page-desktop','page-chat','page-logs','page-settings'])
  assert.ok(shell.includes('id="'+id+'"'),id);
 assert.deepEqual([...shell.matchAll(/data-tab="(desktop|chat|logs|settings)"/g)].map(v=>v[1]),
 ['desktop','logs','chat','settings']);
 assert.match(styles,/#page-logs \.log-card/);
 assert.match(view,/function MobileMenu/);
 assert.match(view,/function LogRows/);
});
test('production Worker routing is retained',()=>{
 assert.match(worker,/routeAiWebsocketRequest/);
 assert.match(worker,/\/api\/|api\//);
});
