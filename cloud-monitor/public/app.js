import {describeAction} from './action-context.mjs';
import {jobFailureText} from './job-errors.mjs';
import {createScreenView,renderConnections} from './screen-view.mjs';
'use strict';
const el = id => document.getElementById(id);
let devices = [], createdCredentials = null, freshRecoveryCode = null;
let aiActiveJobId = null, aiPollTimer = null, aiEventAfter = 0, aiEvents = new Map(), aiLiveEvents = new Map(), aiApprovalId = null;
let activeConversationId = null, conversations = [], chatHistoryInitialized = false, chatReadGeneration = 0;
let openConversationTabs=[];
let aiSocket=null,aiSocketDevice=null,aiReconnectTimer=null,aiSocketGeneration=0,aiPcOnline=false;
let liveSnapshot=null, refreshTimer=null, refreshing=null, monitorVisible=false, refreshGeneration=0, activityRequest=0;
let noticeTimer=null,monitorConnections=[];
const clientLabels={chatgpt:'ChatGPT',claude:'Claude',codex:'Codex',cursor:'Cursor',other:'Ứng dụng khác',unknown:'Chưa xác định'};
const clientLabel=kind=>clientLabels[kind]||'Client cũ';
const timeLabel=seconds=>new Date(seconds*1000).toLocaleString('vi-VN');
function icon(name,className=''){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(svg.namespaceURI,'use');
  svg.setAttribute('class','icon '+className);svg.setAttribute('aria-hidden','true');use.setAttribute('href','#icon-'+name);svg.append(use);return svg;
}
function page(view,{scroll=true}={}){
  if(!['home','activity','ai','devices','settings'].includes(view))return;
  document.body.dataset.page=view;
  for(const section of document.querySelectorAll('[data-views]'))section.hidden=!section.dataset.views.split(' ').includes(view);
  document.querySelector('.monitor-workspace').hidden=!['home','activity','ai'].includes(view);
  for(const button of document.querySelectorAll('[data-view]')){if(button.dataset.view===view)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}
  if(view==='activity')el('activity-filters').open=true;
  screen.setVisible(view==='home');
  if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
function theme(value){
  document.body.dataset.theme=value;
  for(const button of document.querySelectorAll('[data-theme-choice]'))button.setAttribute('aria-pressed',String(button.dataset.themeChoice===value));
  try{localStorage.setItem('linsumi-theme',value)}catch{}
}
function activityIcon(event){
  const name=event.tool_name.toLowerCase();let context=event.action_context;try{if(typeof context==='string')context=JSON.parse(context)}catch{context=null}const app=context?.application;
  if(/folder|directory/.test(name))return ['folder','blue'];
  if(/read.*file|file.*read|source_file/.test(name))return ['file','green'];
  if(/launch|open_app|app_start|__open$/.test(name)||context?.operation==='open')return ['settings','orange'];
  if(app==='excel'||/click|type|observe|act$/.test(name))return ['cursor','purple'];
  return ['message','cyan'];
}
const durationLabel=ms=>ms>=1000?(ms/1000).toLocaleString('vi-VN',{maximumFractionDigits:1})+' s':Math.max(0,Number(ms)||0)+' ms';
function eventDescription(event){
  if(event.event_type==='started'||event.outcome==='ok'){
    const prefix=event.event_type==='started'?'Đang ':'Đã ';
    if(event.tool_name==='read_source_file')return prefix+'đọc thông tin tệp';
    if(event.tool_name==='folder_list')return prefix+'xem danh sách thư mục';
  }
  return describeAction(event.tool_name,event.action_context,event.event_type,event.outcome);
}
function stopRefresh(){monitorVisible=false;refreshGeneration++;clearTimeout(refreshTimer);refreshTimer=null;}
function clearMonitor(){devices=[];monitorConnections=[];updateGuideConfiguration();liveSnapshot=null;for(const id of ['devices','activity-list','active-calls'])el(id).replaceChildren();}

const screen=createScreenView({api,el,notice});
const views = ['setup-credentials-panel','auth','credentials-panel','password-panel','dashboard','recovery-result-panel'];
function show(id) { if(id!=='dashboard'){stopRefresh();screen.stop();}if(id==='auth'){clearMonitor();for(const id of ['connections','setup-connections'])el(id).replaceChildren();} for (const v of views) el(v).hidden = v !== id;document.body.classList.toggle('signed-in',id==='dashboard');document.body.classList.toggle('auth-step',id!=='auth');el('profile').hidden=id!=='dashboard';if(id==='dashboard')page('home',{scroll:false}); }
function notice(text, error=false) {
  const p=el('notice');p.hidden=!text;p.textContent=text||'';p.className=error?'error':'info';
  clearTimeout(noticeTimer);if(text&&!error)noticeTimer=setTimeout(()=>notice(''),5000);
}
async function api(path,{method='GET',data}={}) {
  const res=await fetch(path,{
    method,credentials:'same-origin',
    headers:data?{'content-type':'application/json'}:{},
    body:data?JSON.stringify(data):undefined,
    cache:'no-store',signal:AbortSignal.timeout(8000)
  });
  const json=await res.json().catch(()=>({}));
  if(!res.ok) { const messages={pc_offline:'PC đang offline hoặc chưa có kết nối Agent. Không lưu prompt chờ.',conversation_busy_or_needs_review:'Hội thoại đang chạy hoặc cần kiểm tra trước khi tiếp tục.',conversation_not_found:'Không tìm thấy hội thoại của PC này.',username_exists:'Tên tài khoản này đã được sử dụng. Hãy chọn tên khác.',invalid_new_credentials:'Tên mới gồm 5–40 ký tự a–z, số, dấu gạch; bắt đầu bằng chữ và khác tên ban đầu. Mật khẩu cần 18–128 ký tự.',password_recovery_required:'Tài khoản cần đặt lại mật khẩu bằng mã dự phòng để tiếp tục sử dụng.',invalid_credentials:'Tài khoản hoặc mật khẩu không đúng.',too_many_attempts:'Thử quá nhiều lần. Vui lòng chờ rồi thử lại.'};const e=new Error(messages[json.error]||json.error||'Lỗi kết nối');e.status=res.status;throw e; }
  return json;
}
async function task(fn) {
  notice('');
  try {await fn();}catch(e){notice('Không thực hiện được: '+e.message,true);}
}
function node(tag,text,className) {
  const e=document.createElement(tag);e.textContent=text??'';
  if(className)e.className=className;return e;
}
const deviceUserStatus=new Map();
const userStatusLabel={ready:'Sẵn sàng',updating:'Đang cập nhật',offline:'Mất kết nối',error:'Cần hỗ trợ',degraded:'Hoạt động hạn chế',unknown:'Đang kiểm tra'};
async function refreshDeviceUserStatus(){
  deviceUserStatus.clear();
  await Promise.all(devices.map(async d=>{
    try{deviceUserStatus.set(d.id,await api('/api/devices/'+d.id+'/status'));}catch{}
  }));
}
function renderDevices(){
  const list=el('devices');list.replaceChildren();
  if(!devices.length)list.appendChild(node('p','Chưa có PC nào liên kết.','empty'));
  const presence=new Map((liveSnapshot?.devices||[]).map(d=>[d.id,d]));
  for(const d of devices){
    const p=presence.get(d.id),article=node('article','','device');
    const online=p?.online===true;
    const st=deviceUserStatus.get(d.id);
    const userLine=st?userStatusLabel[st.userStatus]||st.userStatus:null;
    const badge=node('span',userLine||(online?'Đang kết nối':p?.last_seen_at?'Mất kết nối':'Chưa bật Monitor trực tiếp'),'tag '+(st?.userStatus==='ready'&&online?'online-tag':st?.userStatus==='error'?'offline-tag':online?'online-tag':'offline-tag'));
    article.append(node('strong',d.display_name),badge);
    const minor=st?.currentVersion?('Phiên bản '+st.currentVersion+(st.lastSeenAt?(' · '+timeLabel(st.lastSeenAt)):'')):p?.last_seen_at?'Nhận dữ liệu gần nhất: '+timeLabel(p.last_seen_at):'Bật Monitor trên PC để gửi trạng thái.';
    article.append(node('p',minor,'minor'));
    const view=node('button','Xem màn hình','outline small');view.type='button';view.addEventListener('click',()=>{page('home');el('screen-device').value=d.id;el('screen-device').dispatchEvent(new Event('change'));});article.append(view);
    list.appendChild(article);
  }
}
function toolDetails(name){const details=node('details','','tool-details');details.append(node('summary','Chi tiết kỹ thuật'),node('code',name));return details}
async function loadDevices(){
  const generation=refreshGeneration,result=await api('/api/devices');if(generation!==refreshGeneration)return;devices=result.devices||[];await refreshDeviceUserStatus();if(generation!==refreshGeneration)return;renderDevices();
  const recovery=el('recovery-device'),filter=el('device-filter');
  const selectedRecovery=recovery.value,selectedFilter=filter.value;
  recovery.replaceChildren(new Option('Thêm thiết bị mới',''));filter.replaceChildren(new Option('Tất cả PC',''));
  for(const d of devices){recovery.add(new Option('Khôi phục '+d.display_name,d.id));filter.add(new Option(d.display_name,d.id));}
  if(devices.some(d=>d.id===selectedRecovery))recovery.value=selectedRecovery;
  if(devices.some(d=>d.id===selectedFilter))filter.value=selectedFilter;
  const aiDev = el('ai-device');
  if(aiDev){
    const sel = aiDev.value;
    aiDev.replaceChildren(new Option('Chọn PC',''));
    for(const d of devices) aiDev.add(new Option(d.display_name,d.id));
    if(devices.some(d=>d.id===sel)) aiDev.value=sel;
    else if(devices.length===1) aiDev.value=devices[0].id;
  }
}
function renderLive(){
  if(!liveSnapshot)return;
  renderDevices();
  const calls=liveSnapshot.calls||[],online=(liveSnapshot.devices||[]).filter(d=>d.online).length;
  const running=calls.filter(c=>c.state==='running').length;
  const aiButton=document.querySelector('[data-view=ai]');if(running)aiButton.dataset.count=String(running);else delete aiButton.dataset.count;
  el('online-count').textContent=online+' / '+devices.length;
  el('running-count').textContent=String(running);
  const device=el('device-filter').value,client=el('client-filter').value;
  const visible=calls.filter(c=>(!device||c.device_id===device)&&(!client||c.client_kind===client));
  el('live-section').dataset.empty=String(visible.length===0);
  const list=el('active-calls');list.replaceChildren();
  if(!visible.length)list.appendChild(node('p','Chưa có thao tác MCP đang được báo cáo trong bộ lọc này.','empty'));
  for(const c of visible){
    const entry=node('article','','live-call '+(c.state==='stale'?'stale-call':''));
    const state=node('span',c.state==='running'?'Đang xử lý':'Mất cập nhật','tag '+(c.state==='running'?'online-tag':'stale-tag'));
    const info=node('div','','call-info');
    info.append(node('strong',clientLabel(c.client_kind)+' · '+c.display_name),node('span',describeAction(c.tool_name,c.action_context,'started',c.outcome),'action-description'),toolDetails(c.tool_name),
      node('span','Phiên '+c.session_tag.slice(-6)+' · bắt đầu '+timeLabel(c.started_at),'minor'));
    const elapsed=Math.max(0,liveSnapshot.serverTime-c.started_at);
    const duration=node('span',c.state==='stale'?'Chưa nhận được kết quả':elapsed+' giây','call-duration');
    entry.append(state,info,duration);list.appendChild(entry);
  }
}
async function loadLive(){const generation=refreshGeneration,snapshot=await api('/api/activity/live');if(generation!==refreshGeneration)return;liveSnapshot=snapshot;renderLive();}
async function loadActivity(){
  const params=new URLSearchParams({limit:'30'});
  if(el('device-filter').value)params.set('deviceId',el('device-filter').value);
  if(el('client-filter').value)params.set('clientKind',el('client-filter').value);
  const generation=refreshGeneration,request=++activityRequest,result=await api('/api/activity/events?'+params);if(generation!==refreshGeneration||request!==activityRequest)return;
  const list=el('activity-list'),expanded=new Set([...list.querySelectorAll('[data-event-key][aria-expanded=true]')].map(row=>row.dataset.eventKey));list.replaceChildren();
  if(!result.events?.length){list.appendChild(node('p','Chưa có sự kiện trong bộ lọc này.','empty'));return;}
  for(const event of [...result.events].sort((a,b)=>b.event_time-a.event_time)){
    const started=event.event_type==='started',entry=node('article','','activity-entry');
    const label=started?'Bắt đầu':event.outcome==='ok'?'Thành công':'Lỗi';
    const date=new Date(event.event_time*1000),row=node('button','','activity-row'),when=node('time','','entry-time');row.type='button';row.setAttribute('aria-expanded','false');when.dateTime=date.toISOString();when.append(node('span',date.toLocaleTimeString('vi-VN',{hour12:false}),'entry-clock'),node('span',date.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'}),'entry-date'));
    const [glyph,color]=activityIcon(event),symbol=node('span','','entry-symbol '+color);symbol.append(icon(glyph));
    const copy=node('span','','entry-copy');copy.append(node('strong',eventDescription(event)),node('span',clientLabel(event.client_kind)+' · '+(event.display_name||'PC'),'minor'));
    const key=String(event.id||[event.call_id,event.tool_name,event.event_type,event.event_time].join(':'));row.dataset.eventKey=key;
    const detail=node('div','','entry-detail');detail.id='event-detail-'+request+'-'+list.childElementCount;detail.hidden=!expanded.has(key);row.setAttribute('aria-expanded',String(!detail.hidden));row.setAttribute('aria-controls',detail.id);
    detail.append(node('span',label,'tag '+(started?'':event.outcome==='ok'?'online-tag':'activity-error')),node('p',(event.display_name||'PC')+' · '+(started?label:durationLabel(event.duration_ms))+' · '+timeLabel(event.event_time)+(event.session_tag?' · phiên '+event.session_tag.slice(-6):'')),toolDetails(event.tool_name));
    row.addEventListener('click',()=>{detail.hidden=!detail.hidden;row.setAttribute('aria-expanded',String(!detail.hidden))});
    row.append(symbol,copy,when,icon('more','entry-more'));entry.append(row,detail);
    list.appendChild(entry);
  }
}
async function refreshMonitor(){
  if(refreshing===refreshGeneration||!monitorVisible)return;
  const generation=refreshGeneration;refreshing=generation;
  try{
    await Promise.all([loadLive(),loadActivity()]);
    if(generation===refreshGeneration)el('live-status').textContent='Cập nhật '+new Date().toLocaleTimeString('vi-VN');
  }catch(e){
    if(generation!==refreshGeneration)return;
    if(e.status===401||e.status===403){clearMonitor();show('auth');notice('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',true);}
    else if(generation===refreshGeneration)el('live-status').textContent='Chưa cập nhật được; đang chờ kết nối';
  }finally{
    if(refreshing===generation)refreshing=null;
    if(generation===refreshGeneration&&monitorVisible&&!document.hidden&&el('auto-refresh').checked)
      refreshTimer=setTimeout(refreshMonitor,4000);
  }
}
function startRefresh(){stopRefresh();monitorVisible=true;void refreshMonitor();}
document.addEventListener('visibilitychange',()=>{
  clearTimeout(refreshTimer);refreshTimer=null;
  if(monitorVisible&&!document.hidden&&el('auto-refresh').checked)void refreshMonitor();
});
async function initialize() {
  try {
    await api('/api/health');el('connection').textContent='Đã kết nối API';
    const me=await api('/api/me');
    if(me.mustChangeUsername){
      show('setup-credentials-panel');el('setup-username').value='';el('setup-generated-name').textContent=me.username;
      const c=await api('/api/connections');renderConnections({items:c.connections||[],target:el('setup-connections'),api,notice,pending:true});return;
    }
    if(me.mustChangePassword){show('password-panel');return;}
    el('account-label').textContent='Đã đăng nhập: '+me.username;
    await loadDevices();const c=await api('/api/connections');renderConnections({items:c.connections||[],target:el('connections'),api,notice});monitorConnections=c.connections||[];updateGuideConfiguration();show('dashboard');
    const saved=sessionStorage.getItem('linsumi-ai-active-job');if(/^[0-9a-f-]{36}$/i.test(saved||''))startAiPoll(saved);
    startRefresh();screen.start(devices);
    connectAiWebSocket();
    void loadChatHistory().catch(()=>{});
  }catch(e){
    if(e.status===401){show('auth');return;}
    el('connection').textContent='Chưa kết nối';
    show('auth');notice('Monitor chưa sẵn sàng: '+e.message,true);
  }
}
el('toggle-password')?.addEventListener('click',()=>{
  const field=el('password'),button=el('toggle-password');
  const visible=field.type==='password';field.type=visible?'text':'password';
  button.textContent=visible?'Ẩn':'Hiện';button.setAttribute('aria-pressed',String(visible));
  button.setAttribute('aria-label',visible?'Ẩn mật khẩu':'Hiện mật khẩu');
});
el('login-form').addEventListener('submit',e=>{
  e.preventDefault();
  task(async()=>{
    await api('/api/login',{method:'POST',data:{
      username:el('username').value.trim(),
      password:el('password').value
    }});
    el('password').value='';
    await initialize();
  });
});
el('create-form').addEventListener('submit',e=>{
  e.preventDefault();
  task(async()=>{
    const r=await api('/api/accounts/from-device',{method:'POST',data:{
      code:el('initial-code').value.trim().toLowerCase(),
      displayName:el('initial-device-name').value.trim()
    }});
    createdCredentials={username:r.username,password:r.temporaryPassword,recoveryCode:r.recoveryCode};
    el('new-recovery-code').textContent=r.recoveryCode;
    el('new-username').textContent=r.username;
    el('new-password').textContent=r.temporaryPassword;
    el('initial-code').value='';
    show('credentials-panel');
  });
});
el('copy-credentials').addEventListener('click',()=>task(async()=>{
  if(!createdCredentials)return;
  await navigator.clipboard.writeText(
    'LinSuMi Monitor\nUsername: '+createdCredentials.username+
    '\nTemporary password: '+createdCredentials.password+
    '\nRecovery code: '+createdCredentials.recoveryCode);
  notice('Đã sao chép. Hãy lưu trong trình quản lý mật khẩu.');
}));
el('go-login').addEventListener('click',()=>{
  el('username').value=createdCredentials?.username||'';
  createdCredentials=null;
  el('new-password').textContent='';
  el('new-recovery-code').textContent='';
  show('auth');
});
function revealNewRecoveryCode(code) {
  freshRecoveryCode=code;
  el('rotated-recovery-code').textContent=code;
  show('recovery-result-panel');
}
el('recovery-form').addEventListener('submit',e=>{
  e.preventDefault();task(async()=>{
    const r=await api('/api/recovery/reset',{method:'POST',data:{
      username:el('recovery-username').value.trim(),
      recoveryCode:el('recovery-code').value.trim().toLowerCase(),
      newPassword:el('recovery-password').value
    }});
    el('recovery-username').value='';el('recovery-code').value='';el('recovery-password').value='';
    revealNewRecoveryCode(r.recoveryCode);
  });
});
el('rotate-recovery-form').addEventListener('submit',e=>{
  e.preventDefault();task(async()=>{
    const r=await api('/api/recovery/rotate',{method:'POST',data:{
      password:el('rotate-recovery-password').value
    }});
    el('rotate-recovery-password').value='';
    revealNewRecoveryCode(r.recoveryCode);
  });
});
el('copy-new-recovery').addEventListener('click',()=>task(async()=>{
  if(!freshRecoveryCode)return;
  await navigator.clipboard.writeText(freshRecoveryCode);
  notice('Đã sao chép mã dự phòng mới. Hãy lưu nơi an toàn.');
}));
el('recovery-go-login').addEventListener('click',()=>{
  freshRecoveryCode=null;
  el('rotated-recovery-code').textContent='';
  show('auth');
});
el('password-form').addEventListener('submit',e=>{
  e.preventDefault();task(async()=>{
    await api('/api/password',{method:'POST',data:{
      oldPassword:el('old-password').value,
      newPassword:el('new-password-input').value
    }});
    el('old-password').value='';el('new-password-input').value='';
    show('auth');notice('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
  });
});
el('logout').addEventListener('click',()=>task(async()=>{
  await screen.stop();await api('/api/logout',{method:'POST',data:{}});
  sessionStorage.removeItem('linsumi-ai-active-job');sessionStorage.removeItem('linsumi-ai-active-conversation');
  aiActiveJobId=null;clearInterval(aiPollTimer);aiPollTimer=null;aiEvents.clear();
  disconnectAiWebSocket();
  activeConversationId=null;chatHistoryInitialized=false;conversations=[];openConversationTabs=[];chatReadGeneration++;renderConversationList();renderAiMessages([]);
  clearMonitor();show('auth');notice('Đã đăng xuất.');
}));
el('refresh').addEventListener('click',()=>task(async()=>{
  await loadDevices();screen.start(devices);await refreshMonitor();notice('Danh sách PC đã cập nhật.');
}));
el('refresh-activity').addEventListener('click',()=>task(async()=>{
  clearTimeout(refreshTimer);await refreshMonitor();
}));
el('claim-form').addEventListener('submit',e=>{
  e.preventDefault();task(async()=>{
    const recoverDeviceId=el('recovery-device').value;
    const payload={code:el('claim-code').value.trim().toLowerCase()};
    if(recoverDeviceId)payload.recoverDeviceId=recoverDeviceId;
    else payload.displayName=el('device-name').value.trim();
    const result=await api('/api/device-claims/approve',{method:'POST',data:payload});
    el('claim-code').value='';
    await loadDevices();
    screen.start(devices);
    notice(result.action==='recovered'?'Đã khôi phục PC và thay thế khóa cũ.':'Đã liên kết PC mới.');
  });
});
async function bootstrap(){
 const match=/^#setup=([a-f0-9]{64})$/.exec(location.hash);
 if(location.hash.startsWith('#setup='))history.replaceState(null,'',location.pathname+location.search);
 if(match){try{await api('/api/setup/session',{method:'POST',data:{ticket:match[1]}})}catch(e){if(e.status===409)await initialize();else show('auth');notice(e.status===409?'Trình duyệt đang đăng nhập tài khoản khác. Hãy đăng xuất tài khoản đó rồi chạy lại setup.':'Liên kết tự đăng nhập đã hết hạn hoặc đã dùng. Chạy lại setup để mở liên kết mới.',true);return}}
 await initialize();
}
void bootstrap();


function setAiOnline(online){
  aiPcOnline=Boolean(online);
  const hint=el('ai-device-hint');
  if(hint)hint.textContent=aiPcOnline?'PC online · Sẵn sàng nhận prompt':'PC offline · Chỉ xem được lịch sử chat';
  const submit=el('ai-prompt-form')?.querySelector('[type=submit]');
  if(submit)submit.disabled=!aiPcOnline;
}
function disconnectAiWebSocket(){
  aiSocketGeneration++;
  if(aiReconnectTimer){clearTimeout(aiReconnectTimer);aiReconnectTimer=null;}
  if(aiSocket){const socket=aiSocket;aiSocket=null;socket.onclose=null;socket.close();}
  aiSocketDevice=null;setAiOnline(false);
}
function connectAiWebSocket(){
  const deviceId=el('ai-device')?.value;
  if(!deviceId){disconnectAiWebSocket();return;}
  if(aiSocketDevice===deviceId&&aiSocket&&[0,1].includes(aiSocket.readyState))return;
  disconnectAiWebSocket();
  const generation=aiSocketGeneration;
  aiSocketDevice=deviceId;
  const url=new URL('/api/ai/ws/viewer',location.href);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  url.searchParams.set('deviceId',deviceId);
  const socket=new WebSocket(url.href);
  aiSocket=socket;
  socket.onopen=()=>{
    if(generation!==aiSocketGeneration)return;
    // Catch up once after reconnect, not every 3 seconds.
    void loadChatHistory().then(()=>activeConversationId?readConversation(activeConversationId):null).catch(()=>{});
    if(aiActiveJobId)void pollAiJob();
  };
  socket.onmessage=event=>{
    if(generation!==aiSocketGeneration)return;
    let msg;try{msg=JSON.parse(event.data);}catch{return;}
    if(msg.type==='connected'||msg.type==='pc.presence'){setAiOnline(msg.online);return;}
    if(msg.type==='job.logs'&&msg.jobId===aiActiveJobId&&Array.isArray(msg.events)){
      for(const e of msg.events){
        if(!Number.isSafeInteger(e.seq)||!e.type)continue;
        aiLiveEvents.set(e.seq,{...e,at:Math.floor(Date.parse(e.at||'')/1000)||Math.floor(Date.now()/1000)});
      }
      renderCombinedAiTimeline();
      return;
    }
    if(typeof msg.type==='string'&&msg.type.startsWith('job.')){
      if(msg.jobId===aiActiveJobId)void pollAiJob();
      else if(['job.completed','job.failed','job.cancelled'].includes(msg.type))
        void loadChatHistory().then(()=>activeConversationId?readConversation(activeConversationId):null).catch(()=>{});
    }
  };
  socket.onclose=()=>{
    if(generation!==aiSocketGeneration)return;
    aiSocket=null;setAiOnline(false);
    aiReconnectTimer=setTimeout(()=>{aiReconnectTimer=null;connectAiWebSocket();},3000);
  };
  socket.onerror=()=>{socket.close();};
}
el('ai-device')?.addEventListener('change',()=>{
  if(activeConversationId){
    const current=conversations.find(c=>c.id===activeConversationId);
    if(current&&current.device_id!==el('ai-device').value){newChat();}
  }
  connectAiWebSocket();
});

function renderConversationList(){
  const host=el('ai-history'),library=el('ai-conversation-library');if(!host)return;
  host.replaceChildren();library?.replaceChildren();
  openConversationTabs=openConversationTabs.filter(id=>conversations.some(c=>c.id===id));
  // An active conversation must always be represented by a visible tab.
  if(activeConversationId&&!openConversationTabs.includes(activeConversationId))openConversationTabs.push(activeConversationId);
  for(const c of conversations){
    const inTabs=openConversationTabs.includes(c.id);
    if(!inTabs&&library){
      const entry=node('button',c.title||'Cuộc trò chuyện','liquid-library-entry');
      entry.type='button';entry.addEventListener('click',()=>task(()=>openConversation(c.id)));
      library.append(entry);
    }
  }
  for(const id of openConversationTabs){
    const c=conversations.find(item=>item.id===id);
    if(!c)continue;
    const button=node('button','','ai-history-item'+(id===activeConversationId?' selected':''));
    button.type='button';button.role='tab';button.setAttribute('aria-selected',String(id===activeConversationId));
    button.setAttribute('aria-label','Mở '+(c.title||'Cuộc trò chuyện'));
    button.append(node('strong',c.title||'Cuộc trò chuyện'));
    button.addEventListener('click',()=>task(()=>openConversation(id)));
    const close=node('span','×','chat-tab-close');
    close.setAttribute('role','button');close.setAttribute('tabindex','0');close.setAttribute('aria-label','Đóng tab '+(c.title||'Cuộc trò chuyện'));
    close.addEventListener('click',event=>{event.stopPropagation();closeChatTab(id);});
    close.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();closeChatTab(id);}});
    button.append(close);
    host.append(button);
  }
}
function closeChatTab(id){
  openConversationTabs=openConversationTabs.filter(item=>item!==id);
  if(id===activeConversationId){
    const next=openConversationTabs.at(-1);
    if(next)void task(()=>openConversation(next));
    else newChat();
  }else renderConversationList();
}

function renderAiMessages(turns){
  const host=el('ai-messages');if(!host)return;host.replaceChildren();
  if(!turns.length){host.append(node('p','Chọn hội thoại cũ hoặc gửi prompt đầu tiên.','minor'));return;}
  for(const turn of turns){
    const user=node('article','','ai-message from-user');
    user.append(node('span','Bạn','ai-message-role'),node('p',turn.prompt||''));host.append(user);
    if(turn.response!==null&&turn.response!==undefined){
      const bot=node('article','','ai-message from-ai');
      bot.append(node('span','LinSuMi AI','ai-message-role'),node('p',turn.response));host.append(bot);
    }else if(turn.status!=='completed'){
      host.append(node('p',turn.status==='failed'?jobFailureText(turn.error_code):turn.status==='needs_review'?'Cần kiểm tra trước khi tiếp tục.':'Đang xử lý…','minor ai-message-state'));
    }
  }
  host.scrollTop=host.scrollHeight;
}
async function readConversation(id){
  const generation=++chatReadGeneration;
  const detail=await api('/api/ai/conversations/'+id);
  if(generation!==chatReadGeneration||activeConversationId!==id)return null;
  renderAiMessages(detail.turns||[]);
  return detail;
}
async function openConversation(id){
  if(!id)return;
  const isSwitch=activeConversationId!==id;
  if(isSwitch){
    clearInterval(aiPollTimer);aiPollTimer=null;aiActiveJobId=null;
    aiEvents.clear();aiLiveEvents.clear();aiEventAfter=0;el('ai-timeline').replaceChildren();
    el('ai-job-status').textContent='';el('ai-result').textContent='';
  }
  activeConversationId=id;
  if(!openConversationTabs.includes(id))openConversationTabs.push(id);
  sessionStorage.setItem('linsumi-ai-active-conversation',id);
  const detail=await readConversation(id);
  if(!detail)return;
  el('ai-current-title').textContent=detail.conversation.title;
  el('ai-rename-chat').hidden=false;el('ai-delete-chat').hidden=false;
  if(devices.some(d=>d.id===detail.conversation.device_id))el('ai-device').value=detail.conversation.device_id;
  connectAiWebSocket();
  renderConversationList();
  const last=detail.turns?.at(-1);
  if(last&&['queued','claimed','running','verifying'].includes(last.status)&&!aiPollTimer)startAiPoll(last.job_id);
}
async function loadChatHistory(){
  const response=await api('/api/ai/conversations');
  conversations=response.conversations||[];
  renderConversationList();
  if(!chatHistoryInitialized){
    chatHistoryInitialized=true;
    const saved=sessionStorage.getItem('linsumi-ai-active-conversation');
    if(saved&&conversations.some(c=>c.id===saved))await openConversation(saved);
  }
}
function newChat(){
  chatHistoryInitialized=true;
  chatReadGeneration++;
  activeConversationId=null;
  sessionStorage.removeItem('linsumi-ai-active-conversation');
  clearInterval(aiPollTimer);aiPollTimer=null;aiActiveJobId=null;
  el('ai-current-title').textContent='Cuộc trò chuyện mới';
  el('ai-rename-chat').hidden=true;el('ai-delete-chat').hidden=true;
  el('ai-job-status').textContent='';el('ai-result').textContent='';el('ai-timeline').replaceChildren();
  renderAiMessages([]);renderConversationList();
}
el('ai-new-chat')?.addEventListener('click',newChat);
el('ai-rename-chat')?.addEventListener('click',()=>task(async()=>{
  if(!activeConversationId)return;
  const current=conversations.find(c=>c.id===activeConversationId);
  const title=window.prompt('Tên cuộc trò chuyện:',current?.title||'');
  if(title===null||!title.trim())return;
  await api('/api/ai/conversations/'+activeConversationId+'/rename',{method:'POST',data:{title:title.trim()}});
  await loadChatHistory();await readConversation(activeConversationId);
  el('ai-current-title').textContent=conversations.find(c=>c.id===activeConversationId)?.title||title.trim();
}));
el('ai-delete-chat')?.addEventListener('click',()=>task(async()=>{
  if(!activeConversationId)return;
  if(!window.confirm('Xóa cuộc trò chuyện khỏi lịch sử? File và công việc trên PC không bị xóa.'))return;
  await api('/api/ai/conversations/'+activeConversationId+'/delete',{method:'POST',data:{}});
  newChat();await loadChatHistory();
}));

function renderCombinedAiTimeline(){
  const events=[...aiEvents.values(),...aiLiveEvents.values()];
  events.sort((a,b)=>(a.at||0)-(b.at||0));
  renderAiTimeline(events);
}
function renderAiTimeline(events){
  const box=el('ai-timeline'); if(!box) return;
  box.replaceChildren();
  for(const ev of events){
    const row=node('div','','ai-event');
    row.append(node('span',new Date(ev.at*1000).toLocaleTimeString('vi-VN'),'minor'));
    row.append(node('strong',ev.type.replace(/\./g,' · ')));
    if(ev.payload?.tool) row.append(node('span',' · '+ev.payload.tool,'minor'));
    if(ev.payload?.preview) row.append(node('p',String(ev.payload.preview).slice(0,200),'minor'));
    box.appendChild(row);
  }
}
async function pollAiJob(){
  if(!aiActiveJobId) return;
  try{
    const [jobRes,eventsRes]=await Promise.all([
      api('/api/ai/jobs/'+aiActiveJobId),
      api('/api/ai/jobs/'+aiActiveJobId+'/events?after='+aiEventAfter),
    ]);
    const job=jobRes.job;
    if(job.conversation_id&&!activeConversationId){
      activeConversationId=job.conversation_id;
      sessionStorage.setItem('linsumi-ai-active-conversation',activeConversationId);
    }
    const events=eventsRes.events;
    el('ai-job-status').textContent='Trạng thái: '+job.status;
    if(events?.length){
      for(const ev of events){
        aiEvents.set(ev.seq,ev);
        if(ev.sourceSeq)aiLiveEvents.delete(ev.sourceSeq);
      }
      aiEventAfter=Math.max(aiEventAfter,...events.map(ev=>ev.seq));
      renderCombinedAiTimeline();
    }
    if(job.result_preview) el('ai-result').textContent=job.result_preview;
    const terminal=['completed','failed','cancelled','needs_review'].includes(job.status);
    el('ai-cancel').hidden=terminal;
    const resumable=['failed','needs_review'].includes(job.status)&&Boolean(job.thread_id);
    el('ai-resume-request').hidden=!resumable;
    el('ai-approve').hidden=true;el('ai-resume').hidden=true;
    if(resumable){
      const approvals=(await api('/api/ai/jobs/'+aiActiveJobId+'/approvals')).approvals||[];
      const current=approvals.find(a=>!a.used_at&&a.expires_at>=Date.now()/1000&&['pending','approved'].includes(a.status));
      if(current){aiApprovalId=current.id;el('ai-resume-request').hidden=true;el('ai-approve').hidden=current.status!=='pending';el('ai-resume').hidden=current.status!=='approved';}
    }
    if(terminal){
      clearInterval(aiPollTimer);aiPollTimer=null;
      if(activeConversationId){
        await readConversation(activeConversationId).catch(()=>{});
        await loadChatHistory().catch(()=>{});
        if(job.status==='completed')el('ai-result').textContent='';
      }
    }
  }catch(e){el('ai-job-status').textContent='Lỗi đồng bộ: '+e.message;}
}
function startAiPoll(jobId){
  aiActiveJobId=jobId; aiEventAfter=0; aiEvents.clear();aiLiveEvents.clear();aiApprovalId=null;
  sessionStorage.setItem('linsumi-ai-active-job',jobId);
  el('ai-cancel').hidden=false;
  clearInterval(aiPollTimer);
  void pollAiJob();
  // AI status updates are pushed over the viewer WebSocket; no frontend job polling.
}
el('ai-prompt-form')?.addEventListener('submit',e=>{
  e.preventDefault();
  task(async()=>{
    const deviceId=el('ai-device').value;
    const prompt=el('ai-prompt').value.trim();
    if(!deviceId) throw Error('Chọn PC trước khi gửi.');
    if(!prompt)throw Error('Hãy nhập yêu cầu.');
    if(activeConversationId){
      const current=conversations.find(c=>c.id===activeConversationId);
      if(current&&current.device_id!==deviceId)throw Error('Hội thoại đã gắn với PC khác. Chọn Chat mới để đổi PC.');
    }
    const out=await api('/api/ai/jobs',{method:'POST',data:{deviceId,prompt,conversationId:activeConversationId||undefined,idempotencyKey:crypto.randomUUID()}});
    if(out.conversationId){activeConversationId=out.conversationId;if(!openConversationTabs.includes(out.conversationId))openConversationTabs.push(out.conversationId);}
    if(activeConversationId)sessionStorage.setItem('linsumi-ai-active-conversation',activeConversationId);
    el('ai-prompt').value='';
    await loadChatHistory();
    if(activeConversationId)await readConversation(activeConversationId);
    el('ai-result').textContent='';
    el('ai-timeline').replaceChildren();
    startAiPoll(out.jobId);
    notice(out.idempotent?'Job đã tồn tại (idempotent).':'Đã gửi job tới PC.');
  });
});
el('ai-cancel')?.addEventListener('click',()=>task(async()=>{
  if(!aiActiveJobId) return;
  await api('/api/ai/jobs/'+aiActiveJobId+'/cancel',{method:'POST',data:{}});
  notice('Đã yêu cầu hủy job.');
}));
el('ai-resume-request')?.addEventListener('click',()=>task(async()=>{
  await api('/api/ai/jobs/'+aiActiveJobId+'/resume-request',{method:'POST',data:{}});
  await pollAiJob();
}));
el('ai-approve')?.addEventListener('click',()=>task(async()=>{
  await api('/api/ai/jobs/'+aiActiveJobId+'/approvals/'+aiApprovalId,{method:'POST',data:{decision:'approve'}});
  await pollAiJob();
}));
el('ai-resume')?.addEventListener('click',()=>task(async()=>{
  await api('/api/ai/jobs/'+aiActiveJobId+'/resume',{method:'POST',data:{}});
  startAiPoll(aiActiveJobId);
}));
async function loadCapabilitiesCatalog(){
  const host=el('capabilities-readiness'); if(!host) return;
  try{
    const me=await api('/api/me').catch(()=>null);
    host.replaceChildren();
    host.append(node('p','LinSuMi tự cập nhật phần mềm do Admin phát hành. Bạn chỉ cần cài một lần và sử dụng.','minor'));
    if(me?.isAdmin){
      const admin=await api('/api/admin/pcs').catch(()=>({devices:[]}));
      const table=node('div','','capability-list');
      for(const pc of admin.devices||[]){
        const detail=node('details');
        detail.append(node('summary',`${pc.display_name||pc.id} · v${pc.current_version||'?'} · ${pc.update_status||'idle'} · doctor=${pc.doctor_ok===1?'ok':pc.doctor_ok===0?'fail':'?'}`));
        detail.addEventListener('toggle',async()=>{
          if(!detail.open||detail.dataset.loaded)return;
          try{
            const data=await api('/api/admin/pcs/'+pc.id);
            detail.append(node('pre',JSON.stringify({update:data.updateState,healthAndHistory:data.healthHistory},null,2)));
            detail.dataset.loaded='1';
          }catch{detail.append(node('p','Không tải được chi tiết PC.'));}
        });
        table.append(detail);
      }
      host.append(table);
    }else{
      await refreshDeviceUserStatus();
      for(const d of devices){
        const st=deviceUserStatus.get(d.id);
        if(st)host.append(node('p',`${d.display_name}: ${userStatusLabel[st.userStatus]||st.userStatus}`));
      }
    }
  }catch{
    host.textContent='Không tải được trạng thái PC.';
  }
}
for(const button of document.querySelectorAll('[data-view]'))button.addEventListener('click',()=>{
  page(button.dataset.view);
  if(button.dataset.view==='ai'&&devices.length) void loadDevices();
  if(button.dataset.view==='settings') void loadCapabilitiesCatalog();
});
for(const button of document.querySelectorAll('[data-theme-choice]'))button.addEventListener('click',()=>theme(button.dataset.themeChoice));
el('profile').addEventListener('click',()=>page('settings'));
el('recent-activity').addEventListener('click',()=>page('activity'));
document.querySelector('.brand').addEventListener('click',event=>{if(!el('dashboard').hidden){event.preventDefault();page('home')}});
el('screen-device').addEventListener('change',()=>{el('device-filter').value=el('screen-device').value;updateGuideConfiguration();void task(async()=>{renderLive();await loadActivity()})});
try{theme(localStorage.getItem('linsumi-theme')==='dark'?'dark':'light')}catch{theme('light')}

for(const id of ['device-filter','client-filter'])el(id).addEventListener('change',()=>task(async()=>{renderLive();await loadActivity();}));
el('auto-refresh').addEventListener('change',()=>{clearTimeout(refreshTimer);refreshTimer=null;if(el('auto-refresh').checked)void refreshMonitor();else el('live-status').textContent='Đã tắt tự cập nhật';});

el('setup-credentials-form').addEventListener('submit',event=>{event.preventDefault();task(async()=>{if(el('setup-password').value!==el('setup-password-confirm').value)throw Error('Hai mật khẩu chưa trùng nhau.');await api('/api/setup/credentials',{method:'POST',data:{username:el('setup-username').value.trim(),password:el('setup-password').value}});el('setup-password').value='';el('setup-password-confirm').value='';el('setup-connections').replaceChildren();await initialize();notice('Đã lưu tài khoản mới. Monitor sẵn sàng.');})});

// Existing V2 illustrated guide: retain the three original panels and keyboard tab behavior.
function selectGuideTab(tab){
 const tabs=[...document.querySelectorAll('.connection-guide .guide-tab')];
 for(const button of tabs){const active=button.dataset.tab===tab;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
 for(const panel of document.querySelectorAll('.connection-guide .tab-panel'))panel.hidden=panel.id!=='panel-'+tab;
 document.querySelector('.connection-guide .guide-scroll').scrollTop=0;
}
for(const button of document.querySelectorAll('.connection-guide .guide-tab')){
 button.addEventListener('click',()=>selectGuideTab(button.dataset.tab));
 button.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();
  const tabs=[...document.querySelectorAll('.connection-guide .guide-tab')],at=tabs.indexOf(button),next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(at+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length;
  selectGuideTab(tabs[next].dataset.tab);tabs[next].focus();
 });
}
function updateGuideConfiguration(){
 const item=monitorConnections.find(c=>c.device_id===el('screen-device').value)||monitorConnections[0],url=item?.mcp_url||'https://YOUR-PC-DOMAIN/mcp';
 el('cursor-config').textContent=JSON.stringify({mcpServers:{'mcp-v2':{url}}},null,2);
 for(const mock of document.querySelectorAll('.connection-guide .mock-url'))mock.textContent=url;
}
el('copy-cursor').addEventListener('click',()=>task(async()=>{await navigator.clipboard.writeText(el('cursor-config').textContent);notice('Đã sao chép cấu hình Cursor.')}));
selectGuideTab('chatgpt');
