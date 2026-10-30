// LinSuMi V4 Cloud Monitor UI — same approved Liquid Glass markup, live backend adapter.
// Never trust local browser storage as an authorization source.
import { adminJobStatus, jobFailureText } from './job-errors.mjs';
const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const escapeTime=t=>new Date((Number(t)||Math.floor(Date.now()/1000))*1000).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
const node=(tag,className='',value='')=>{const el=document.createElement(tag);if(className)el.className=className;el.textContent=value;return el;};
const icon=(name)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','icon');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#i-'+name);svg.append(use);return svg;};
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const terminal=new Set(['completed','failed','cancelled','needs_review']);
const authenticatedMessage='Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
let devices=[],activeDevice='',sessionsOnline=new Map(),conversations=[],tabs=[],activeConversation=null;
let activeJob=null,activeJobConversation=null,eventsAfter=0,events=new Map(),approvalId=null;
let timelineJobId=null,timelineConversationId=null,cancelingJobId=null;
let messagesVersion=0,refreshTimer=null,screenTimer=null,screenKeep=null,screenWatch=null,frameUrl=null,socket=null,socketGeneration=0,socketRetry=null;
let initialized=false,runningJob=false,tab='desktop',socketOnline=false,changedAt=0,needsProfileSetup=false;
let authResult={};
let twoFactorChallenge=null;
const inFlight=new Set();
function toast(text,error=false){
  const el=$('#toast');el.textContent=text;el.classList.add('visible');el.classList.toggle('error',error);
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('visible'),4000);
}
function errorLabel(e){
 const labels={pc_offline:'PC Agent chưa kết nối WebSocket với Cloudflare. Yêu cầu chưa được chạy.',pc_agent_rejected:'PC Agent đang kết nối nhưng không nhận được job. Vui lòng kiểm tra Agent.',pc_delivery_unconfirmed:'Cloudflare chưa xác nhận PC Agent đã nhận job. Vui lòng kiểm tra trạng thái trước khi gửi lại.',invalid_credentials:'Tên tài khoản hoặc mật khẩu không đúng.',too_many_attempts:'Thao tác quá nhiều lần, hãy thử lại sau.',conversation_busy_or_needs_review:'Cuộc trò chuyện có job chưa hoàn thành.',conversation_not_found:'Không tìm thấy cuộc trò chuyện.',invalid_session:authenticatedMessage,device_not_owned:'PC không thuộc tài khoản.',username_exists:'Tên đăng nhập đã có người sử dụng.',recovery_code_invalid:'Mã dự phòng không hợp lệ.',invalid_two_factor_code:'Mã Authenticator không đúng, đã dùng hoặc hết hạn.',invalid_two_factor_challenge:'Phiên xác thực đã hết hạn. Đăng nhập lại.',two_factor_setup_expired:'Thiết lập đã hết hạn. Vui lòng bắt đầu lại.',two_factor_login_required:'Tài khoản đã bật 2FA. Vui lòng đăng nhập bằng mật khẩu và Authenticator.'};
 return labels[e.message]||e.message||'Có lỗi kết nối';
}
async function api(route,{method='GET',data,timeout=12000}={}){
 const response=await fetch(route,{method,credentials:'same-origin',cache:'no-store',
   headers:data===undefined?{}:{'content-type':'application/json'},
   body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(timeout)});
 let value;try{value=await response.json();}catch{value={};}
 if(!response.ok){
   const e=new Error(value.error||('HTTP_'+response.status));e.status=response.status;
   if(response.status===401&&value.error==='unauthorized'&&$('#linsumi-app')&&!$('#linsumi-app').hidden){void showLogin();}
   throw e;
 }
 return value;
}
async function safe(promise){try{return await promise;}catch(e){toast(errorLabel(e),true);return null;}}
const authMsg=message=>{$('#auth-message').textContent=message;};
function showLogin(){
 stopStream();closeSocket();clearTimeout(refreshTimer);refreshTimer=null;
 $('#auth-screen').hidden=false;$('#linsumi-app').hidden=true;initialized=false;
 $('#auth-screen').classList.remove('needs-setup');
 $('#account-setup-panel').hidden=true;$('#force-password-panel').hidden=true;
  twoFactorChallenge=null;$('#two-factor-login-form').hidden=true;$('#login-form').hidden=false;$('#two-factor-login-form').reset();
  $('#two-factor-setup').hidden=true;$('#two-factor-backups').hidden=true;
  $('#two-factor-secret').textContent='';$('#two-factor-backup-codes').textContent='';
  $('#two-factor-uri').removeAttribute('href');
 $('body').classList.remove('signed-in');
}
let providerPreference='codex';
async function loadProviderSettings(){
  const settings=await api('/api/ai/provider-settings');
  providerPreference=settings.provider==='claude'?'claude':'codex';
  $('#ai-provider-select').value=providerPreference;
}
$('#ai-provider-select').addEventListener('change',e=>void safe((async()=>{
  const selected=e.target.value;
  if(!['codex','claude'].includes(selected))return;
  e.target.disabled=true;
  try{
    const saved=await api('/api/ai/provider-settings',{method:'POST',data:{provider:selected}});
    providerPreference=saved.provider;
    toast('Đã lưu Agent SDK mặc định. Chat hiện tại sẽ không đổi.');
  }catch(err){e.target.value=providerPreference;throw err;}
  finally{e.target.disabled=false;}
})()));
function showDashboard(user){
 $('#auth-screen').hidden=true;$('#linsumi-app').hidden=false;initialized=true;
 $('#auth-screen').classList.remove('needs-setup');
 $('body').classList.add('signed-in');
 $('#account-name').textContent='Tài khoản: '+String(user.username||'');
  void refreshTwoFactorStatus().catch(()=>{});
  void safe(loadProviderSettings());
 navigate('chat',{animate:false});
}
function showResult(title,details){
 $('#auth-result-title').textContent=title;
 $('#auth-result-content').textContent=details;
 $('#auth-result').hidden=false;
}
function setupRedirect(message,kind='username',username=''){
 authMsg(message);
 $('#auth-screen').classList.add('needs-setup');
 $('#account-setup-panel').hidden=kind!=='username';$('#force-password-panel').hidden=kind!=='password';
 if(kind==='username'){$('#account-setup-prompt').textContent=message;$('#setup-username').value=username.startsWith('pc_')?'':username;}
}
const logStatus={queued:'Đang chờ',claimed:'Đã nhận',running:'Đang chạy',verifying:'Đang kiểm tra',completed:'Hoàn thành',failed:'Lỗi',cancelled:'Đã hủy',needs_review:'Cần xem lại',waiting_approval:'Chờ quyền'};
function tokenCell(usage,field,status){
 if(!usage||typeof usage!=='object'||!Object.hasOwn(usage,field)||typeof usage[field]!=='number')return '—';
 // Cancelled turns may not have final SDK billing usage. Show only recorded
 // counts as a lower bound, never pretend incomplete counters are final.
 return status==='cancelled'?'≥'+String(usage[field]):String(usage[field]);
}
function renderLog(row){
 const tr=node('tr','log-row');
 if(row.status==='cancelled'&&row.usage)
   tr.title='Token đã ghi nhận đến lúc hủy; có thể chưa bao gồm lượt xử lý cuối.';
 const when=Number(row.createdAt)?new Date(row.createdAt*1000).toLocaleString('vi-VN'):'—';
 const values=[when,row.deviceName||'—',row.provider==='claude'?'Claude':'Codex',row.promptPreview||'—',logStatus[row.status]||row.status||'—',
   tokenCell(row.usage,'input_tokens',row.status),tokenCell(row.usage,'output_tokens',row.status),tokenCell(row.usage,'cached_input_tokens',row.status)];
 for(const value of values)tr.append(node('td','',String(value)));
 return tr;
}
let logPage=1,logPageSize=10,logRequestSeq=0;
async function loadLogs(page=logPage){
 const current=++logRequestSeq;
 const data=await api('/api/ai/logs?page='+page+'&limit='+logPageSize);
 if(current!==logRequestSeq)return;
 logPage=data.page||page;
 const host=$('#log-list');host.replaceChildren();
 for(const row of data.logs||[])host.append(renderLog(row));
 if(!host.childElementCount){
  const empty=node('tr','');const cell=node('td','log-empty','Chưa có yêu cầu nào.');cell.colSpan=8;empty.append(cell);host.append(empty);
 }
 const total=Number(data.total)||0,pages=Math.max(1,Number(data.totalPages)||1);
 $('#log-page-info').textContent='Trang '+logPage+' / '+pages+' · '+total+' yêu cầu';
 $('#log-prev').disabled=logPage<=1;
 $('#log-next').disabled=logPage>=pages;
}
$('#log-page-size').addEventListener('change',e=>{logPageSize=Number(e.target.value)||10;void safe(loadLogs(1));});
$('#log-prev').addEventListener('click',()=>{if(logPage>1)void safe(loadLogs(logPage-1));});
$('#log-next').addEventListener('click',()=>void safe(loadLogs(logPage+1)));
function navigate(target,{animate=true}={}){
 if(target==='desktop')target='chat'; // Temporarily disabled Live Desktop.
 if(!['chat','settings','logs'].includes(target))return;
 if(target==='logs')void safe(loadLogs(1));
 const leaving=$('#page-'+tab),arriving=$('#page-'+target);
 if(leaving===arriving&&arriving?.classList.contains('is-current'))return;
 tab=target;
 $$('.page').forEach(page=>{page.hidden=page!==arriving;page.classList.toggle('is-current',page===arriving);page.classList.remove('is-leaving');});
 $$('.bottom-tab').forEach(button=>{const yes=button.dataset.tab===target;button.classList.toggle('active',yes);if(yes)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
 if(target!=='desktop')closePcOptions();
 if(target==='chat'){$('#messages').scrollTop=$('#messages').scrollHeight;}
}
// PC selection remains in device settings; no selector in Chat header.
document.querySelectorAll('.bottom-tab').forEach(button=>button.addEventListener('click',()=>navigate(button.dataset.tab)));

$('#reveal').addEventListener('click',()=>{const field=$('#password'),visible=field.type==='password';field.type=visible?'text':'password';$('#reveal').textContent=visible?'Ẩn':'Hiện';});
$('#open-recovery').addEventListener('click',event=>{event.preventDefault();$('#recover-panel').open=true;$('#recovery-username').focus();});

$('#account-setup-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const username=$('#setup-username').value.trim(),password=$('#setup-password').value;
 if(password!==$('#setup-password-confirm').value)throw Error('Hai mật khẩu chưa trùng nhau.');
 await api('/api/setup/credentials',{method:'POST',data:{username,password}});
 $('#account-setup-form').reset();await boot();
})());});
$('#force-password-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 await api('/api/password',{method:'POST',data:{oldPassword:$('#force-old-password').value,newPassword:$('#force-new-password').value}});
 $('#force-password-form').reset();showLogin();authMsg('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
})());});
$('#login-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const username=$('#username').value.trim(),password=$('#password').value;
 const response=await api('/api/login',{method:'POST',data:{username,password}});
 $('#password').value='';authMsg('');
 if(response.requiresTwoFactor){
   twoFactorChallenge=response.challenge;
   $('#login-form').hidden=true;$('#two-factor-login-form').hidden=false;
   $('#two-factor-login-code').focus();
   authMsg('Nhập mã từ ứng dụng Authenticator hoặc mã dự phòng.');
   return;
 }
 await boot();
})());});
$('#two-factor-login-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 if(!twoFactorChallenge)throw Error('Phiên xác minh đã hết hạn. Hãy đăng nhập lại.');
 const code=$('#two-factor-login-code').value.trim().toLowerCase();
 await api('/api/2fa/login',{method:'POST',data:{challenge:twoFactorChallenge,code}});
 twoFactorChallenge=null;$('#two-factor-login-form').reset();$('#two-factor-login-form').hidden=true;
 $('#login-form').hidden=false;authMsg('');await boot();
})());});
$('#two-factor-login-back').addEventListener('click',()=>{
 twoFactorChallenge=null;$('#two-factor-login-form').reset();
 $('#two-factor-login-form').hidden=true;$('#login-form').hidden=false;authMsg('');
});
$('#auth-result-continue').addEventListener('click',()=>{authResult={};$('#auth-result').hidden=true;if(initialized){$('#auth-screen').hidden=true;$('#linsumi-app').hidden=false;}else{$('#auth-screen').hidden=false;$('#username').focus();}});
$('#create-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const r=await api('/api/accounts/from-device',{method:'POST',data:{code:$('#initial-code').value.trim().toLowerCase(),displayName:$('#initial-device-name').value.trim()}});
 showResult('Lưu thông tin đăng nhập an toàn','Tài khoản: '+r.username+'\nMật khẩu tạm thời: '+r.temporaryPassword+'\nMã dự phòng: '+r.recoveryCode);
 $('#create-form').reset();$('#create-panel').open=false;
})());});
$('#recovery-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const r=await api('/api/recovery/reset',{method:'POST',data:{username:$('#recovery-username').value.trim(),recoveryCode:$('#recovery-code').value.trim().toLowerCase(),newPassword:$('#recovery-password').value}});
 showResult('Mã dự phòng mới · Chỉ hiển thị một lần',r.recoveryCode);$('#recovery-form').reset();$('#recover-panel').open=false;
})());});
$('#logout').addEventListener('click',()=>{void safe((async()=>{
 await api('/api/logout',{method:'POST',data:{}});
 sessionStorage.removeItem('linsumi-ai-active-conversation');sessionStorage.removeItem('linsumi-ai-active-job');
 conversations=[];tabs=[];activeConversation=null;activeJob=null;showLogin();toast('Đã đăng xuất.');
})());});
$('#password-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 await api('/api/password',{method:'POST',data:{oldPassword:$('#old-password').value,newPassword:$('#new-password-input').value}});
 $('#password-form').reset();toast('Đã thay đổi mật khẩu. Đăng nhập lại.');showLogin();
})());});
$('#rotate-recovery-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const r=await api('/api/recovery/rotate',{method:'POST',data:{password:$('#rotate-recovery-password').value}});
 $('#rotate-recovery-form').reset();showResult('Mã dự phòng mới · Lưu lại trước khi đóng',r.recoveryCode);
 $('#auth-screen').hidden=false;$('#linsumi-app').hidden=true;
})());});
async function refreshTwoFactorStatus(){
 const status=await api('/api/2fa/status');
 $('#two-factor-start-form').hidden=status.enabled;
 $('#two-factor-disable-form').hidden=!status.enabled;
 $('#two-factor-status').textContent=status.enabled
   ?'Đã bật xác thực hai bước · còn '+status.backupRemaining+' mã dự phòng chưa dùng.'
   :status.pending?'Chưa hoàn tất thiết lập. Vui lòng bắt đầu lại để nhận khóa mới.'
   :'Chưa bật xác thực hai bước.';
 if(!status.enabled)$('#two-factor-backups').hidden=true;
}
$('#two-factor-start-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const out=await api('/api/2fa/start',{method:'POST',data:{password:$('#two-factor-start-password').value}});
 $('#two-factor-start-form').reset();
 $('#two-factor-secret').textContent=out.secret;
 $('#two-factor-uri').href=out.uri;
 $('#two-factor-setup').hidden=false;
 $('#two-factor-confirm-code').focus();
 toast('Đã tạo khóa. Hãy lưu vào ứng dụng Authenticator.');
})());});
$('#two-factor-confirm-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const out=await api('/api/2fa/confirm',{method:'POST',data:{code:$('#two-factor-confirm-code').value.trim()}});
 $('#two-factor-confirm-form').reset();
 $('#two-factor-secret').textContent='';$('#two-factor-uri').removeAttribute('href');
 $('#two-factor-setup').hidden=true;
 $('#two-factor-backup-codes').textContent=out.backupCodes.join('\n');
 $('#two-factor-backups').hidden=false;
 await refreshTwoFactorStatus();
 $('#two-factor-backups').hidden=false;
 toast('Đã bật 2FA. Hãy lưu mã dự phòng ngay.');
})());});
$('#two-factor-backups-done').addEventListener('click',()=>{
 $('#two-factor-backup-codes').textContent='';$('#two-factor-backups').hidden=true;
 toast('Đã ẩn mã dự phòng.');
});
$('#two-factor-disable-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const password=$('#two-factor-disable-password').value,code=$('#two-factor-disable-code').value.trim().toLowerCase();
 await api('/api/2fa/disable',{method:'POST',data:{password,code}});
 $('#two-factor-disable-form').reset();$('#two-factor-setup').hidden=true;
 $('#two-factor-secret').textContent='';$('#two-factor-backup-codes').textContent='';
 await refreshTwoFactorStatus();toast('Đã tắt xác thực hai bước.');
})());});
$('#refresh-devices').addEventListener('click',()=>{void safe(loadDevices(true));});
$('#claim-form').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 const data={code:$('#claim-code').value.trim().toLowerCase()};
 if($('#recovery-device').value)data.recoverDeviceId=$('#recovery-device').value;
 else data.displayName=$('#device-name').value.trim();
 await api('/api/device-claims/approve',{method:'POST',data});
 $('#claim-code').value='';await loadDevices();toast('Đã liên kết hoặc khôi phục PC.');
})());});
// One appearance preference for Login and the authenticated workspace.
const supportedThemes=new Set(['light','dark','neon']);
function applyTheme(value,persist=false){
 const theme=supportedThemes.has(value)?value:'light';
 document.body.dataset.theme=theme;
 document.documentElement.style.colorScheme=theme==='light'?'light':'dark';
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.setAttribute('content',theme==='neon'?'#080e22':theme==='dark'?'#141e30':'#f7f9ff');
 $$('.theme-switch button[data-theme]').forEach(button=>{
  const selected=button.dataset.theme===theme;
  button.classList.toggle('selected',selected);
  button.setAttribute('aria-pressed',String(selected));
 });
 if(persist){try{localStorage.setItem('linsumi-ui-theme',theme);}catch{}}
}
$$('.theme-switch button[data-theme]').forEach(button=>
 button.addEventListener('click',()=>applyTheme(button.dataset.theme,true))
);
let savedTheme='light';
try{savedTheme=localStorage.getItem('linsumi-ui-theme')||'light';}catch{}
applyTheme(savedTheme);
function renderDevices(){
 const options=$('#pc-options'),settings=$('#settings-device-list'),recovery=$('#recovery-device');
 options.replaceChildren();settings.replaceChildren();recovery.replaceChildren(new Option('Thêm PC mới',''));
 for(const d of devices){
  const id=d.id,selected=id===activeDevice,online=sessionsOnline.get(id)===true;
  const button=node('button','pc-option'+(selected?' selected':''));button.type='button';button.dataset.pc=id;button.role='option';button.setAttribute('aria-selected',String(selected));
  button.append(node('span','small-state'+(online?' online':' offline')),node('span','',d.display_name||'My PC'));
  button.addEventListener('click',()=>{selectDevice(id);closePcOptions();});options.append(button);
  const row=node('div','setting-inline');row.append(node('span','',d.display_name||'PC'),node('span',online?'● Online':'● Offline',online?'green-text':'dim-text'));settings.append(row);
  recovery.add(new Option(d.display_name||'PC',id));
 }
 $('#pc-name').textContent=devices.find(d=>d.id===activeDevice)?.display_name||'Chọn PC';
 $('#pc-status-dot').classList.toggle('offline',sessionsOnline.get(activeDevice)!==true);
 $('#offline-mask').hidden=devices.length===0?false:sessionsOnline.get(activeDevice)===true;
}
function closePcOptions(){$('#pc-options').hidden=true;$('#pc-button').setAttribute('aria-expanded','false');}
$('#pc-button').addEventListener('click',()=>{$('#pc-options').hidden=!$('#pc-options').hidden;$('#pc-button').setAttribute('aria-expanded',String(!$('#pc-options').hidden));});
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.pc-dropdown-container'))closePcOptions();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closePcOptions();});
function selectDevice(id){
 if(!devices.some(d=>d.id===id))return;
 if(activeDevice===id){renderDevices();return;}
 stopStream();closeSocket();activeDevice=id;
 try{sessionStorage.setItem('linsumi-selected-device',id);}catch{}
 renderDevices();connectSocket();
 // Jobs and conversations are pinned to their original PC. Switching the live PC does not silently retarget a conversation.
}
async function loadDevices(preserve=true){
 const response=await api('/api/devices');devices=response.devices||[];
 const wanted=preserve?(activeDevice||sessionStorage.getItem('linsumi-selected-device')):null;
 if(!devices.some(d=>d.id===wanted))activeDevice=devices[0]?.id||'';
 else activeDevice=wanted;
 renderDevices();
 if(activeDevice)connectSocket();
}
function keepAlive(){clearTimeout(refreshTimer);refreshTimer=null; /* No idle HTTP activity polling. */}
async function refreshActivity(){
 if(!initialized)return;
 const [live,history]=await Promise.all([
  api('/api/activity/live',{timeout:9000}),
  api('/api/activity/events?limit=12'+(activeDevice?'&deviceId='+encodeURIComponent(activeDevice):''),{timeout:9000})
 ]);
 for(const d of live.devices||[])sessionsOnline.set(d.id,Boolean(d.online));
 renderDevices();
 const entries=history.events||[],calls=live.calls||[],list=$('.timeline');list.replaceChildren();
 const items=calls.filter(c=>!activeDevice||c.device_id===activeDevice).map(c=>({
   at:Number(c.started_at)||Math.floor(Date.now()/1000),description:'Đang xử lý: '+String(c.tool_name||'AI task').slice(0,60),running:true
 }));
 for(const e of entries)items.push({
  at:Number(e.event_time)||Math.floor(Date.now()/1000),
  description:String(e.tool_name||e.event_type||'Thao tác AI').slice(0,75),running:e.event_type==='started'
 });
 items.sort((a,b)=>b.at-a.at);
 if(!items.length){const li=node('li','timeline-line', 'Chưa có hoạt động AI.');list.append(li);}
 for(const item of items.slice(0,12)){
  const li=node('li','timeline-line'+(item.running?' current':''));const p=node('span','timeline-point'),time=node('time','',escapeTime(item.at)),title=node('span','activity-text',item.description);
  li.append(p,time,title);if(!item.running)li.append(icon('check'));else li.append(node('span','running-dot'));list.append(li);
 }
 $('#activity-hint').textContent='Cập nhật lúc '+new Date().toLocaleTimeString('vi-VN');
}
function closeSocket(){
 socketGeneration++;if(socketRetry){clearTimeout(socketRetry);socketRetry=null;}
 if(socket){const current=socket;socket=null;current.onclose=null;current.close();}
 socketOnline=false;
}
function connectSocket(){
 if(!initialized||!activeDevice)return;
 if(socket&&socket.readyState<=1&&socket.deviceId===activeDevice)return;
 closeSocket();const generation=socketGeneration;
 const uri=new URL('/api/ai/ws/viewer',location.href);uri.protocol=uri.protocol==='https:'?'wss:':'ws:';uri.searchParams.set('deviceId',activeDevice);
 const ws=new WebSocket(uri.href);ws.deviceId=activeDevice;socket=ws;
 ws.onopen=()=>{if(generation!==socketGeneration)return;void loadHistory().catch(()=>{});if(activeJob)void refreshJob();};
 ws.onmessage=event=>{
  if(generation!==socketGeneration)return;
  let msg;try{msg=JSON.parse(event.data);}catch{return;}
  if(msg.type==='connected'||msg.type==='pc.presence'){socketOnline=Boolean(msg.online);sessionsOnline.set(activeDevice,socketOnline);renderDevices();return;}
  if(screenWatch&&msg.sessionId===screenWatch.sessionId&&msg.viewerId===screenWatch.viewerId){
   if(msg.type==='screen.viewer.joined'||msg.type==='screen.ready'){if(screenImg.hidden)$('#screen-state-label').textContent='Đang kết nối';return;}
   if(msg.type==='screen.error'){$('#screen-state-label').textContent=screenLabel(msg.code);return;}
   if(msg.type==='screen.viewer.left'){stopStream();return;}
  }
  if(msg.type==='job.logs'&&msg.jobId===activeJob&&Array.isArray(msg.events)){
   for(const item of msg.events){if(item.seq)events.set('live-'+item.seq,item);}
   renderTimeline();return;
  }
  if(msg.type==='job.events')return; // Streaming logs via WS; never refetch for each batch.
  if(msg.type?.startsWith('job.')){
   if(msg.jobId===activeJob){void refreshJob();}
   else if(['job.completed','job.failed','job.cancelled'].includes(msg.type))void loadHistory();
  }
 };
 ws.onerror=()=>ws.close();
 ws.onclose=()=>{
  if(generation!==socketGeneration)return;
  socket=null;socketOnline=false;sessionsOnline.set(activeDevice,false);renderDevices();
  socketRetry=setTimeout(()=>{if(generation===socketGeneration&&initialized)connectSocket();},4000);
 };
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){clearTimeout(refreshTimer);return;}
 if(initialized&&activeJob)void refreshJob();
});
const screen=$('#desktop-card'),screenImg=$('#live-screen-frame');
let previewReady=false;
const screenLabel=code=>({locked:'PC đang khóa',paused:'PC tạm dừng chia sẻ',unavailable:'Chưa cho phép chia sẻ',pc_offline:'PC offline',consent_required:'PC chưa cho phép chia sẻ',too_many_viewers:'Đã đạt giới hạn người xem'}[code]||'Không xem được màn hình');
function sendScreen(type,watch=screenWatch){
 if(!watch||!socket||socket.readyState!==1||socket.deviceId!==watch.deviceId)return;
 try{socket.send(JSON.stringify({type,sessionId:watch.sessionId,viewerId:watch.viewerId}));}catch{}
}
function stopStream(){
 clearTimeout(screenTimer);clearInterval(screenKeep);screenTimer=null;screenKeep=null;const previous=screenWatch;screenWatch=null;previewReady=false;
 if(frameUrl){URL.revokeObjectURL(frameUrl);frameUrl=null;}
 screenImg.hidden=true;screenImg.removeAttribute('src');
 $('#screen-play').textContent='▶';$('#screen-play').setAttribute('aria-label','Bắt đầu xem màn hình');
 $('#screen-state-label').textContent='Nhấn Play để xem màn hình';
 if(previous){
  sendScreen('screen.stop',previous);
  fetch('/api/screen/'+encodeURIComponent(previous.deviceId)+'/stop',{
   method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},
   body:JSON.stringify({viewerId:previous.viewerId}),keepalive:true}).catch(()=>{});
 }
}
async function screenTick(epoch){
 if(!screenWatch||screenWatch.epoch!==epoch||document.hidden)return;
 const {deviceId,viewerId}=screenWatch,options={cache:'no-store',credentials:'same-origin',headers:{'x-monitor-viewer':viewerId},signal:AbortSignal.timeout(7500)};
 try{
  const status=await fetch('/api/screen/'+deviceId+'/status',options);
  if(!status.ok){if([401,403,404].includes(status.status)){stopStream();return;}throw Error('screen_status');}
  const data=await status.json();
  if(data.state==='stopped'){stopStream();return;}
  if(['offline','locked','paused','unavailable'].includes(data.state)){
   screenImg.hidden=true;$('#screen-state-label').textContent='PC '+({offline:'offline',locked:'đang khóa',paused:'tạm dừng',unavailable:'chưa cho phép chia sẻ'}[data.state]);
  }else{
   const frame=await fetch('/api/screen/'+deviceId+'/frame',options);
   if(frame.ok){
    const blob=await frame.blob();
    if(blob.type==='image/jpeg'&&blob.size<=393216&&screenWatch?.epoch===epoch){
     const next=URL.createObjectURL(blob),image=new Image();image.src=next;
     try{await image.decode();}catch{URL.revokeObjectURL(next);throw Error('screen_decode');}
     if(screenWatch?.epoch===epoch){
      const old=frameUrl;frameUrl=next;screenImg.src=next;screenImg.hidden=false;$('#screen-state-label').textContent='';if(old)URL.revokeObjectURL(old);
     }else URL.revokeObjectURL(next);
    }
   }
  }
 }catch{if(screenWatch?.epoch===epoch)$('#screen-state-label').textContent='Đang kết nối lại với PC';}
 if(screenWatch?.epoch===epoch)screenTimer=setTimeout(()=>void screenTick(epoch),1000);
}
$('#screen-play').addEventListener('click',()=>void safe((async()=>{
 if(screenWatch){stopStream();return;}
 if(!activeDevice)throw Error('Chưa chọn PC.');
 const viewerId=crypto.randomUUID(),sessionId=viewerId,epoch=++changedAt;
 const response=await fetch('/api/screen/'+activeDevice+'/play',{
  method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({viewerId}),signal:AbortSignal.timeout(9000)});
 if(!response.ok)throw Error('PC chưa thể chia sẻ màn hình.');
 screenWatch={deviceId:activeDevice,viewerId,sessionId,epoch};
 $('#screen-play').textContent='Ⅱ';$('#screen-play').setAttribute('aria-label','Dừng xem màn hình');
 $('#screen-state-label').textContent='Đang kết nối';
 sendScreen('screen.start');
 clearInterval(screenKeep);
 screenKeep=setInterval(()=>sendScreen('screen.keepalive'),20000);
 void screenTick(epoch);
})()));
$('#fullscreen-control').addEventListener('click',()=>void safe((async()=>{
 if(document.fullscreenElement)await document.exitFullscreen();
 else if(screen.requestFullscreen)await screen.requestFullscreen();
 else toast('Trình duyệt không hỗ trợ fullscreen.',true);
})()));
$('#desktop-info').addEventListener('click',()=>toast('PC: '+($('#pc-name').textContent||'Chưa chọn')+(socketOnline?' · Online':' · Offline')));
window.addEventListener('pagehide',()=>stopStream());
function selected(){return conversations.find(c=>c.id===activeConversation);}
function persistTabs(){try{sessionStorage.setItem('linsumi-ui-open-tabs',JSON.stringify(tabs));}catch{}}
try{const saved=JSON.parse(sessionStorage.getItem('linsumi-ui-open-tabs')||'[]');if(Array.isArray(saved))tabs=saved.filter(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)).slice(0,20);}catch{}
function renderHistoryLibrary(){
 const host=$('#conversation-library');if(!host)return;
 host.replaceChildren();
 const saved=conversations.filter(c=>!c.draft);
 if(!saved.length){host.append(node('p','', 'Chưa có hội thoại được lưu.'));return;}
 for(const convo of saved){
  const row=node('div','history-library-row');
  const title=node('button','history-library-open',convo.title||'Cuộc trò chuyện');
  title.type='button';title.addEventListener('click',()=>{
   if(convo.device_id!==activeDevice&&devices.some(d=>d.id===convo.device_id))selectDevice(convo.device_id);
   navigate('chat');void safe(openConversation(convo.id));
  });
  const rename=node('button','history-library-action','Đổi tên');rename.type='button';
  rename.setAttribute('aria-label','Đổi tên '+convo.title);
  rename.addEventListener('click',()=>void safe((async()=>{
   const name=window.prompt('Đổi tên cuộc trò chuyện',convo.title||'');
   if(name===null||!name.trim())return;
   await api('/api/ai/conversations/'+convo.id+'/rename',{method:'POST',data:{title:name.trim()}});
   await loadHistory();
  })()));
  const del=node('button','history-library-action history-library-delete','Xóa');del.type='button';
  del.setAttribute('aria-label','Xóa '+convo.title);
  del.addEventListener('click',()=>void safe((async()=>{
   if(!window.confirm('Xóa hội thoại khỏi lịch sử? File trên PC không bị xóa.'))return;
   await api('/api/ai/conversations/'+convo.id+'/delete',{method:'POST',data:{}});
   tabs=tabs.filter(id=>id!==convo.id);
   if(activeConversation===convo.id){activeConversation=null;renderMessages([]);}
   await loadHistory();toast('Đã xóa hội thoại.');
  })()));
  row.append(title,rename,del);host.append(row);
 }
}
function renderTabs(){
 const list=$('#conversation-list');list.replaceChildren();
 for(const id of tabs){
  const c=conversations.find(x=>x.id===id);if(!c)continue;
  const wrap=node('div','conversation-tab'+(id===activeConversation?' active':''));
  const button=node('button','conversation-tab-select');button.type='button';button.role='tab';
  button.title=c.title;button.setAttribute('aria-selected',String(id===activeConversation));
  button.setAttribute('aria-label','Hội thoại: '+c.title);button.append(node('span','conversation-tab-title',c.title));
  button.addEventListener('click',()=>void safe(openConversation(id)));
  const close=node('button','conversation-tab-close');close.type='button';close.title='Đóng hội thoại';close.setAttribute('aria-label','Đóng hội thoại '+c.title);close.append(icon('x'));
  close.addEventListener('click',()=>closeTab(id));
  wrap.append(button,close);list.append(wrap);
 }
 const active=list.querySelector('.conversation-tab.active');active?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function closeTab(id){
 tabs=tabs.filter(t=>t!==id);
 if(id===activeConversation){
  activeConversation=null;const next=tabs.at(-1);
  if(next)void safe(openConversation(next));
  else newConversation();
 }else renderTabs();
 persistTabs();
}
function displayMessage(side,text,createdAt,jobId=null){
 const container=node('div','chat-row '+side),content=node('div','message-content'),
 bubble=node('div','message-bubble',text),stamp=node('span','chat-timestamp',createdAt?escapeTime(createdAt):'');
 if(side==='assistant'&&jobId)container.dataset.jobId=jobId;
 content.append(bubble,stamp);
 if(side==='assistant'){const avatar=node('span','assistant-icon');avatar.append(icon('sparkles'));container.append(avatar,content);}
 else container.append(content);
 $('#messages').append(container);
 return container;
}
function renderMessages(turns=[]){
 const host=$('#messages');host.replaceChildren();
 host.append(node('div','date-chip',''));
 for(const turn of turns){
  displayMessage('user',turn.prompt||'',turn.created_at);
  if(turn.response!==null&&turn.response!==undefined)displayMessage('assistant',String(turn.response),turn.finished_at,turn.job_id);
  else displayMessage('assistant',turn.status==='failed'?jobFailureText(turn.error_code):'LinSuMi đang xử lý…',turn.created_at,turn.job_id);
 }
 renderTimeline();
 host.scrollTop=host.scrollHeight;
}
function newConversation(){
 if(activeJob&&!terminal.has($('#job-actions-dialog').dataset.jobStatus||'')){
  // Switching chat must never cancel Codex. Jobs are independent of the UI.
 }
 sessionStorage.removeItem('linsumi-ai-active-conversation');
 const id='draft-'+crypto.randomUUID();
 conversations.push({id,title:'Chat mới',device_id:activeDevice,draft:true});
 activeConversation=id;
 tabs.push(id);persistTabs();renderTabs();renderMessages([]);
 $('#chat-text').value='';$('#chat-text').focus();
}
$('#new-chat').addEventListener('click',newConversation);
async function openConversation(id){
 const c=conversations.find(item=>item.id===id);if(!c)return;
 activeConversation=id;if(!tabs.includes(id))tabs.push(id);persistTabs();renderTabs();
 $('#chat-text').value='';
 if(c.draft){renderMessages([]);return;}
 sessionStorage.setItem('linsumi-ai-active-conversation',id);
 const current=++messagesVersion,response=await api('/api/ai/conversations/'+id);
 if(current!==messagesVersion||activeConversation!==id)return;
 renderMessages(response.turns||[]);
 const last=response.turns?.at(-1);
 if(last&&!terminal.has(last.status)&&activeJob!==last.job_id)trackJob(last.job_id,id);
 else if(last&&terminal.has(last.status)&&activeJob===last.job_id){
   activeJob=null;cancelingJobId=null;updateComposerButton();
  }
  // Restore the last job's timeline on conversation revisit without rerunning Codex.
  if(last?.job_id&&terminal.has(last.status)&&!activeJob&&
     (timelineJobId!==last.job_id||timelineConversationId!==id||!events.size)){
   const jobId=last.job_id;
   timelineJobId=jobId;timelineConversationId=id;events.clear();
   try{
    const history=await api('/api/ai/jobs/'+jobId+'/events?after=0');
    if(activeConversation!==id||activeJob||timelineJobId!==jobId)return;
    for(const item of history.events||[])events.set('persist-'+item.seq,item);
    renderTimeline();
   }catch{ /* Answer remains visible if history is unavailable. */ }
  }
}
async function loadHistory(){
 const response=await api('/api/ai/conversations');
 const remote=response.conversations||[],drafts=conversations.filter(c=>c.draft);
 conversations=[...remote,...drafts];
 tabs=tabs.filter(id=>conversations.some(c=>c.id===id));
 if(activeConversation&&!conversations.some(c=>c.id===activeConversation))activeConversation=null;
 if(!tabs.length){
  let saved=null;try{saved=sessionStorage.getItem('linsumi-ai-active-conversation');}catch{}
  if(saved&&conversations.some(c=>c.id===saved))tabs=[saved];
  else if(remote.length)tabs=[remote[0].id];
 }
 if(!activeConversation&&tabs.length)activeConversation=tabs[0];
 renderTabs();renderHistoryLibrary();persistTabs();
 if(activeConversation&&!selected()?.draft)await openConversation(activeConversation);
 else if(!activeConversation)renderMessages([]);
}
function fitInput(){const input=$('#chat-text');input.style.height='auto';input.style.height=Math.min(104,input.scrollHeight)+'px';input.style.overflowY=input.scrollHeight>104?'auto':'hidden';}
$('#chat-text').addEventListener('input',fitInput);
$('#chat-text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!activeJob)$('#composer').requestSubmit();}});
const pendingSubmissionKey='linsumi-pending-chat-submission';
async function receiptFor(key){
 const r=await api('/api/ai/jobs/receipt?key='+encodeURIComponent(key),{timeout:10000});
 return r.jobId?r:null;
}
async function recoverSubmission(submission){
 for(let i=0;i<8;i++){
  try{const receipt=await receiptFor(submission.idempotencyKey);if(receipt)return receipt;}catch(e){if(e.status===401||e.status===403)throw e;}
  await sleep(i<3?700:1500);
 }
 return null;
}
async function acceptSubmission(receipt,submission){
 const oldId=submission.draftId;
 if(oldId){conversations=conversations.filter(c=>c.id!==oldId);tabs=tabs.map(id=>id===oldId?receipt.conversationId:id);}
 activeConversation=receipt.conversationId;
 if(!tabs.includes(activeConversation))tabs.push(activeConversation);
 sessionStorage.setItem('linsumi-ai-active-conversation',activeConversation);
 sessionStorage.removeItem(pendingSubmissionKey);
 persistTabs();
 if(!terminal.has(receipt.status))trackJob(receipt.jobId,receipt.conversationId);
 await loadHistory();
 if(terminal.has(receipt.status))await openConversation(receipt.conversationId);
}
async function restorePendingSubmission(){
 let pending;try{pending=JSON.parse(sessionStorage.getItem(pendingSubmissionKey)||'null');}catch{return;}
 if(!pending||!pending.idempotencyKey)return;
 const receipt=await recoverSubmission(pending);
 if(receipt){await acceptSubmission(receipt,pending);return;}
 // Preserve input for recovery, but do not automatically submit a duplicate paid job.
 if(!$('#chat-text').value)$('#chat-text').value=pending.prompt||'';
 fitInput();
 toast('Chưa xác nhận được yêu cầu trước. Giữ nguyên nội dung để kiểm tra lại.',true);
}
function updateComposerButton(){
 const button=$('#chat-send-stop');if(!button)return;
 const stop=Boolean(activeJob&&!terminal.has($('#job-actions-dialog').dataset.jobStatus||''));
 const cancelling=stop&&cancelingJobId===activeJob;
 button.type=stop?'button':'submit';
 button.classList.toggle('is-stop',stop);
 button.title=cancelling?'Đang dừng tác vụ':stop?'Dừng tác vụ':'Gửi';
 button.setAttribute('aria-label',cancelling?'Đang dừng tác vụ':stop?'Dừng tác vụ':'Gửi tin nhắn');
 button.replaceChildren(icon(stop?'stop':'arrow-up'));
 button.disabled=runningJob||Boolean(cancelling);
}
$('#chat-send-stop').addEventListener('click',()=>{
 if($('#chat-send-stop').type==='button')void safe(requestJobStop());
});
$('#composer').addEventListener('submit',event=>{event.preventDefault();void safe((async()=>{
 if(runningJob||activeJob)return;
 if(sessionStorage.getItem(pendingSubmissionKey)){await restorePendingSubmission();if(sessionStorage.getItem(pendingSubmissionKey))return;}
 const prompt=$('#chat-text').value.trim();if(!prompt)return;
 const current=selected(),deviceId=current&&!current.draft?current.device_id:activeDevice;
 if(!deviceId)throw Error('Chưa có PC để gửi prompt.');
 if(current&&!current.draft&&current.device_id!==activeDevice)throw Error('Hội thoại thuộc PC khác. Chọn PC tương ứng hoặc Chat mới.');
 // A tap on Send dismisses the iOS keyboard before the async job begins.
 $('#chat-text').blur();
 runningJob=true;updateComposerButton();
 const submission={idempotencyKey:crypto.randomUUID(),prompt,deviceId,conversationId:current&&!current.draft?current.id:null,draftId:current?.draft?current.id:null};
 sessionStorage.setItem(pendingSubmissionKey,JSON.stringify(submission));
 $('#chat-text').value='';fitInput();
 displayMessage('user',prompt,Math.floor(Date.now()/1000));
 displayMessage('assistant','Đang tiếp nhận yêu cầu…',Math.floor(Date.now()/1000));
 try{
  let receipt=null;
  try{
   receipt=await api('/api/ai/jobs',{method:'POST',data:{deviceId,prompt,conversationId:submission.conversationId||undefined,idempotencyKey:submission.idempotencyKey},timeout:25000});
  }catch(error){
   // A timeout does not prove the request failed; check its durable receipt.
   if(error.status&&error.status!==408&&error.status!==429&&error.status<500){
    sessionStorage.removeItem(pendingSubmissionKey);
    $('#chat-text').value=prompt;fitInput();await loadHistory().catch(()=>{});
    throw error;
   }
   receipt=await recoverSubmission(submission);
   if(!receipt){
    toast('Đang xác minh yêu cầu đã gửi. Không gửi lại để tránh chạy trùng.',true);
    return;
   }
  }
  await acceptSubmission(receipt,submission);
 }finally{runningJob=false;updateComposerButton();}
})());});
function trackJob(id,conversationId){
 if(!id)return;
 activeJob=id;activeJobConversation=conversationId;timelineJobId=id;timelineConversationId=conversationId;
  eventsAfter=0;events.clear();approvalId=null;cancelingJobId=null;
  if(activeConversation===conversationId){
   const answer=$$('#messages .chat-row.assistant').at(-1);
   if(answer&&!answer.dataset.jobId)answer.dataset.jobId=id;
  }
 sessionStorage.setItem('linsumi-ai-active-job',id);
 $('#job-actions-dialog').dataset.jobStatus='running';$('#chat-live-state').hidden=true;updateComposerButton();renderTimeline();
 void refreshJob();
}
$('#chat-live-state').addEventListener('click',()=>{$('#job-actions-dialog').showModal();});
// The chat timeline shows meaningful job milestones exactly once. Technical
// events and tool-call details are preserved in local/cloud logs.
function friendlyActivity(e){
 const type=String(e.type||e.event_type||'');
 if(type==='job.created')return 'Đã tiếp nhận yêu cầu';
 if(type==='thread.started')return 'Codex đang xử lý';
 if(type==='job.completed'||type==='job.completed.recovered')return 'Đã hoàn thành yêu cầu';
 if(type==='job.cancel.requested')return 'Đang dừng tác vụ';
 if(type==='job.cancelled')return 'Đã dừng xử lý';
 if(type==='job.failed')return jobFailureText(e.payload?.errorCode,e.payload?.httpStatus);
 return null;
}
function renderTimeline(){
 $('#job-event-timeline').replaceChildren();
 document.getElementById('chat-job-progress')?.remove();
 if(!timelineJobId||timelineConversationId!==activeConversation)return;
 let row=$$('#messages .chat-row.assistant').find(el=>el.dataset.jobId===timelineJobId);
 if(!row&&activeJob===timelineJobId){
  const candidate=$$('#messages .chat-row.assistant').at(-1);
  if(candidate&&!candidate.dataset.jobId){candidate.dataset.jobId=timelineJobId;row=candidate;}
 }
 const bubble=row?.querySelector('.message-bubble');if(!bubble)return;
 const stages=new Map();
 for(const event of events.values()){
  const type=String(event.type||event.event_type||'');
  const label=friendlyActivity(event);if(!label)continue;
  const stage=type==='job.completed.recovered'?'job.completed':type;
  if(!stages.has(stage))stages.set(stage,label);
 }
 const order=['job.created','thread.started','job.cancel.requested',
              'job.completed','job.cancelled','job.failed'];
 const steps=order.filter(type=>stages.has(type));
 if(!steps.length)return;
 const host=$('#messages'),stick=host.scrollHeight-host.scrollTop-host.clientHeight<160;
 const pane=node('section','chat-job-progress');pane.id='chat-job-progress';
 pane.setAttribute('aria-label','Tiến trình công việc AI');
 const title=node('div','chat-progress-heading','Hoạt động của AI');
 const body=node('ol','chat-progress-list');
 for(const stage of steps){
  const item=node('li','chat-progress-step',stages.get(stage));
  if(stage==='thread.started'&&activeJob===timelineJobId)item.classList.add('is-running');
  body.append(item);
 }
 pane.append(title,body);bubble.append(pane);
 if(stick)host.scrollTop=host.scrollHeight;
}
async function refreshJob(){
 const id=activeJob;if(!id)return;
 const [info,logs]=await Promise.all([
  api('/api/ai/jobs/'+id),
  api('/api/ai/jobs/'+id+'/events?after='+eventsAfter)
 ]);
 if(activeJob!==id)return;
 const job=info.job;$('#job-actions-dialog').dataset.jobStatus=job.status;
  if(job.cancel_requested_at)cancelingJobId=id;
  updateComposerButton();
 for(const event of logs.events||[]){events.set('persist-'+event.seq,event);if(event.sourceSeq)events.delete('live-'+event.sourceSeq);eventsAfter=Math.max(eventsAfter,event.seq);}
 let stage=job.error_stage||'',httpStatus=job.error_http_status||null,related=job.related_code||'';
 for(const event of events.values()){
  const type=event.type||event.event_type;
  if((type==='job.failed'||type==='job.cancelled')&&event.payload){
   stage=event.payload.stage||event.payload.errorStage||stage;httpStatus=event.payload.httpStatus||httpStatus;related=event.payload.relatedCode||related;
  }
 }
 const done=terminal.has(job.status);
 const cancelling=Boolean(job.cancel_requested_at)&&!done;
 $('#job-actions-state').textContent=cancelling
  ? 'Trạng thái: đang hủy · chờ PC xác nhận · '+job.id
  : adminJobStatus({status:job.status,errorCode:job.error_code,stage,finishedAt:job.finished_at,jobId:job.id,httpStatus,relatedCode:related});
 renderTimeline();
 $('#job-cancel').hidden=done||cancelling;
 $('#job-resume-request').hidden=!(done&&['failed','needs_review'].includes(job.status)&&job.thread_id);
 $('#job-approve').hidden=true;$('#job-resume').hidden=true;
 if(!$('#job-resume-request').hidden){
  const list=await api('/api/ai/jobs/'+id+'/approvals'),pending=(list.approvals||[]).find(a=>!a.used_at&&a.expires_at>Date.now()/1000&&['pending','approved'].includes(a.status));
  if(pending){
   approvalId=pending.id;$('#job-resume-request').hidden=true;
   $('#job-approve').hidden=pending.status!=='pending';$('#job-resume').hidden=pending.status!=='approved';
  }
 }
 if(done){
  sessionStorage.removeItem('linsumi-ai-active-job');
  $('#chat-live-state').hidden=true;
  if(activeJobConversation===activeConversation){
   await loadHistory().catch(()=>{});
  }else await loadHistory().catch(()=>{});
  activeJob=null;cancelingJobId=null;updateComposerButton();
 }
}
$('#job-dialog-close').addEventListener('click',()=>$('#job-actions-dialog').close());
async function requestJobStop(){
 const id=activeJob;
 if(!id||cancelingJobId===id||terminal.has($('#job-actions-dialog').dataset.jobStatus||''))return;
 cancelingJobId=id;updateComposerButton();
 const button=$('#job-cancel');button.disabled=true;
 try{
  const result=await api('/api/ai/jobs/'+id+'/cancel',{method:'POST',data:{}});
  if(activeJob===id){
   button.hidden=true;
   $('#job-actions-state').textContent=result.status==='cancelled'
    ? 'Trạng thái: đã hủy · '+id : 'Trạng thái: đang hủy · chờ PC xác nhận · '+id;
   await refreshJob();
  }
  toast(result.status==='cancelled'?'Đã hủy tác vụ.':'Đã gửi lệnh dừng; đang chờ PC xác nhận.');
 }catch(error){
  if(cancelingJobId===id)cancelingJobId=null;
  throw error;
 }finally{button.disabled=false;updateComposerButton();}
}
$('#job-cancel').addEventListener('click',()=>void safe(requestJobStop()));
$('#job-resume-request').addEventListener('click',()=>void safe((async()=>{await api('/api/ai/jobs/'+activeJob+'/resume-request',{method:'POST',data:{}});await refreshJob();})()));
$('#job-approve').addEventListener('click',()=>void safe((async()=>{await api('/api/ai/jobs/'+activeJob+'/approvals/'+approvalId,{method:'POST',data:{decision:'approve'}});await refreshJob();})()));
$('#job-resume').addEventListener('click',()=>void safe((async()=>{await api('/api/ai/jobs/'+activeJob+'/resume',{method:'POST',data:{}});await refreshJob();})()));
async function boot(){
 try{
  await api('/api/health');
  const user=await api('/api/me');
  if(user.mustChangeUsername){showLogin();setupRedirect('Đặt tên đăng nhập và mật khẩu mới để bắt đầu sử dụng LinSuMi.','username',user.username);return;}
  if(user.mustChangePassword){showLogin();setupRedirect('Đổi mật khẩu tạm thời để tiếp tục.','password');return;}
  showDashboard(user);
  await loadDevices();
  await loadHistory();
  await restorePendingSubmission().catch(()=>{});
  /* Activity polling removed; WS is authoritative for job and PC presence. */
  const active=sessionStorage.getItem('linsumi-ai-active-job');
  if(active&&/^[a-f0-9-]{36}$/i.test(active)){
   const status=await api('/api/ai/jobs/'+active).catch(()=>null);
   if(status&&!terminal.has(status.job.status))trackJob(active,status.job.conversation_id);
  }
 }catch(e){
  showLogin();
  if(e.status!==401)authMsg('Chưa thể kết nối LinSuMi: '+errorLabel(e));
 }
}
async function start(){
 const match=/^#setup=([a-f0-9]{64})$/.exec(location.hash);
 if(location.hash.startsWith('#setup='))history.replaceState(null,'',location.pathname+location.search);
 if(match){
  try{await api('/api/setup/session',{method:'POST',data:{ticket:match[1]}});}
  catch(e){authMsg('Liên kết setup đã hết hạn hoặc được sử dụng. Mở lại setup.cmd để đăng nhập.');}
 }
 await boot();
}
void start();




