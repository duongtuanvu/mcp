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
 assert.match(view,/JobArtifacts/);
 assert.match(view,/\/api\/ai\/artifacts\//);
 assert.match(hook,/job\.artifact/);
 assert.doesNotMatch(view,/dangerouslySetInnerHTML/);
});
test('Vite preserves existing Cloudflare Worker assets and builds React',async()=>{
 const vite=await read('vite.config.js'),pkg=JSON.parse(await read('package.json'));
 assert.ok(vite.includes('emptyOutDir:false'));
 assert.ok(vite.includes("outDir:path.join(dir,'public')"));
 assert.equal(pkg.dependencies.react,'19.2.0');
 assert.ok(pkg.scripts['build:frontend']);
});

test('Composer shows real attachment previews and upload hooks before dispatch',async()=>{
 const shell=await read('frontend/shell.html');
 const logic=await read('frontend/src/useMonitorApp.jsx');
 const style=await read('public/ui-v4-live.css');
 const composer=shell.slice(shell.indexOf('<form class="composer"'),shell.indexOf('</form>',shell.indexOf('<form class="composer"')));
 assert.ok(composer.indexOf('id="chat-attachments"')<composer.indexOf('class="composer-text-row"'));
 assert.ok(composer.indexOf('class="composer-text-row"')<composer.indexOf('class="composer-tools"'));
 assert.ok(composer.indexOf('id="chat-attach"')<composer.indexOf('id="chat-remote-tools"'));
 assert.ok(composer.indexOf('id="chat-remote-tools"')<composer.indexOf('id="chat-mic"'));
 assert.match(composer,/href="#i-plus"/);
 assert.match(logic,/id==='chat-attach'/);
 assert.match(logic,/onFilesSelected=/);
 assert.match(logic,/\/api\/ai\/uploads/);
 assert.match(logic,/attachmentIds/);
 assert.match(shell,/id="chat-attachments"/);
 assert.match(shell,/id="chat-files"/);
 assert.match(shell,/class="composer-tools"/);
 assert.match(shell,/class="composer-text-row"/);
 assert.match(shell,/class="composer-bottom"/);
 assert.match(style,/#page-chat \.composer:has\(#chat-text:focus\) \.composer-bottom/);
 assert.match(style,/#page-chat \.composer-bottom \.composer-tools\{display:contents\}/);
 assert.match(style,/#page-chat \.composer:has\(#chat-attachments:not\(:empty\)\)/);
 const view=await read('frontend/src/ReactViews.jsx');
 assert.match(view,/className="chat-attachment-image"/);
 assert.match(view,/className="chat-attachment-remove is-overlay"/);
 const imageBranch=view.slice(view.indexOf('files.map(item=>item.preview'),view.indexOf(':<div className="chat-attachment-item"',view.indexOf('files.map(item=>item.preview')));
 assert.doesNotMatch(imageBranch,/chat-attachment-label/,'image thumbnail must omit filename');
 assert.match(style,/#page-chat \.composer-tools/);
 assert.match(style,/#page-chat \.composer-text-row/);
 assert.match(style,/#page-chat \.chat-remote-popover/);
 assert.match(style,/#page-chat \.chat-mic-button,#page-chat \.chat-mic-button\.is-listening/);
});

test('Upload backend enforces private bucket ownership and resource caps',async()=>{
 const api=await read('src/ai-upload-api.mjs'),jobs=await read('src/ai-jobs-api.mjs');
 const worker=await read('src/worker.mjs'),migration=await read('migration-ai-uploads.sql');
 const transport=await fs.readFile(new URL('../../extensions/ai-runner-v4/client/cloud-transport.mjs',import.meta.url),'utf8');
 const agent=await fs.readFile(new URL('../../extensions/ai-runner-v4/client/pc-agent-core.mjs',import.meta.url),'utf8');
 for(const item of ['verifyAiAgentBody','verifySessionToken','owner_user_id','x-upload-sha256','MAX_FILE_BYTES','validateFileBytes','AI_UPLOADS'])
  assert.ok(api.includes(item),item);
 assert.match(api,/attachment_not_authorized/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS ai_uploads/);
 assert.match(jobs,/attachmentIds/);
 assert.match(jobs,/ai_uploads SET job_id/);
 assert.match(worker,/routeUploads/);
 assert.match(worker,/pruneUploads/);
 assert.match(transport,/downloadAttachment/);
 assert.match(transport,/createHash\('sha256'\)/);
 assert.match(agent,/stageAttachments/);
 assert.match(agent,/ATTACHMENT_DELIVERY_FAILED/);
});

test('Mobile bubble persists drag coordinates and provides a mobile-only backdrop',async()=>{
 const view=await read('frontend/src/ReactViews.jsx');
 const css=await read('public/ui-v4-mobile-bubble.css');
 assert.match(view,/onPointerDown=\{down\}/);
 assert.match(view,/onPointerMove=\{move\}/);
 assert.match(view,/onPointerUp=\{end\}/);
 assert.match(view,/onPointerCancel=\{end\}/);
 assert.match(view,/setPointerCapture/);
 assert.match(view,/requestAnimationFrame/);
 assert.match(view,/translate3d/);
 assert.match(view,/cancelAnimationFrame/);
 assert.match(view,/const box=d\.nav\.getBoundingClientRect\(\)/);
 assert.match(view,/const root=host\.getBoundingClientRect\(\)/);
 assert.match(view,/setBounds\(\{w:root\.width,h:root\.height\}\)/);
 assert.doesNotMatch(view.slice(view.indexOf(' const end=e=>{',view.indexOf('function MobileMenu')),
  view.indexOf(' const toggle=e=>{',view.indexOf('function MobileMenu'))),/d\.root\.(width|height|left|top)/,
  'pointer release cannot reuse stale viewport geometry');
 assert.doesNotMatch(view.slice(view.indexOf(' const move=e=>{',view.indexOf('function MobileMenu')),view.indexOf(' const end=e=>{',view.indexOf('function MobileMenu'))),/setPos\(/,
  'React must not rerender the whole app while the bubble is being dragged');
 assert.match(view,/moved\.current/);
 assert.match(view,/linsumi-mobile-quick-position-v1/);
 assert.match(view,/id="mobile-quick-overlay"/);
 assert.match(css,/@media\(max-width:559px\)/);
 assert.match(css,/\.mobile-quick-overlay\[hidden\]/);
 assert.match(css,/touch-action:none/);
 assert.match(css,/\.mobile-quick-panel\.is-right/);
});

test('Remote Desktop and Browser default off and are scoped per tab and job',async()=>{
 const hook=await read('frontend/src/useMonitorApp.jsx');
 const view=await read('frontend/src/ReactViews.jsx');
 const backend=await read('src/ai-jobs-api.mjs');
 const sdk=await fs.readFile(new URL('../../extensions/ai-runner-v4/lib/codex-runtime.mjs',import.meta.url),'utf8');
 const pc=await fs.readFile(new URL('../../extensions/ai-runner-v4/client/pc-agent-core.mjs',import.meta.url),'utf8');
 const transport=await fs.readFile(new URL('../../extensions/ai-runner-v4/client/cloud-transport.mjs',import.meta.url),'utf8');
 assert.match(hook,/remotePolicies=useRef/);
 assert.match(hook,/setRemoteToolsEnabled\(remotePolicies\.current\.get\(id\)===true\)/);
 assert.match(hook,/const remoteToolsEnabled=remotePolicies\.current\.get\(sourceTabId\)===true/);
 assert.match(hook,/desktopBrowserEnabled:submission\.remoteToolsEnabled/);
 assert.doesNotMatch(hook,/attachmentIds,remoteToolsEnabled:submission\.remoteToolsEnabled/,'no stale remoteToolsEnabled request field');
 assert.match(backend,/body\.desktopBrowserEnabled===true\?'remote_enabled_v1':'remote_disabled_v1'/);
 assert.match(view,/role="switch" aria-checked=\{m\.remoteToolsEnabled\}/);
 assert.match(backend,/remote_disabled_v1/);
 assert.match(backend,/remote_enabled_v1/);
 assert.match(backend,/remoteToolsPolicyV1!==true/);
 assert.match(transport,/remoteToolsPolicyV1:true/);
 assert.match(pc,/remoteToolsEnabled:job\.remoteToolsEnabled===true/);
 assert.match(sdk,/enabled: remoteToolsEnabled/);
});

test('Composer Model is between PC and Voice with active provider/model API',async()=>{
 const shell=await read('frontend/shell.html'),picker=await read('frontend/src/ChatModelPicker.jsx');
 const view=await read('frontend/src/ReactViews.jsx'),css=await read('frontend/src/chat-model-picker.css');
 const form=shell.slice(shell.indexOf('<form class="composer"'),shell.indexOf('</form>',shell.indexOf('<form class="composer"')));
 assert.ok(form.indexOf('id="chat-remote-tools"')<form.indexOf('id="chat-model-picker"'));
 assert.ok(form.indexOf('id="chat-model-picker"')<form.indexOf('id="chat-mic"'));
 assert.match(shell,/id="i-cpu"/);assert.match(view,/ChatModelPicker/);
 assert.match(picker,/fetch\('\/api\/ai\/models'/);
 assert.match(picker,/fetch\('\/api\/ai\/models\/selection'/);
  assert.match((await read('frontend/src/chat-model-options.mjs')),/p\?\.enabled/);
  assert.match((await read('frontend/src/chat-model-options.mjs')),/model\?\.enabled&&providers\.has\(model\.provider\)/);
 assert.match(css,/#page-chat \.composer-bottom \.composer-tools #chat-model-picker\{order:3/);
 assert.match(css,/max-width:calc\(100vw - 28px\)/);
 assert.doesNotMatch(picker,/dangerouslySetInnerHTML/);
});

test('Public Home and installation guide use the stable latest installer URL',async()=>{
 const landing=await read('frontend/src/PublicLanding.jsx');
 assert.ok(landing.includes("const installerHref='/download';"));
 assert.equal(landing.split('href={installerHref}').length-1,2);
 assert.ok(!landing.includes('VITE_LINSUMI_INSTALLER_URL'));
 const worker=await read('src/worker.mjs');
 assert.ok(worker.includes("path==='/download'"));
 assert.ok(worker.includes('https://download.linhsumi.io.vn/LinSuMi-Setup.exe'));
 for(const name of ['wrangler.toml','wrangler.release.toml','wrangler.staging.toml','wrangler.staging.template.toml']){
  assert.ok((await read(name)).includes('run_worker_first = ["/api/*", "/download", "/updates/*"]'));
 }
});

test('Guest Home and guides precede Login without changing authenticated application',async()=>{
 const landing=await read('frontend/src/PublicLanding.jsx');
 const styles=await read('frontend/src/public-landing.css');
 const view=await read('frontend/src/ReactViews.jsx');
 const hook=await read('frontend/src/useMonitorApp.jsx');
 assert.match(view,/import PublicLanding from '.\/PublicLanding\.jsx'/);
 assert.match(view,/id==='auth-screen'.*m\.logged\|\|!m\.publicAuthVisible/);
 assert.match(view,/location\.hash\.startsWith\('#setup='\)\?'login':'home'/);
 assert.match(view,/m\.profile\|\|m\.challenge\|\|m\.authResult/);
 assert.match(view,/!m\.logged&&!showLogin&&<PublicLanding/);
 assert.match(view,/id="public-back-home"/);
 for(const text of ['Trang chủ','Hướng dẫn cài đặt','Hướng dẫn sử dụng','Login',
  'Tải bộ cài LinSuMi','Nhấp đúp để cài đặt','Yes','Chờ trang LinSuMi tự mở',
  'Đổi tên đăng nhập và mật khẩu','Tên đăng nhập mới','Mật khẩu mới',
  'Xác nhận mật khẩu','Hoàn tất thiết lập','Workflow'])
  assert.ok(landing.includes(text),'public content missing '+text);
 assert.doesNotMatch(landing,/LinSuMi V4|bộ cài V4|V2|Provisioner|MonitorUrl|PowerShell|D1 migration|Dành cho Admin|setup-v4\.ps1|setup\.cmd/,
   'guest guidance must be user-facing, without implementation details');
 assert.match(landing,/tự thiết lập các thành phần cần thiết/);
 assert.match(landing,/bạn được đăng nhập trên trình duyệt vừa mở/);
 assert.match(landing,/mật khẩu từ 8 ký tự/);
 assert.match(styles,/grid-template-columns:minmax\(0,1fr\) auto/,'mobile header must place login at upper right');
 assert.match(styles,/overflow-x:hidden/);
 assert.match(hook,/await boot\(\)/,'existing session bootstrap preserved');
 assert.doesNotMatch(landing,/dangerouslySetInnerHTML/);
});


test('Public About shows contact and a responsive Zalo community QR',async()=>{
 const landing=await read('frontend/src/PublicLanding.jsx');
 const styles=await read('frontend/src/public-landing.css');
 assert.match(landing,/view==='about'/);
 assert.match(landing,/select\('about'\)/);
 assert.match(landing,/Dương Tuấn Vũ/);
 assert.match(landing,/tel:0936831312/);
 assert.match(landing,/https:\/\/zalo\.me\/g\/qf82kiwmexu91zc3s8tr/);
 assert.match(landing,/QRCodeSVG/);
 assert.match(landing,/zaloapp\.com\/qr\/g\/qf82kiwmexu91zc3s8tr/);
 assert.match(landing,/rel="noopener noreferrer"/);
 assert.match(styles,/\.public-about-layout/);
 assert.match(styles,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test('Log UI exposes Search, page size and role-aware details',async()=>{
 const shell=await read('frontend/shell.html');
 const view=await read('frontend/src/ReactViews.jsx');
 const hook=await read('frontend/src/useMonitorApp.jsx');
 const styles=await read('public/ui-v4-live.css');
 assert.match(shell,/id="log-search"/);
 assert.match(shell,/id="log-page-size"/);
 assert.doesNotMatch(shell,/Token của từng yêu cầu|Số dòng\/trang/);
 assert.match(view,/function LogDetailDialog/);
 assert.match(view,/m\.logData\.isAdmin/);
 assert.match(hook,/new URLSearchParams\(\{page:String\(page\),limit:String\(limit\),search\}\)/);
 assert.match(styles,/#page-logs \.log-toolbar input/);
});

test('Log is table-scroll-only with No, Prompt, User, Token, Credit, Status, Time',async()=>{
 const shell=await read('frontend/shell.html');
 const views=await read('frontend/src/ReactViews.jsx');
 const style=await read('public/ui-v4-live.css');
 const header=shell.slice(shell.indexOf('<div class="log-table-scroll"'),shell.indexOf('<tbody id="log-list"'));
 const cols=[...header.matchAll(/<th\b[^>]*>([^<]+)<\/th>/g)].map(match=>match[1]);
 assert.deepEqual(cols,['No','Prompt','User','Token','Credit','Status','Time']);
 assert.doesNotMatch(header,/<th[^>]*>PC<\/th>/);
 const rows=views.slice(views.indexOf('function LogRows({m})'),views.indexOf('function LogDetailDialog'));
 for(const item of ['log-no-cell','log-prompt-cell','log-user-cell','log-token-cell','log-credit-cell','log-status-cell','log-time-cell'])
  assert.ok(rows.includes(item),item);
 assert.ok(rows.indexOf('log-no-cell')<rows.indexOf('log-prompt-cell'));
 assert.ok(rows.indexOf('log-prompt-cell')<rows.indexOf('log-user-cell'));
 assert.ok(rows.indexOf('log-user-cell')<rows.indexOf('log-token-cell'));
 assert.ok(rows.indexOf('log-token-cell')<rows.indexOf('log-credit-cell'));
 assert.ok(rows.indexOf('log-credit-cell')<rows.indexOf('log-status-cell'));
 assert.ok(rows.indexOf('log-status-cell')<rows.indexOf('log-time-cell'));
 assert.match(rows,/m\.logData\.isAdmin&&<td/);
 assert.match(rows,/colSpan=\{m\.logData\.isAdmin\?7:6\}/);
 assert.match(rows,/className="log-token-values"/);
 assert.match(rows,/Number\(m\.logData\.page\)/);
 assert.match(rows,/Number\(m\.logData\.pageSize\)/);
 assert.match(views,/'log-page-info':\(\)=> 'Trang '/);
 const pagerLine=views.split('\n').find(line=>line.includes("'log-page-info':"))||'';
 assert.doesNotMatch(pagerLine,/yêu cầu/);
 assert.match(shell,/class="log-page-size-control"/);
 assert.match(shell,/class="log-page-size-wrap"/);
 assert.match(views,/\{n\} dòng<\/option>/);
 assert.match(style,/#page-logs \.log-page-size-control:focus-within/);
 assert.match(style,/#page-logs \.log-no-cell/);
 assert.doesNotMatch(shell,/<h1 id="settings-page-name">Cài đặt<\/h1><p>/);
 assert.doesNotMatch(style,/#page-logs \.log-table td:nth-child/);
 assert.match(rows,/\.join\('\/'\)/,'token counts are slash-separated');
 assert.match(rows,/Number\.isSafeInteger\(r\.creditsCharged\)/);
 assert.match(views,/const token=\(usage,key\)=>Number\.isFinite/);
 assert.doesNotMatch(views,/status==='cancelled'\?'≥'/);
 assert.doesNotMatch(rows,/<small>(Input|Output|Cache)<\/small>/,'labels are no longer displayed');
 assert.match(style,/#page-logs \.settings-content\{[\s\S]*?overflow:hidden!important/);
 assert.match(style,/#page-logs \.log-table-scroll\{[\s\S]*?overflow:auto/);
 assert.match(style,/#page-logs \.log-table th\{position:sticky/);
 assert.match(style,/#page-logs \.settings-content\{padding-bottom:calc\(14px/);
});

test('Public Home keeps LinSuMi brand together and feature icons inline with titles',async()=>{
 const landing=await read('frontend/src/PublicLanding.jsx');
 const styles=await read('frontend/src/public-landing.css');
 assert.doesNotMatch(landing,/LIN SUMI|Lin\s+SuMi|Lin Sumi/);
 assert.match(landing,/LinSuMi · AI DESKTOP WORKSPACE/);
 assert.match(landing,/LinSuMi · ABOUT/);
 assert.match(landing,/CỘNG ĐỒNG LinSuMi/);
 assert.match(landing,/SỬ DỤNG LinSuMi/);
 const cards=landing.slice(landing.indexOf('const cards='),landing.indexOf('export default function PublicLanding'));
 assert.match(cards,/<div className="public-feature-heading">\s*<span className="public-feature-icon"[^>]*>\{item\.icon\}<\/span>\s*<h3>\{item\.title\}<\/h3>/);
 assert.match(styles,/\.public-feature-heading\{display:flex;align-items:center;gap:13px/);
 assert.match(styles,/\.public-feature-icon\{[^}]*flex:0 0 40px/);
 assert.match(styles,/\.public-feature-card h3\{[^}]*margin:0/);
 assert.match(styles,/\.public-feature-heading\{gap:12px;margin-bottom:12px\}/);
});

test('Every public tab aligns card icons or step numbers with titles',async()=>{
 const landing=await read('frontend/src/PublicLanding.jsx');
 const styles=await read('frontend/src/public-landing.css');
 const installStart=landing.indexOf("{view==='install'&&");
 const guideStart=landing.indexOf("{view==='guide'&&");
 const aboutStart=landing.indexOf("{view==='about'&&");
 assert.ok(aboutStart>=0&&installStart>aboutStart&&guideStart>installStart);
 const install=landing.slice(installStart,guideStart);
 const guide=landing.slice(guideStart,landing.indexOf('</main>',guideStart));
 const about=landing.slice(aboutStart,installStart);
 assert.equal((install.match(/className="public-guide-heading"/g)||[]).length,5);
 for(const number of ['01','02','03','04','05']){
  assert.match(install,new RegExp('<div className="public-guide-heading"><span className="public-guide-number">'+number+'</span><h2>'));
 }
 assert.match(guide,/className="public-guide-heading"><span className="public-guide-number">\{String\(i\+1\)\.padStart\(2,'0'\)\}<\/span><h2>\{item\.title\}<\/h2>/);
 assert.match(about,/className="public-about-heading public-about-heading-person"/);
 assert.match(about,/className="public-about-heading public-about-heading-zalo"/);
 assert.match(about,/className="public-about-avatar"[^>]*>DV<\/div>\s*<h2>Dương Tuấn Vũ<\/h2>/);
 assert.match(about,/className="public-about-zalo-icon"[^>]*>Z<\/span>\s*<h2>Tham gia nhóm Zalo<\/h2>/);
 assert.match(styles,/\.public-guide-heading\{display:flex;align-items:center/);
 assert.match(styles,/\.public-about-heading\{display:flex;align-items:center/);
 assert.match(styles,/\.public-guide-number\{[^}]*flex:0 0 36px/);
 assert.doesNotMatch(landing,/LIN SUMI|Lin\s+SuMi|Lin Sumi/);
 for(const tab of ["home","install","guide","about"])assert.match(landing,new RegExp("view==='"+tab+"'"));
});

test('AI model settings render three explicit pricing values and source',async()=>{
 const component=await read('frontend/src/AiModelSettings.jsx');
 const style=await read('frontend/src/ai-model-settings.css');
 const backend=await read('src/ai-models-api.mjs');
 const migration=await read('migration-ai-model-pricing.sql');
 for(const key of ['input_usd_per_million','output_usd_per_million','cache_read_usd_per_million'])assert.ok(component.includes(key));
 assert.match(component,/\['Input',model\.input_usd_per_million\]/);
 assert.match(component,/\['Output',model\.output_usd_per_million\]/);
 assert.match(component,/\['Cache',model\.cache_read_usd_per_million\]/);
 assert.match(component,/LiteLLM/);
 assert.match(component,/no_models_with_complete_pricing/);
 assert.match(style,/\.ai-model-price-group/);
 assert.match(backend,/priceForModel\(provider,id,priceMap\)/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS ai_model_prices/);
});


test('Settings hides saved conversations card without removing chat history features',async()=>{
 const html=await read('frontend/shell.html');
 const views=await read('frontend/src/ReactViews.jsx');
 const hook=await read('frontend/src/useMonitorApp.jsx');
 assert.doesNotMatch(html,/id="conversation-library-card"/,'saved conversations card must not appear in Settings');
 assert.doesNotMatch(html,/>Hội thoại đã lưu</,'old Settings entry must remain hidden');
 assert.match(html,/id="conversation-list"/,'main conversation tabs remain available');
 assert.match(views,/function SavedHistory/,'saved history feature is preserved');
 assert.match(hook,/\/api\/ai\/conversations/,'history API remains available');
});


test('admin goes to dashboard, member keeps Chat; restricted navigation and mobile layout',async()=>{
 const [shell,hook,view,dashboard,styles]=await Promise.all([
  read('frontend/shell.html'),read('frontend/src/useMonitorApp.jsx'),
  read('frontend/src/ReactViews.jsx'),read('frontend/src/AdminDashboard.jsx'),
  read('frontend/src/admin-dashboard.css')]);
 assert.match(shell,/id="page-dashboard"[^>]*hidden/);
 assert.match(shell,/id="nav-dashboard"[^>]*data-tab="dashboard"[^>]*hidden/);
 assert.match(shell,/id="admin-dashboard"/);
 assert.match(hook,/user\.role==='admin'\?'dashboard':'chat'/);
 assert.match(hook,/tab==='dashboard'&&account\?\.role!=='admin'/);
 assert.match(view,/id==='nav-dashboard'\)props.hidden=m.account\?\.role!=='admin'/);
 assert.match(view,/m\.page==='dashboard'&&m\.account\?\.role==='admin'\?<AdminDashboard/);
 assert.match(view,/m\.account\?\.role==='admin'\?\[\['dashboard'/);
 assert.match(dashboard,/\/api\/admin\/dashboard\?period=/);
 assert.match(dashboard,/setInterval\(onVisible,60000\)/);
 for(const content of ['Hoạt động AI','Cảnh báo vận hành','Token và chi phí','PC Monitor','Jobs gần đây'])
  assert.ok(dashboard.includes(content),content);
 assert.match(styles,/@media\(max-width:559px\)/);
 assert.match(styles,/admin-dash-table-wrap\{overflow:auto/);
 assert.match(styles,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('dashboard pauses periodic D1 refresh in background and resumes on visibility',async()=>{
 const js=await read('frontend/src/AdminDashboard.jsx');
 assert.match(js,/document\.visibilityState==='visible'/);
 assert.match(js,/document\.addEventListener\('visibilitychange',onVisible\)/);
 assert.match(js,/document\.removeEventListener\('visibilitychange',onVisible\)/);
 assert.match(js,/clearInterval\(id\)/);
});

test('Chat shows outcome milestones directly without exposing internal failures and SDK traces',async()=>{
 const view=await read('frontend/src/ReactViews.jsx');
 const style=await read('public/ui-v4-live.css');
 const steps=view.slice(view.indexOf('function ActivitySteps('),view.indexOf('function JobArtifacts('));
 assert.match(steps,/buildUserProgress/);
 assert.match(steps,/progress\.map\(step/);
 assert.doesNotMatch(steps,/Chi tiết kỹ thuật|chat-progress-expand|traceFilter|EXIT_|errorCode/);
 assert.match(style,/chat-job-progress\{margin-top:6px;padding-top:0;border:0/);
 assert.match(view,/task=\{turn\.prompt\|\|''\}/);
 assert.match(view,/LinSuMi đang chuyển kết quả/);
});

test('Chat polling reconciles missed WS completion and terminal text never says processing',async()=>{
  const hook=await read('frontend/src/useMonitorApp.jsx');
  const view=await read('frontend/src/ReactViews.jsx');
  assert.match(hook,/refreshInFlight=useRef\(false\)/);
  assert.match(hook,/setInterval\(\(\)=>\{if\(jobIdRef\.current&&!document\.hidden\)/);
  assert.match(hook,/\},5000\)/);
  assert.match(view,/cloudStatus=\{m\.job\?\.id===jobId\?m\.job\.status:turn\.status\}/);
  assert.match(view,/turn\.status==='cancelled'\?'Tác vụ đã được hủy\.'/);
  assert.match(view,/turn\.status==='needs_review'\?/);
  assert.match(view,/turn\.status==='completed'\?/);
});

test('Unified Activity Log covers all 12 correlation, recovery, deduplication, sanitization and mobile scenarios across Codex, Claude and Pi',async()=>{
  const {correlateActivityEvents,filterDeveloperTrace}=await import('../frontend/src/activity-timeline.mjs');
  const style=await read('public/ui-v4-live.css');

  // 1 & 2 & 3. tool.started -> completed/failed + concurrent tools with same name matched by toolCallId out of order
  const concurrentEvents=[
    {seq:1,sourceSeq:1,at:100,type:'tool.started',payload:{toolCallId:'call-a',runtime:'pi',tool:'bash',description:'Đang chạy script Python',activity:{category:'technical',action:'python',target:'',sheet:''}}},
    {seq:2,sourceSeq:2,at:101,type:'tool.started',payload:{toolCallId:'call-b',runtime:'pi',tool:'bash',description:'Đang kiểm tra file kết quả',activity:{category:'technical',action:'verify',target:'',sheet:''}}},
    {seq:3,sourceSeq:3,at:103,type:'tool.completed',payload:{toolCallId:'call-b',runtime:'pi',tool:'bash',durationMs:2000,description:'Đã kiểm tra file kết quả',activity:{category:'technical',action:'verify',target:'',sheet:''}}},
    {seq:4,sourceSeq:4,at:105,type:'tool.failed',payload:{toolCallId:'call-a',runtime:'pi',tool:'bash',durationMs:5000,description:'Không thể chạy script Python',errorCode:'EXIT_127',errorSummary:'Không tìm thấy lệnh hoặc môi trường thực thi (mã lỗi 127)',activity:{category:'technical',action:'python',target:'',sheet:''}}},
  ];
  const resConcurrent=correlateActivityEvents({events:concurrentEvents,active:true,cloudStatus:'running'});
  assert.equal(resConcurrent.rawTools.length,2);
  const callA=resConcurrent.rawTools.find(s=>s.toolCallId==='call-a');
  const callB=resConcurrent.rawTools.find(s=>s.toolCallId==='call-b');
  assert.equal(callA.phase,'failed');
  assert.equal(callA.errorCode,'EXIT_127');
  assert.equal(callA.durationMs,5000);
  assert.equal(callB.phase,'done');
  assert.equal(callB.durationMs,2000);

  // 4 & 6. Tool failed -> recovered + Job completed after recovered tool errors
  const recoveredEvents=[
    ...concurrentEvents,
    {seq:5,sourceSeq:5,at:108,type:'tool.started',payload:{toolCallId:'call-c',runtime:'pi',tool:'bash',description:'Đang chạy script Python',activity:{category:'technical',action:'python',target:'',sheet:''}}},
    {seq:6,sourceSeq:6,at:112,type:'tool.completed',payload:{toolCallId:'call-c',runtime:'pi',tool:'bash',durationMs:4000,description:'Đã chạy script Python',activity:{category:'technical',action:'python',target:'',sheet:''}}},
    {seq:7,sourceSeq:7,at:113,type:'tool.recovered',payload:{recoveredToolErrors:1}},
    {seq:8,sourceSeq:8,at:114,type:'job.completed',payload:{resultPreview:'Done'}},
  ];
  const resRecovered=correlateActivityEvents({
    events:recoveredEvents,
    active:false,
    cloudStatus:'completed',
    artifacts:[{id:'a1',name:'linsumi_excel_benchmark.xlsx',size:84000}],
  });
  assert.equal(resRecovered.recoveredCount,1);
  assert.equal(resRecovered.unrecoveredCount,0);
  assert.equal(resRecovered.statusSummary.code,'recovered');
  assert.match(resRecovered.statusSummary.label,/Hoàn thành · Đã khắc phục lỗi/);
  assert.equal(filterDeveloperTrace(resRecovered.details,'recovered').length,1);
  assert.equal(filterDeveloperTrace(resRecovered.details,'failed').length,0);

  // 5 & 7. Tool failed -> unrecovered + Job failed with unrecovered tool error
  const unrecoveredEvents=[
    {seq:1,sourceSeq:1,at:200,type:'tool.started',payload:{toolCallId:'claude-1',runtime:'claude',tool:'Bash',description:'Đang chạy script Python',activity:{category:'technical',action:'python',target:'',sheet:''}}},
    {seq:2,sourceSeq:2,at:205,type:'tool.failed',payload:{toolCallId:'claude-1',runtime:'claude',tool:'Bash',description:'Không thể chạy script Python',errorCode:'ASSERTION_FAILED',errorSummary:'Kiểm tra dữ liệu/công thức chưa khớp điều kiện (AssertionError)',activity:{category:'technical',action:'python',target:'',sheet:''}}},
    {seq:3,sourceSeq:3,at:206,type:'job.failed',payload:{errorCode:'PI_TOOL_FAILED'}},
  ];
  const resUnrecovered=correlateActivityEvents({events:unrecoveredEvents,active:false,cloudStatus:'failed'});
  assert.equal(resUnrecovered.recoveredCount,0);
  assert.equal(resUnrecovered.unrecoveredCount,1);
  assert.equal(resUnrecovered.lastUnrecovered.errorCode,'ASSERTION_FAILED');
  assert.equal(resUnrecovered.statusSummary.code,'failed');
  assert.equal(resUnrecovered.statusSummary.label,'Thất bại');
  assert.equal(filterDeveloperTrace(resUnrecovered.details,'failed').length,1);

  // 8. Job cancelled while running
  const cancelledEvents=[
    {seq:1,sourceSeq:1,at:300,type:'tool.started',payload:{toolCallId:'codex-1',runtime:'codex',tool:'excel_update',description:'Đang cập nhật bảng tính "Orders.xlsx"',activity:{category:'spreadsheet',action:'update',target:'Orders.xlsx',sheet:'Summary'}}},
    {seq:2,sourceSeq:2,at:302,type:'job.cancel.requested',payload:{}},
    {seq:3,sourceSeq:3,at:303,type:'job.cancelled',payload:{}},
  ];
  const resCancelled=correlateActivityEvents({events:cancelledEvents,active:false,cloudStatus:'cancelled'});
  assert.equal(resCancelled.statusSummary.code,'cancelled');
  assert.equal(resCancelled.statusSummary.label,'Đã hủy');

  // 9. WebSocket reconnect & duplicate events (sourceSeq / seq deduplication)
  const dupEvents=[
    {seq:10,at:400,type:'tool.started',payload:{toolCallId:'dup-1',tool:'Read',description:'Đang đọc file "SKILL.md"',activity:{category:'file',action:'read',target:'SKILL.md',sheet:''}}},
    {seq:1,sourceSeq:10,at:400,type:'tool.started',payload:{toolCallId:'dup-1',tool:'Read',description:'Đang đọc file "SKILL.md"',activity:{category:'file',action:'read',target:'SKILL.md',sheet:''}}},
    {seq:2,sourceSeq:10,at:400,type:'tool.started',payload:{toolCallId:'dup-1',tool:'Read',description:'Đang đọc file "SKILL.md"',activity:{category:'file',action:'read',target:'SKILL.md',sheet:''}}},
    {seq:3,sourceSeq:11,at:401,type:'tool.completed',payload:{toolCallId:'dup-1',tool:'Read',description:'Đã đọc file "SKILL.md"',activity:{category:'file',action:'read',target:'SKILL.md',sheet:''}}},
    {seq:4,sourceSeq:11,at:401,type:'tool.completed',payload:{toolCallId:'dup-1',tool:'Read',description:'Đã đọc file "SKILL.md"',activity:{category:'file',action:'read',target:'SKILL.md',sheet:''}}},
  ];
  const resDup=correlateActivityEvents({events:dupEvents,active:false,cloudStatus:'completed'});
  assert.equal(resDup.rawTools.length,1);
  assert.equal(resDup.rawTools[0].phase,'done');

  // 10. Historical events missing new metadata fields (backward compatibility)
  const legacyEvents=[
    {seq:1,at:500,type:'tool.started',payload:{tool:'excel_update',description:'Đang cập nhật bảng tính "Legacy.xlsx"',activity:{category:'spreadsheet',action:'update',target:'Legacy.xlsx',sheet:'Data'}}},
    {seq:2,at:503,type:'tool.completed',payload:{tool:'excel_update',description:'Đã cập nhật bảng tính "Legacy.xlsx"',activity:{category:'spreadsheet',action:'update',target:'Legacy.xlsx',sheet:'Data'}}},
  ];
  const resLegacy=correlateActivityEvents({events:legacyEvents,active:false,cloudStatus:'completed'});
  assert.equal(resLegacy.rawTools.length,1);
  assert.equal(resLegacy.rawTools[0].phase,'done');
  assert.equal(resLegacy.rawTools[0].durationMs,3000);
  assert.equal(resLegacy.meaningful[0].label,'Cập nhật bảng tính "Legacy.xlsx" (sheet Data)');

  // 11. Sanitization of sensitive data in UI correlation
  const secretEvents=[
    {seq:1,sourceSeq:1,at:600,type:'tool.failed',payload:{tool:'bash',description:'Không thể chạy Bearer secret_jwt_token_123',errorCode:'EXIT_1',errorSummary:'Lỗi với sk-abcdef1234567890abcdef và api_key=top_secret'}},
  ];
  const resSecret=correlateActivityEvents({events:secretEvents,active:false,cloudStatus:'failed'});
  const dumped=JSON.stringify(resSecret);
  assert.doesNotMatch(dumped,/secret_jwt_token_123|sk-abcdef1234567890abcdef|top_secret/);

  // 12. Mobile 375px layout rules in CSS
  assert.match(style,/\.chat-progress-overview\{display:flex;flex-wrap:wrap/);
  assert.match(style,/\.chat-trace-filters\{display:flex;flex-wrap:wrap/);
  assert.match(style,/overflow-wrap:anywhere/);
});

test('Chat Model picker displays one enabled-model menu and preserves server-side Pi/runtime selection',async()=>{
 const picker=await read('frontend/src/ChatModelPicker.jsx');
 const source=await read('frontend/src/chat-model-options.mjs');
 const css=await read('frontend/src/chat-model-picker.css');
 assert.match(picker,/selectableChatModels\(catalog\)/);
 assert.match(picker,/aria-label="Danh sách model AI"/);
 assert.match(picker,/role="menuitemradio"/);
 assert.match(picker,/key=\{item\.provider\+':'\+item\.model\}/);
 assert.match(picker,/item\.providerLabel/);
 assert.match(picker,/JSON\.stringify\(\{provider:item\.provider,model:item\.model\}\)/);
 assert.doesNotMatch(picker,/Chọn AI Provider|setProvider|chat-model-back|providers\.map/);
 assert.match(source,/catalog\?\.piEnabled===true/);
 assert.match(source,/providers\.has\(model\.provider\)/);
 assert.match(css,/max-width:calc\(100vw - 28px\)/);
});

test('completed file jobs show delivery status even after AI terminal state',async()=>{
 const view=await read('frontend/src/ReactViews.jsx');
 const hook=await read('frontend/src/useMonitorApp.jsx');
 const history=await read('src/chat-history-api.mjs');
 const jobs=await read('src/ai-jobs-api.mjs');
 assert.match(history,/artifact_expected/);
  assert.match(history,/status:received>=expected\?'delivered':/);
  assert.match(history,/Number\(turn\.finished_at\|\|0\)\+3\*24\*60\*60<=t\?'expired':'pending'/);
 assert.match(jobs,/artifactsExpected/);
 assert.match(view,/ArtifactDeliveryStatus/);
 assert.match(view,/Đang gửi file kết quả/);
 assert.match(hook,/const pendingDelivery=turns\.some/);
 assert.match(hook,/\},15000\)/);
});
