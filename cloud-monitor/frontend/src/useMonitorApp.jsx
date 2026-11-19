import {useCallback,useEffect,useRef,useState} from 'react';
import {setupSpeechInput} from '../../public/ui-v4-speech.mjs';
import {jobFailureText,adminJobStatus} from '../../public/job-errors.mjs';
import {passwordMeetsPolicy} from '../../src/auth-policy.mjs';
const requireStrongPassword=value=>{
 if(!passwordMeetsPolicy(value))throw Error('Mật khẩu cần từ 8 đến 128 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt như @, #, !.');
 return value;
};

export const terminal=new Set(['completed','failed','cancelled','needs_review']);
let sessionExpiredHandler=null;
export function installSessionExpiryHandler(handler){sessionExpiredHandler=handler;return ()=>{if(sessionExpiredHandler===handler)sessionExpiredHandler=null}};
export const timeLabel=seconds=>new Date(Number(seconds||Date.now()/1000)*1000)
 .toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
const errorLabels={
 pc_offline:'PC Agent chưa kết nối WebSocket với Cloudflare.',
 pc_agent_rejected:'PC Agent chưa nhận được job.',pc_delivery_unconfirmed:'Chưa xác nhận PC đã nhận job.',
 invalid_credentials:'Tên tài khoản hoặc mật khẩu không đúng.',
 invalid_new_password:'Mật khẩu cần tối thiểu 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.',
 invalid_new_credentials:'Tên đăng nhập hoặc mật khẩu không hợp lệ (mật khẩu cần tối thiểu 8 ký tự, đủ hoa, thường, số và ký tự đặc biệt).',
 invalid_recovery_request:'Thông tin khôi phục hoặc mật khẩu mới không hợp lệ (tối thiểu 8 ký tự, đủ hoa, thường, số và ký tự đặc biệt).',
 too_many_attempts:'Thao tác quá nhiều lần, hãy thử lại sau.',
 device_not_owned:'PC không thuộc tài khoản.',
 invalid_two_factor_code:'Mã Authenticator không đúng hoặc hết hạn.',
 invalid_two_factor_challenge:'Phiên xác thực đã hết hạn.',
 conversation_busy_or_needs_review:'Hội thoại có tác vụ đang xử lý hoặc cần kiểm tra trước khi tiếp tục.',
 conversation_failed_requires_review:'Job trước đã lỗi nhưng chưa xác minh an toàn để gửi tiếp. Hãy kiểm tra log và trạng thái thao tác PC trước khi thử lại.',
 uploads_unconfigured:'Cloudflare chưa cấu hình lưu trữ file. Liên hệ quản trị viên.',
 unsupported_file_type:'Loại file này chưa được hỗ trợ.',
 invalid_file_content:'Nội dung file không đúng định dạng hoặc bị hỏng.',
 file_too_large:'File vượt quá 8 MB.',
 too_many_pending_files:'Bạn đã có quá nhiều file chưa gửi. Hãy thử lại sau.',
 attachment_unavailable:'File đính kèm đã hết hạn hoặc được gửi ở job khác. Hãy chọn lại file.',
 attachments_too_large:'Tổng dung lượng file vượt quá 20 MB.',
 attachment_assignment_conflict:'File đã thuộc một tác vụ khác. Hãy chọn lại file.',
 agent_upgrade_required:'PC Agent cần cập nhật để nhận file đính kèm.',
 attachment_delivery_failed:'PC chưa nhận đầy đủ file. Codex chưa xử lý tác vụ.',
 invalid_remote_tools_policy:'Cấu hình quyền Desktop/Browser không hợp lệ.',
 workflow_not_found:'Không tìm thấy Workflow. Kiểm tra tên gọi @ trong Settings → Workflow.',
 workflow_disabled:'Workflow đang tắt. Bật lại trong Settings → Workflow.',
 insufficient_credits:'Credit không đủ. Cần tối thiểu 10 credit để gửi prompt.',
 byok_key_missing:'Chưa lưu API Key cá nhân cho provider này.',
 byok_model_not_available:'Model cá nhân không còn khả dụng. Hãy cập nhật model trong Settings.',
 byok_model_not_selected:'Chưa chọn model cho API Key cá nhân.',
 byok_agent_upgrade_required:'PC Agent cần cập nhật để sử dụng API Key cá nhân.',
 byok_credential_unavailable:'API Key cá nhân không khả dụng. Hãy kiểm tra lại trong Settings.',
 pc_jobs_active:'PC đang có tác vụ AI. Hãy hoàn thành tất cả job trước khi cập nhật.',
 pc_update_in_progress:'PC đang cập nhật. Không thể gửi job mới.',
 release_id_required:'Cần tải lại thông tin bản cập nhật trước khi xác nhận.',
 update_release_changed:'Đã có phiên bản mới. Vui lòng xem lại rồi xác nhận cập nhật.',
 update_not_available:'Hiện không có bản cập nhật phù hợp cho PC này.',
 model_pricing_unavailable:'Model chưa có đầy đủ giá token. Vui lòng liên hệ Admin để cập nhật model.'
};
export const messageFor=e=>errorLabels[e?.message]||e?.message||'Có lỗi kết nối';
export async function api(route,{method='GET',data,timeout=12000}={}){
 const response=await fetch(route,{method,credentials:'same-origin',cache:'no-store',
  headers:data===undefined?{}:{'content-type':'application/json'},
  body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(timeout)});
 let result={};try{result=await response.json();}catch{}
 if(!response.ok){
  // The server, never local React state, is the authority for an active session.
  if(response.status===401&&result.error==='unauthorized')sessionExpiredHandler?.();
  const err=new Error(result.error||'HTTP_'+response.status);err.status=response.status;throw err;
 }
 return result;
}
const readSession=(key,fallback=null)=>{try{return sessionStorage.getItem(key)||fallback}catch{return fallback}};
const writeSession=(key,value)=>{try{if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,value)}catch{}};
const normalizeTabs=()=>{try{const value=JSON.parse(readSession('linsumi-ui-open-tabs','[]'));return Array.isArray(value)?
 value.filter(x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x)).slice(0,20):[]}catch{return []}};
const pendingKey='linsumi-pending-chat-submission';

export function useMonitorApp(){
 const [logged,setLogged]=useState(false),[account,setAccount]=useState(null);
 const [profile,setProfile]=useState(null),[challenge,setChallenge]=useState(null);
 const [authMessage,setAuthMessage]=useState(''),[authResult,setAuthResult]=useState(null);
 const [page,setPage]=useState('chat'),[toast,setToast]=useState(null);
 const [theme,setTheme]=useState(()=>{try{return localStorage.getItem('linsumi-ui-theme')||'light'}catch{return 'light'}});
 const [twoFactor,setTwoFactor]=useState({enabled:false,pending:false,backupRemaining:0});
 const [twoFactorSetup,setTwoFactorSetup]=useState(null),[backups,setBackups]=useState(null);
 const [devices,setDevices]=useState([]),[activeDevice,setActiveDevice]=useState('');
 const [presence,setPresence]=useState({}),[pcOptions,setPcOptions]=useState(false);
 const [updateInfo,setUpdateInfo]=useState(null),[updateBusy,setUpdateBusy]=useState(false),[updateDismissed,setUpdateDismissed]=useState(()=>{try{return localStorage.getItem('linsumi-dismissed-update-notice')||null}catch{return null}});
 const [conversations,setConversations]=useState([]),[tabs,setTabs]=useState(normalizeTabs);
 const [activeId,setActiveId]=useState(null),[turns,setTurns]=useState([]);
 const [logData,setLogData]=useState({logs:[],page:1,total:0,totalPages:1}),[pageSize,setPageSize]=useState(10);
 const [logSearch,setLogSearch]=useState(''),[logDetail,setLogDetail]=useState(null);
 const logSearchRef=useRef(''),logSearchTimer=useRef(null),logDetailVersion=useRef(0);
 const [job,setJob]=useState(null),[jobEvents,setJobEvents]=useState([]),[approval,setApproval]=useState(null);
 const refreshInFlight=useRef(false);
 const [busy,setBusy]=useState(false),[screen,setScreen]=useState({playing:false,label:'Nhấn Play để xem màn hình',url:null});
 const [activity,setActivity]=useState([]);
 const speech=useRef(null),ws=useRef(null),wsGen=useRef(0),connectRetry=useRef(null);
 // Composer drafts belong to conversation IDs, not to the shared textarea DOM.
 // Keep them only in memory: no cross-account storage or persistent sensitive prompts.
 const composerDrafts=useRef(new Map()),composerTab=useRef(null);
 const attachmentDrafts=useRef(new Map());
 const remotePolicyKey='linsumi-chat-remote-policies-v1';
 const remotePolicies=useRef((()=>{
  try{
   const entries=JSON.parse(readSession(remotePolicyKey,'[]'));
   return new Map((Array.isArray(entries)?entries:[])
    .filter(e=>Array.isArray(e)&&e.length===2&&
      /^(draft-)?[a-f0-9-]{36}$/i.test(e[0])&&e[1]===true).slice(0,20));
  }catch{return new Map()}
 })());
 const [remoteToolsEnabled,setRemoteToolsEnabled]=useState(false);
 const persistRemotePolicies=()=>writeSession(remotePolicyKey,JSON.stringify([...remotePolicies.current.entries()]));
 const clearRemotePolicy=id=>{if(remotePolicies.current.delete(id))persistRemotePolicies()};
 const setTabRemoteTools=enabled=>{
  // With no conversations, the composer has no tab ID. Allocate a draft when
  // the user enables/disables PC tools; do not trigger the iPhone keyboard.
  let id=composerTab.current;
  if(!id&&state.current.activeId){
   id=state.current.activeId;
   switchComposer(id);
  }
  if(!id)id=newConversation({focus:false});
  if(enabled===true)remotePolicies.current.set(id,true);
  else remotePolicies.current.delete(id);
  persistRemotePolicies();
  setRemoteToolsEnabled(enabled===true);
 };
 const [attachments,setAttachments]=useState([]);
 const allowedFile=/\.(png|jpe?g|webp|gif|pdf|txt|md|csv|json|xlsx|docx|pptx)$/i;
 const attachmentLimit=5,maxFileBytes=8*1024*1024,maxTotalBytes=20*1024*1024;
 const closeScreenRef=useRef(()=>{}),screenSession=useRef(null),screenTimer=useRef(null),screenKeep=useRef(null),screenUrl=useRef(null);
 const submittedAttachmentsRef=useRef(new Map());
 const state=useRef({});
 state.current={logged,activeId,activeDevice,conversations,tabs,job,turns,page,devices,approval,presence,logData,pageSize,busy};
 const toastTimer=useRef(null),requestVersion=useRef(0),logVersion=useRef(0),eventsAfter=useRef(0),jobIdRef=useRef(null),jobEventsRef=useRef(new Map()),runningRef=useRef(false),cancelRef=useRef(false);
 const updateToast=useCallback((text,error=false)=>{
  setToast({text,error});clearTimeout(toastTimer.current);
  toastTimer.current=setTimeout(()=>setToast(null),4000);
 },[]);
 const safe=useCallback(async p=>{try{return await p}catch(e){updateToast(messageFor(e),true);return null}},[updateToast]);
 const readInput=(id)=>document.getElementById(id)?.value||'';
 const clearForm=(id)=>document.getElementById(id)?.reset();
 const clearInput=()=>{const el=document.getElementById('chat-text');if(el){el.value='';el.dispatchEvent(new Event('input',{bubbles:true}))}};
 const putInput=text=>{const el=document.getElementById('chat-text');if(el){el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}))}};
 const saveComposer=()=>{
  if(composerTab.current)composerDrafts.current.set(composerTab.current,readInput('chat-text'));
 };
 const switchComposer=id=>{
  if(composerTab.current===id)return;
  saveComposer();
  composerTab.current=id;
  putInput(composerDrafts.current.get(id)||'');
  setAttachments([...(attachmentDrafts.current.get(id)||[])]);
  setRemoteToolsEnabled(remotePolicies.current.get(id)===true);
 };
 const clearAttachmentTab=(id,{revoke=true}={})=>{
  const list=attachmentDrafts.current.get(id)||[];
  if(revoke)for(const item of list)if(item.preview)URL.revokeObjectURL(item.preview);
  attachmentDrafts.current.delete(id);
  if(id===composerTab.current)setAttachments([]);
 };
 const onFilesSelected=input=>{
  const selected=Array.from(input.files||[]);input.value='';
  if(!selected.length)return;
  let id=composerTab.current||state.current.activeId;
  if(!id)id=newConversation();
  const existing=attachmentDrafts.current.get(id)||[];
  let total=existing.reduce((s,item)=>s+item.size,0);
  const next=[...existing];
  for(const file of selected){
   if(!allowedFile.test(file.name)||file.size===0||file.size>maxFileBytes){
    updateToast('Loại file không hỗ trợ hoặc vượt quá 8 MB: '+file.name,true);continue;
   }
   if(next.length>=attachmentLimit||total+file.size>maxTotalBytes){
    updateToast('Tối đa 5 file, tổng 20 MB.',true);break;
   }
   const preview=/^image\/(png|jpeg|webp|gif)$/.test(file.type)
      ||/\.(png|jpe?g|webp|gif)$/i.test(file.name)?URL.createObjectURL(file):null;
   next.push({id:crypto.randomUUID(),name:file.name,size:file.size,file,preview});
   total+=file.size;
  }
  attachmentDrafts.current.set(id,next);
  if(id===composerTab.current)setAttachments([...next]);
 };
 const removeAttachment=id=>{
  const tab=composerTab.current;if(!tab)return;
  const previous=attachmentDrafts.current.get(tab)||[];
  const item=previous.find(f=>f.id===id);
  if(item?.preview)URL.revokeObjectURL(item.preview);
  const next=previous.filter(f=>f.id!==id);
  attachmentDrafts.current.set(tab,next);setAttachments([...next]);
 };
 const persistTabs=items=>{setTabs(items);writeSession('linsumi-ui-open-tabs',JSON.stringify(items))};
 const logoutLocal=useCallback(()=>{
  speech.current?.cancel();closeScreenRef.current();wsGen.current++;ws.current?.close();ws.current=null;
  clearTimeout(connectRetry.current);
  composerDrafts.current.clear();composerTab.current=null;
  remotePolicies.current.clear();persistRemotePolicies();setRemoteToolsEnabled(false);
  for(const id of attachmentDrafts.current.keys())clearAttachmentTab(id);
  setAttachments([]);clearInput();
  // Reset all account-bound React state before a different user logs in.
  state.current={...state.current,logged:false,activeId:null,activeDevice:'',
   conversations:[],tabs:[],job:null,turns:[],devices:[],presence:{}};
  setLogged(false);setAccount(null);setPage('chat');setProfile(null);setChallenge(null);setAuthResult(null);
  setConversations([]);setTabs([]);setActiveId(null);setTurns([]);setJob(null);
  setJobEvents([]);setApproval(null);jobEventsRef.current.clear();jobIdRef.current=null;
  eventsAfter.current=0;setDevices([]);setActiveDevice('');setPresence({});setPcOptions(false);
  setUpdateInfo(null);setUpdateBusy(false);setUpdateDismissed(null);
  ++logVersion.current;++logDetailVersion.current;clearTimeout(logSearchTimer.current);
   logSearchRef.current='';setLogSearch('');setLogDetail(null);
   setLogData({logs:[],page:1,total:0,totalPages:1});setActivity([]);
  setTwoFactor({enabled:false,pending:false,backupRemaining:0});setTwoFactorSetup(null);setBackups(null);
  writeSession('linsumi-ai-active-conversation',null);
  writeSession('linsumi-ai-active-job',null);
  writeSession('linsumi-ui-open-tabs',null);
  writeSession('linsumi-pending-chat-submission',null);
 },[]);
 const loadTwoFactor=useCallback(async()=>{
  const data=await api('/api/2fa/status');setTwoFactor(data);
  if(!data.enabled)setBackups(null);
 },[]);
 const loadDevices=useCallback(async()=>{
  const {devices:list=[]}=await api('/api/devices');setDevices(list);
  const preferred=state.current.activeDevice||readSession('linsumi-selected-device');
  setActiveDevice(list.some(x=>x.id===preferred)?preferred:list[0]?.id||'');
 },[]);
 const loadUpdateInfo=useCallback(async(deviceId)=>{
  if(!deviceId)return;
  const info=await api('/api/devices/'+encodeURIComponent(deviceId)+'/update');
  if(state.current.activeDevice===deviceId)setUpdateInfo(info);
  return info;
 },[]);
 useEffect(()=>{
  if(!logged||!activeDevice){setUpdateInfo(null);return;}
  setUpdateInfo(null);
  try{setUpdateDismissed(localStorage.getItem('linsumi-dismissed-update-notice:'+activeDevice)||localStorage.getItem('linsumi-dismissed-update-notice')||null)}catch{setUpdateDismissed(null)}
  void loadUpdateInfo(activeDevice).catch(()=>{});
  const timer=setInterval(()=>{
   if(!document.hidden)void loadUpdateInfo(activeDevice).catch(()=>{});
  },30000);
  return()=>clearInterval(timer);
 },[logged,activeDevice,loadUpdateInfo]);
 // Active OTA gets a frequent fresh read; idle accounts keep the low-cost poll.
 useEffect(()=>{
  if(!logged||!activeDevice||!['approved','installing'].includes(updateInfo?.manualStatus))return;
  const timer=setInterval(()=>{
   if(!document.hidden)void loadUpdateInfo(activeDevice).catch(()=>{});
  },5000);
  return()=>clearInterval(timer);
 },[logged,activeDevice,updateInfo?.manualStatus,loadUpdateInfo]);
 const requestUpdate=async()=>{
  const deviceId=state.current.activeDevice;
  if(!deviceId||updateBusy)return;
  if(!updateInfo?.updateAvailable||!updateInfo?.online||updateInfo.activeJobs>0||
     ['approved','installing'].includes(updateInfo.manualStatus))return;
  // The server arbitrates concurrent job submissions; this frontend check is advisory only.
  setUpdateBusy(true);
  try{
   const releaseId=updateInfo?.latestReleaseId;
   if(!releaseId){updateToast('Chưa có mã bản cập nhật. Vui lòng tải lại thông tin.',true);return;}
   const result=await api('/api/devices/'+encodeURIComponent(deviceId)+'/update',
     {method:'POST',data:{releaseId},timeout:15000});
   updateToast('Đã yêu cầu cập nhật '+result.targetVersion+'. PC sẽ cập nhật khi sẵn sàng.');
   setUpdateDismissed(null);
   await loadUpdateInfo(deviceId);
  }catch(error){
   updateToast(messageFor(error),true);
   if(['update_release_changed','release_id_required','update_not_available'].includes(error.message))
     await loadUpdateInfo(deviceId).catch(()=>{});
  }finally{setUpdateBusy(false);}
 };
 const openConversation=useCallback(async(id,{refresh=false}={})=>{
  const current=state.current;
  const convo=current.conversations.find(x=>x.id===id);
  if(!convo)return;
  if(!refresh&&composerTab.current!==id)speech.current?.cancel();
  switchComposer(id); // same-tab refresh leaves user draft and Safari dictation intact
  setActiveId(id);if(!current.tabs.includes(id))persistTabs([...current.tabs,id]);
  if(convo.draft){setTurns([]);return;}
  writeSession('linsumi-ai-active-conversation',id);
  const version=++requestVersion.current;
  const response=await api('/api/ai/conversations/'+encodeURIComponent(id));
  if(requestVersion.current!==version)return;
  setTurns(prev=>{
   const prevByJob=new Map();
   let lastOptimistic=null;
   for(const t of prev||[]){
    if(t.job_id&&Array.isArray(t.attachments)&&t.attachments.length)prevByJob.set(t.job_id,t.attachments);
    else if(!t.job_id&&Array.isArray(t.attachments)&&t.attachments.length)lastOptimistic=t.attachments;
   }
   const incoming=response.turns||[];
   return incoming.map((t,idx)=>{
    const serverAtt=Array.isArray(t.attachments)&&t.attachments.length?t.attachments:null;
    const cachedAtt=submittedAttachmentsRef.current.get(t.job_id)||prevByJob.get(t.job_id)||(idx===incoming.length-1?lastOptimistic:null);
    if(serverAtt&&cachedAtt){
     const merged=serverAtt.map((sa,i)=>({...sa,preview:cachedAtt[i]?.preview||sa.preview||null}));
     if(t.job_id)submittedAttachmentsRef.current.set(t.job_id,merged);
     return {...t,attachments:merged};
    }
    const finalAtt=serverAtt||cachedAtt||[];
    if(t.job_id&&finalAtt.length)submittedAttachmentsRef.current.set(t.job_id,finalAtt);
    return {...t,attachments:finalAtt};
   });
  });
  const last=response.turns?.at(-1);
  if(last?.job_id&&!terminal.has(last.status)){
   setJob(x=>x?.id===last.job_id?x:{id:last.job_id,conversationId:id,status:last.status});
   jobIdRef.current=last.job_id;
   writeSession('linsumi-ai-active-job',last.job_id);
  } else if(last?.job_id&&terminal.has(last.status)){
   if(jobIdRef.current===last.job_id){jobIdRef.current=null;setJob(null)}
   try{
    const history=await api('/api/ai/jobs/'+last.job_id+'/events?after=0');
    if(requestVersion.current===version)setJobEvents(history.events||[]);
   }catch{}
  }
 },[]);
 const loadHistory=useCallback(async()=>{
  const response=await api('/api/ai/conversations');
  const previous=state.current;
  const list=[...(response.conversations||[]),...previous.conversations.filter(c=>c.draft)];
  setConversations(list);
  let nextTabs=previous.tabs.filter(id=>list.some(c=>c.id===id));
  if(!nextTabs.length){
   const saved=readSession('linsumi-ai-active-conversation');
   if(saved&&list.some(c=>c.id===saved))nextTabs=[saved];
   else if(list.length)nextTabs=[list[0].id];
  }
  persistTabs(nextTabs);
  const next=previous.activeId&&list.some(c=>c.id===previous.activeId)?previous.activeId:nextTabs[0]||null;
  if(next){
   // Updating the same conversation on WS reconnect must never interrupt Safari dictation.
   state.current={...previous,conversations:list,tabs:nextTabs};
   await openConversation(next,{refresh:next===previous.activeId});
  }else{
   composerDrafts.current.clear();composerTab.current=null;
   remotePolicies.current.clear();persistRemotePolicies();setRemoteToolsEnabled(false);
   for(const id of attachmentDrafts.current.keys())clearAttachmentTab(id);
   clearInput();
   setActiveId(null);setTurns([]);
  }
 },[openConversation]);
 // Keep checking pending file delivery after AI execution has finished.
 const pendingDelivery=turns.some(t=>t.delivery?.status==='pending');
 useEffect(()=>{
  if(!logged||!activeId||!pendingDelivery)return;
  const timer=setInterval(()=>{
   if(!document.hidden&&state.current.activeId===activeId)
    void openConversation(activeId,{refresh:true}).catch(()=>{});
  },15000);
  return()=>clearInterval(timer);
 },[logged,activeId,pendingDelivery,openConversation]);
 const loadLogs=useCallback(async(page=1,limit=pageSize,search=logSearchRef.current)=>{
  const current=++logVersion.current;
  const query=new URLSearchParams({page:String(page),limit:String(limit),search});
  const result=await api('/api/ai/logs?'+query.toString());
  if(current===logVersion.current)setLogData(result);
 },[pageSize]);
 const openLogDetails=async id=>{
  const version=++logDetailVersion.current;
  setLogDetail({id,loading:true});
  try{
   const result=await api('/api/ai/logs/'+encodeURIComponent(id));
   if(version===logDetailVersion.current)setLogDetail(result);
  }catch(error){if(version===logDetailVersion.current)setLogDetail({id,error:messageFor(error)})}
 };
 const closeLogDetails=()=>{++logDetailVersion.current;setLogDetail(null)};
 const closeSocket=useCallback(()=>{
  ++wsGen.current;clearTimeout(connectRetry.current);
  if(ws.current){ws.current.onclose=null;ws.current.close();ws.current=null}
 },[]);
 const refreshJob=useCallback(async()=>{
  const id=jobIdRef.current;if(!id||refreshInFlight.current)return;
  refreshInFlight.current=true;
  try{
   const [info,logs]=await Promise.all([api('/api/ai/jobs/'+id),api('/api/ai/jobs/'+id+'/events?after='+eventsAfter.current)]);
   if(jobIdRef.current!==id)return;
   const obj=info.job;
   for(const e of logs.events||[]){jobEventsRef.current.set('persist-'+e.seq,e);eventsAfter.current=Math.max(eventsAfter.current,e.seq)}
   setJob({...obj,id,conversationId:obj.conversation_id,cancelling:Boolean(obj.cancel_requested_at)});
   setJobEvents([...jobEventsRef.current.values()]);
   if(terminal.has(obj.status)){
    writeSession('linsumi-ai-active-job',null);jobIdRef.current=null;
    setJob(null);await loadHistory().catch(()=>{});
   }
  }finally{refreshInFlight.current=false;}
 },[loadHistory]);
 // WebSocket delivers fast notifications, but periodic Cloud reads reconcile
 // missed notifications without dispatching or re-running a job.
 useEffect(()=>{
  if(!logged||!job||terminal.has(job.status))return;
  const timer=setInterval(()=>{if(jobIdRef.current&&!document.hidden)void refreshJob().catch(()=>{});},5000);
  return()=>clearInterval(timer);
 },[logged,job?.id,job?.status,refreshJob]);
 const connectSocket=useCallback(deviceId=>{
  if(!deviceId||!state.current.logged)return;
  if(ws.current?.readyState<=1&&ws.current.deviceId===deviceId)return;
  closeSocket();const gen=wsGen.current;
  const uri=new URL('/api/ai/ws/viewer',location.href);
  uri.protocol=uri.protocol==='https:'?'wss:':'ws:';uri.searchParams.set('deviceId',deviceId);
  const socket=new WebSocket(uri.href);socket.deviceId=deviceId;ws.current=socket;
  socket.onopen=()=>{if(gen!==wsGen.current)return;void loadHistory().catch(()=>{});if(jobIdRef.current)void refreshJob().catch(()=>{})};
  socket.onmessage=ev=>{
   if(gen!==wsGen.current)return;
   let event;try{event=JSON.parse(ev.data)}catch{return}
   if(event.type==='connected'||event.type==='pc.presence'){
    setPresence(old=>({...old,[deviceId]:Boolean(event.online)}));return;
   }
   if(event.type==='job.logs'&&event.jobId===jobIdRef.current&&Array.isArray(event.events)){
    for(const e of event.events)if(e.seq)jobEventsRef.current.set('live-'+e.seq,e);
    setJobEvents([...jobEventsRef.current.values()]);return;
   }
   if(event.type?.startsWith('job.')&&event.type!=='job.events'){
    if(event.jobId===jobIdRef.current)void refreshJob().catch(()=>{});
    else if(['job.completed','job.failed','job.cancelled','job.artifact'].includes(event.type))
     void loadHistory().catch(()=>{});
   }
  };
  socket.onerror=()=>socket.close();
  socket.onclose=()=>{
   if(gen!==wsGen.current)return;ws.current=null;setPresence(old=>({...old,[deviceId]:false}));
   connectRetry.current=setTimeout(()=>{if(gen===wsGen.current)connectSocket(deviceId)},4000);
  };
 },[closeSocket,loadHistory,refreshJob]);
 const boot=useCallback(async()=>{
  try{
   await api('/api/health');
   const user=await api('/api/me');
   if(user.mustChangeUsername){logoutLocal();setProfile('username');setAuthMessage('Đặt tên đăng nhập và mật khẩu mới để bắt đầu.');return}
   if(user.mustChangePassword){logoutLocal();setProfile('password');setAuthMessage('Đổi mật khẩu tạm thời để tiếp tục.');return}
   const landingPage=user.role==='admin'?'dashboard':'chat';
   setAccount(user);setLogged(true);setPage(landingPage);setProfile(null);
   state.current={...state.current,logged:true,page:landingPage};
   await loadDevices();await loadHistory();
   void loadTwoFactor().catch(()=>{});
   let pending;try{pending=JSON.parse(readSession(pendingKey,'null'))}catch{}
   if(pending?.idempotencyKey){
    const receipt=await recover(pending);
    if(receipt)await acceptReceipt(receipt,pending);
    else if(!readInput('chat-text'))putInput(pending.prompt||'');
   }
   const active=readSession('linsumi-ai-active-job');
   if(active&&/^[a-f0-9-]{36}$/i.test(active)){
    const info=await api('/api/ai/jobs/'+active).catch(()=>null);
    if(info&&!terminal.has(info.job.status)){jobIdRef.current=active;setJob({...info.job,id:active});}
   }
  }catch(e){logoutLocal();if(e.status!==401)setAuthMessage('Chưa thể kết nối LinSuMi: '+messageFor(e))}
 },[loadDevices,loadHistory,loadTwoFactor,logoutLocal]);
 const recover=async pending=>{
  for(let i=0;i<8;i++){
   try{const receipt=await api('/api/ai/jobs/receipt?key='+encodeURIComponent(pending.idempotencyKey),{timeout:10000});if(receipt.jobId)return receipt}catch(e){if(e.status===401||e.status===403)throw e}
   await new Promise(resolve=>setTimeout(resolve,i<3?700:1500));
  }
  return null;
 };
 const acceptReceipt=async(receipt,submission)=>{
  const prior=state.current;
  const old=submission.draftId;
  const nextTabs=prior.tabs.map(id=>id===old?receipt.conversationId:id);
  if(!nextTabs.includes(receipt.conversationId))nextTabs.push(receipt.conversationId);
  if(old){
   setConversations(x=>x.filter(c=>c.id!==old));
   composerDrafts.current.delete(old);
   if(remotePolicies.current.delete(old)){
    // The submitted job uses its immutable snapshot, but the tab itself
    // retains the user's LATEST switch value if changed during upload.
    remotePolicies.current.set(receipt.conversationId,true);
    persistRemotePolicies();
   }
   clearAttachmentTab(old,{revoke:false});
  }
  persistTabs(nextTabs);setActiveId(receipt.conversationId);
  if(receipt?.jobId&&Array.isArray(submission.optimisticAttachments)&&submission.optimisticAttachments.length){
   submittedAttachmentsRef.current.set(receipt.jobId,submission.optimisticAttachments);
  }
  if(submission.sourceTabId)clearAttachmentTab(submission.sourceTabId,{revoke:false});
  writeSession('linsumi-ai-active-conversation',receipt.conversationId);
  writeSession(pendingKey,null);
  if(!terminal.has(receipt.status)){
   jobIdRef.current=receipt.jobId;jobEventsRef.current.clear();eventsAfter.current=0;
   writeSession('linsumi-ai-active-job',receipt.jobId);
   setJob({id:receipt.jobId,status:receipt.status,conversationId:receipt.conversationId});
  }
  state.current={...prior,tabs:nextTabs,activeId:receipt.conversationId};
  await loadHistory();
 };
 const uploadFile=async item=>{
  const response=await fetch('/api/ai/uploads',{
   method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(item.name)},
   body:item.file,signal:AbortSignal.timeout(45000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   const error=new Error(data.error||'UPLOAD_HTTP_'+response.status);
   error.status=response.status;throw error;
  }
  if(!/^[a-f0-9-]{36}$/i.test(data.id))throw Error('UPLOAD_INVALID_RECEIPT');
  return data.id;
 };
 const releasePendingUploads=async ids=>{
  await Promise.all(ids.map(id=>fetch('/api/ai/uploads/'+id,{
   method:'DELETE',credentials:'same-origin',cache:'no-store',
   signal:AbortSignal.timeout(8000)
  }).catch(()=>{})));
 };
 const send=async()=>{
  if(runningRef.current||jobIdRef.current)return;
  if(['approved','installing'].includes(updateInfo?.manualStatus)&&updateInfo?.online){
   updateToast('PC đang chuẩn bị hoặc thực hiện cập nhật. Hãy đợi hoàn tất.',true);return;
  }
  if(readSession(pendingKey)){
   updateToast('Đang xác minh yêu cầu trước. Không gửi lại để tránh chạy trùng.',true);
   return;
  }
  const prompt=readInput('chat-text').trim();
  const sourceTabId=composerTab.current;
  const files=[...(attachmentDrafts.current.get(sourceTabId)||[])];
  // Snapshot tab policy before upload and all asynchronous job operations.
  const remoteToolsEnabled=remotePolicies.current.get(sourceTabId)===true;
  if(!prompt&&!files.length)return;
  const current=state.current,convo=current.conversations.find(x=>x.id===current.activeId);
  const deviceId=convo&&!convo.draft?convo.device_id:current.activeDevice;
  if(!deviceId)throw Error('Chưa có PC để gửi prompt.');
  if(convo&&!convo.draft&&convo.device_id!==current.activeDevice)throw Error('Hội thoại thuộc PC khác.');
  document.getElementById('chat-text')?.blur();
  runningRef.current=true;setBusy(true);
  let attachmentIds=[],pendingSaved=false;
  try{
   for(let i=0;i<files.length;i++){
    updateToast('Đang tải file '+(i+1)+'/'+files.length+': '+files[i].name);
    attachmentIds.push(await uploadFile(files[i]));
   }
   const optimisticAttachments=files.map((f,idx)=>({
    id:attachmentIds[idx]||f.id,
    name:f.name,
    size:f.size,
    mime:f.file?.type||'',
    preview:f.preview||null
   }));
   const submission={idempotencyKey:crypto.randomUUID(),prompt,deviceId,
    attachmentIds,sourceTabId,remoteToolsEnabled,optimisticAttachments,
    conversationId:convo&&!convo.draft?convo.id:null,draftId:convo?.draft?convo.id:null};
   writeSession(pendingKey,JSON.stringify({...submission,optimisticAttachments:undefined}));
   pendingSaved=true;
   // The upload can take seconds: user may switch tabs while it runs.
   // Never clear another tab's composer or append a pending turn there.
   if(composerTab.current===sourceTabId){
    clearInput();
    setTurns(old=>[...old,{prompt:prompt||('Tệp đính kèm: '+files.map(f=>f.name).join(', ')),
     attachments:optimisticAttachments,
     response:null,status:'queued',created_at:Date.now()/1000}]);
   }else composerDrafts.current.set(sourceTabId,'');
   let receipt=null;
   try{
    receipt=await api('/api/ai/jobs',{method:'POST',timeout:25000,data:{
     prompt,deviceId,attachmentIds,desktopBrowserEnabled:submission.remoteToolsEnabled,
     conversationId:submission.conversationId||undefined,
     idempotencyKey:submission.idempotencyKey
    }});
   }catch(error){
    if(error.status&&error.status!==408&&error.status!==429&&error.status<500){
     writeSession(pendingKey,null);pendingSaved=false;
     if(composerTab.current===sourceTabId)putInput(prompt);
     else composerDrafts.current.set(sourceTabId,prompt);
     await releasePendingUploads(attachmentIds);attachmentIds=[];
     await loadHistory().catch(()=>{});
     throw error;
    }
    receipt=await recover(submission);
    if(!receipt){
     updateToast('Chưa xác nhận job. Không gửi lại để tránh chạy trùng.',true);
     return;
    }
   }
   await acceptReceipt(receipt,submission);
   updateToast(files.length?'Đã gửi '+files.length+' file; PC đang nhận để xử lý.':'Đã gửi yêu cầu.');
  }catch(error){
   if(!pendingSaved&&attachmentIds.length)await releasePendingUploads(attachmentIds);
   throw error;
  }finally{
   runningRef.current=false;setBusy(false);
  }
 };
 const cancelJob=async()=>{
  const id=jobIdRef.current;if(!id||cancelRef.current)return;
  cancelRef.current=true;setJob(j=>j?{...j,cancelling:true}:j);
  try{await api('/api/ai/jobs/'+id+'/cancel',{method:'POST',data:{}});await refreshJob();updateToast('Đã gửi lệnh dừng; đang chờ PC xác nhận.')}
  finally{cancelRef.current=false}
 };
 const selectDevice=id=>{
  const selected=state.current.devices.find(x=>x.id===id);if(!selected)return;
  setActiveDevice(id);writeSession('linsumi-selected-device',id);setPcOptions(false);
 };
 const selectConversation=id=>{void safe(openConversation(id))};
 const newConversation=({focus=()=>!window.matchMedia?.('(max-width: 559px)').matches}={})=>{
  speech.current?.cancel();writeSession('linsumi-ai-active-conversation',null);
  const id='draft-'+crypto.randomUUID();
  switchComposer(id);
  setConversations(old=>[...old,{id,title:'Chat mới',draft:true,device_id:state.current.activeDevice}]);
  persistTabs([...state.current.tabs,id]);setActiveId(id);setTurns([]);
  const shouldFocus=typeof focus==='function'?focus():Boolean(focus);
  if(shouldFocus)requestAnimationFrame(()=>document.getElementById('chat-text')?.focus());
  else if(document.activeElement?.id==='chat-text')document.activeElement.blur();
  return id;
 };
 const closeTab=id=>{
  const next=state.current.tabs.filter(x=>x!==id);persistTabs(next);
  if(state.current.activeId===id){
   speech.current?.cancel();
   // Closing a tab discards its own draft; prevent switchComposer resaving it.
   composerTab.current=null;composerDrafts.current.delete(id);
   clearRemotePolicy(id);setRemoteToolsEnabled(false);clearAttachmentTab(id);clearInput();
   if(next.length)void safe(openConversation(next.at(-1)));
   else newConversation();
  }else{composerDrafts.current.delete(id);clearRemotePolicy(id);clearAttachmentTab(id)}
 };
 const openSaved=convo=>{
  if(convo.device_id!==state.current.activeDevice&&state.current.devices.some(x=>x.id===convo.device_id))selectDevice(convo.device_id);
  setPage('chat');selectConversation(convo.id);
 };
 const deleteSaved=async convo=>{
  if(!window.confirm('Xóa hội thoại khỏi lịch sử? File trên PC không bị xóa.'))return;
  await api('/api/ai/conversations/'+convo.id+'/delete',{method:'POST',data:{}});
  persistTabs(state.current.tabs.filter(x=>x!==convo.id));
  composerDrafts.current.delete(convo.id);clearRemotePolicy(convo.id);clearAttachmentTab(convo.id);
  if(state.current.activeId===convo.id){
   speech.current?.cancel();composerTab.current=null;clearInput();
   setActiveId(null);setTurns([]);
  }
  await loadHistory();updateToast('Đã xóa hội thoại.');
 };
 const renameSaved=async convo=>{
  const title=window.prompt('Đổi tên cuộc trò chuyện',convo.title||'');if(!title?.trim())return;
  await api('/api/ai/conversations/'+convo.id+'/rename',{method:'POST',data:{title:title.trim()}});
  await loadHistory();
 };
 const refreshApprovals=async()=>{
  if(!job?.id)return;
  const result=await api('/api/ai/jobs/'+job.id+'/approvals');
  setApproval((result.approvals||[]).find(a=>!a.used_at&&a.expires_at>Date.now()/1000&&['pending','approved'].includes(a.status))||null);
 };
 const requestApproval=async action=>{
  const id=jobIdRef.current;if(!id)return;
  if(action==='request')await api('/api/ai/jobs/'+id+'/resume-request',{method:'POST',data:{}});
  if(action==='approve'&&approval)await api('/api/ai/jobs/'+id+'/approvals/'+approval.id,{method:'POST',data:{decision:'approve'}});
  if(action==='resume')await api('/api/ai/jobs/'+id+'/resume',{method:'POST',data:{}});
  await refreshJob();
 };
 const onClick=element=>{
  const id=element.id,tab=element.dataset?.tab,themeName=element.dataset?.theme;
  if(tab){
   if(tab==='dashboard'&&account?.role!=='admin')return;
   setPage(tab==='desktop'?'chat':tab);
   if(tab==='logs')void safe(loadLogs(1));
   return;
  }
  if(themeName){setTheme(themeName);try{localStorage.setItem('linsumi-ui-theme',themeName)}catch{};return}
  if(id==='new-chat')return newConversation();
  if(id==='chat-attach')return document.getElementById('chat-files')?.click();
  if(id==='chat-send-stop'&&jobIdRef.current)return void safe(cancelJob());
  if(id==='reveal'){const p=document.getElementById('password');p.type=p.type==='password'?'text':'password';return}
  if(id==='open-recovery'){document.getElementById('recover-panel').open=true;return}
  if(id==='two-factor-login-back'){setChallenge(null);clearForm('two-factor-login-form');return}
  if(id==='auth-result-continue'){setAuthResult(null);return}
  if(id==='logout')return void safe((async()=>{await api('/api/logout',{method:'POST',data:{}});writeSession('linsumi-ai-active-conversation',null);writeSession('linsumi-ai-active-job',null);logoutLocal();updateToast('Đã đăng xuất.')})());
  if(id==='refresh-devices')return void safe(loadDevices());
  if(id==='pc-button')return setPcOptions(x=>!x);
  if(id==='two-factor-backups-done'){setBackups(null);return}
  if(id==='two-factor-modal-close'){setTwoFactorSetup(null);return}
  if(id==='two-factor-enable')return void safe((async()=>{
   const result=await api('/api/2fa/start',{method:'POST',data:{}});
   setTwoFactorSetup(result);
  })());
  if(id==='two-factor-copy-secret'){
   const secret=twoFactorSetup?.secret;
   if(!secret)return updateToast('Khóa thiết lập không khả dụng. Hãy thiết lập lại.',true);
   return void safe((async()=>{
    if(!navigator.clipboard?.writeText)throw Error('Trình duyệt không hỗ trợ sao chép. Hãy chọn và sao chép khóa thủ công.');
    await navigator.clipboard.writeText(secret);
    updateToast('Đã sao chép khóa thiết lập. Không chia sẻ khóa này.');
   })());
  }
  if(id==='log-prev')return void safe(loadLogs(Math.max(1,logData.page-1)));
  if(id==='log-next')return void safe(loadLogs(logData.page+1));
  if(id==='job-dialog-close')return document.getElementById('job-actions-dialog')?.close();
  if(id==='job-cancel')return void safe(cancelJob());
  if(id==='job-resume-request')return void safe(requestApproval('request'));
  if(id==='job-approve')return void safe(requestApproval('approve'));
  if(id==='job-resume')return void safe(requestApproval('resume'));
  if(id==='chat-live-state'){void refreshApprovals();document.getElementById('job-actions-dialog')?.showModal();return}
  if(id==='desktop-info')return updateToast('PC: '+(devices.find(x=>x.id===activeDevice)?.display_name||'Chưa chọn'));
  if(id==='screen-play')return void safe(toggleScreen());
  if(id==='fullscreen-control')return void safe((async()=>{const card=document.getElementById('desktop-card');if(document.fullscreenElement)await document.exitFullscreen();else await card?.requestFullscreen?.()})());
 };
 const onSubmit=async id=>{
  if(id==='composer')return send();
  if(id==='login-form'){
   const response=await api('/api/login',{method:'POST',data:{username:readInput('username').trim(),password:readInput('password')}});
   document.getElementById('password').value='';setAuthMessage('');
   if(response.requiresTwoFactor){setChallenge(response.challenge);setAuthMessage('Nhập mã Authenticator hoặc mã dự phòng.');return}
   await boot();return;
  }
  if(id==='two-factor-login-form'){
   await api('/api/2fa/login',{method:'POST',data:{challenge,code:readInput('two-factor-login-code').trim().toLowerCase()}});
   setChallenge(null);clearForm(id);await boot();return;
  }
  if(id==='account-setup-form'){
   const password=requireStrongPassword(readInput('setup-password'));
   if(password!==readInput('setup-password-confirm'))throw Error('Hai mật khẩu chưa trùng nhau.');
   await api('/api/setup/credentials',{method:'POST',data:{username:readInput('setup-username').trim(),password}});
   clearForm(id);await boot();return;
  }
  if(id==='force-password-form'){
   await api('/api/password',{method:'POST',data:{oldPassword:readInput('force-old-password'),newPassword:requireStrongPassword(readInput('force-new-password'))}});
   clearForm(id);logoutLocal();setAuthMessage('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');return;
  }
  if(id==='create-form'){
   const result=await api('/api/accounts/from-device',{method:'POST',data:{code:readInput('initial-code').trim().toLowerCase(),displayName:readInput('initial-device-name').trim()}});
   setAuthResult({title:'Lưu thông tin đăng nhập an toàn',text:'Tài khoản: '+result.username+'\nMật khẩu tạm thời: '+result.temporaryPassword+'\nMã dự phòng: '+result.recoveryCode});
   clearForm(id);return;
  }
  if(id==='recovery-form'){
   const result=await api('/api/recovery/reset',{method:'POST',data:{username:readInput('recovery-username').trim(),recoveryCode:readInput('recovery-code').trim().toLowerCase(),newPassword:requireStrongPassword(readInput('recovery-password'))}});
   setAuthResult({title:'Mã dự phòng mới',text:result.recoveryCode});clearForm(id);return;
  }
  if(id==='password-form'){
   await api('/api/password',{method:'POST',data:{oldPassword:readInput('old-password'),newPassword:requireStrongPassword(readInput('new-password-input'))}});
   clearForm(id);logoutLocal();updateToast('Đã đổi mật khẩu. Đăng nhập lại.');return;
  }
  if(id==='rotate-recovery-form'){
   const result=await api('/api/recovery/rotate',{method:'POST',data:{password:readInput('rotate-recovery-password')}});
   clearForm(id);setAuthResult({title:'Mã dự phòng mới',text:result.recoveryCode});setLogged(false);return;
  }
  if(id==='claim-form'){
   const data={code:readInput('claim-code').trim().toLowerCase()};
   if(readInput('recovery-device'))data.recoverDeviceId=readInput('recovery-device');
   else data.displayName=readInput('device-name').trim();
   await api('/api/device-claims/approve',{method:'POST',data});document.getElementById('claim-code').value='';
   await loadDevices();updateToast('Đã liên kết hoặc khôi phục PC.');return;
  }
  if(id==='two-factor-confirm-form'){
   const result=await api('/api/2fa/confirm',{method:'POST',data:{code:readInput('two-factor-confirm-code').trim()}});
   clearForm(id);setTwoFactorSetup(null);setBackups(result.backupCodes);await loadTwoFactor();return;
  }
  if(id==='two-factor-disable-form'){
   await api('/api/2fa/disable',{method:'POST',data:{password:readInput('two-factor-disable-password'),code:readInput('two-factor-disable-code').trim().toLowerCase()}});
   clearForm(id);setTwoFactorSetup(null);setBackups(null);await loadTwoFactor();updateToast('Đã tắt xác thực hai bước.');return;
  }
 };
 const onChange=element=>{
  if(element.id==='log-page-size'){setPageSize(Number(element.value)||10);void safe(loadLogs(1,Number(element.value)||10))}
  if(element.id==='log-search'){
   const search=element.value;
   logSearchRef.current=search;setLogSearch(search);
   clearTimeout(logSearchTimer.current);
   logSearchTimer.current=setTimeout(()=>void safe(loadLogs(1,pageSize,search)),320);
  }
  if(element.id==='recovery-device'){}
 };
 const onKeyDown=(element,event)=>{
  if(element.id==='chat-text'&&event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){
   event.preventDefault();if(!jobIdRef.current)document.getElementById('composer')?.requestSubmit();
  }
 };
 const onForm=(event)=>{
  event.preventDefault();
  // Native capture listener from Web Speech may already have intercepted Send.
  void safe(onSubmit(event.currentTarget.id));
 };
 const onAction=(event)=>{if(event.currentTarget.id==='open-recovery')event.preventDefault();onClick(event.currentTarget)};
 const onPageHide=()=>{closeScreenRef.current()};
 // Live Desktop remains disabled in V4, but previous monitoring APIs and
 // consent-bound session lifecycle remain available for future re-enablement.
 const toggleScreen=async()=>{
  if(screenSession.current){closeScreenRef.current();return}
  const device=state.current.activeDevice;if(!device)throw Error('Chưa chọn PC.');
  const viewerId=crypto.randomUUID();
  const res=await api('/api/screen/'+encodeURIComponent(device)+'/play',{method:'POST',data:{viewerId},timeout:9000});
  const session={deviceId:device,viewerId,sessionId:viewerId};
  screenSession.current=session;setScreen({playing:true,label:'Đang kết nối',url:null});
  if(ws.current?.readyState===1)ws.current.send(JSON.stringify({type:'screen.start',sessionId:session.sessionId,viewerId}));
  screenKeep.current=setInterval(()=>{
   if(ws.current?.readyState===1)ws.current.send(JSON.stringify({type:'screen.keepalive',sessionId:session.sessionId,viewerId}));
  },20000);
  const tick=async()=>{
   if(screenSession.current!==session||document.hidden)return;
   try{
    const options={credentials:'same-origin',cache:'no-store',headers:{'x-monitor-viewer':viewerId},signal:AbortSignal.timeout(7500)};
    const status=await fetch('/api/screen/'+device+'/status',options);
    if(!status.ok)throw Error('screen_status');
    const result=await status.json();if(result.state==='stopped'){closeScreenRef.current();return}
    if(result.state==='ready'||result.state==='active'){
     const frame=await fetch('/api/screen/'+device+'/frame',options);
     if(frame.ok){const blob=await frame.blob();if(blob.type==='image/jpeg'&&blob.size<=393216&&screenSession.current===session){
      const url=URL.createObjectURL(blob);const old=screenUrl.current;screenUrl.current=url;
      setScreen({playing:true,label:'',url});if(old)URL.revokeObjectURL(old);
     }}
    }else setScreen(s=>({...s,label:result.state||'Đang kết nối'}));
   }catch{setScreen(s=>({...s,label:'Đang kết nối lại với PC'}))}
   if(screenSession.current===session)screenTimer.current=setTimeout(tick,1000);
  };
  void tick();
 };
 closeScreenRef.current=()=>{
  const session=screenSession.current;screenSession.current=null;
  clearTimeout(screenTimer.current);clearInterval(screenKeep.current);
  if(screenUrl.current)URL.revokeObjectURL(screenUrl.current);screenUrl.current=null;
  setScreen({playing:false,label:'Nhấn Play để xem màn hình',url:null});
  if(session){
   if(ws.current?.readyState===1)try{ws.current.send(JSON.stringify({type:'screen.stop',sessionId:session.sessionId,viewerId:session.viewerId}))}catch{}
   fetch('/api/screen/'+encodeURIComponent(session.deviceId)+'/stop',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({viewerId:session.viewerId})}).catch(()=>{});
  }
 };
 useEffect(()=>{
  const removeExpiryGuard=installSessionExpiryHandler(()=>{
   if(state.current.logged){logoutLocal();updateToast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',true)}
  });
  const start=async()=>{
   const match=/^#setup=([a-f0-9]{64})$/.exec(location.hash);
   if(location.hash.startsWith('#setup='))history.replaceState(null,'',location.pathname+location.search);
   if(match){try{await api('/api/setup/session',{method:'POST',data:{ticket:match[1]}})}catch{setAuthMessage('Liên kết setup đã hết hạn. Mở lại setup.cmd.')}}
   await boot();
  };
  void start();
  const el=document.getElementById('chat-text'),button=document.getElementById('chat-mic'),status=document.getElementById('chat-mic-status'),composer=document.getElementById('composer');
  speech.current=setupSpeechInput({button,input:el,status,composer,notify:updateToast});
  const fit=()=>{el.style.height='auto';el.style.height=Math.min(104,el.scrollHeight)+'px';el.style.overflowY=el.scrollHeight>104?'auto':'hidden'};
  const captureDraft=()=>{
   if(composerTab.current)composerDrafts.current.set(composerTab.current,el.value);
  };
  // Native input listener also catches the Web Speech adapter's dispatched
  // input events, not just real typing via React's synthetic onChange.
  el.addEventListener('input',captureDraft);
  el.addEventListener('input',fit);
  window.addEventListener('pagehide',onPageHide);
  return ()=>{removeExpiryGuard();speech.current?.cancel();el.removeEventListener('input',captureDraft);el.removeEventListener('input',fit);
   window.removeEventListener('pagehide',onPageHide);clearTimeout(toastTimer.current);clearTimeout(logSearchTimer.current);closeSocket();closeScreenRef.current()};
 },[]);
 useEffect(()=>{
  if(logged&&activeDevice){state.current={...state.current,logged:true};connectSocket(activeDevice)}
  return ()=>{closeSocket()};
 },[logged,activeDevice]);
 useEffect(()=>{
  document.body.classList.toggle('signed-in',logged);
  document.body.dataset.theme=theme;
  document.documentElement.style.colorScheme=theme==='light'?'light':'dark';
  const color=document.querySelector('meta[name="theme-color"]');
  if(color)color.content=theme==='neon'?'#080e22':theme==='dark'?'#141e30':'#f7f9ff';
 },[logged,theme]);
 const stopButton=Boolean(job&&!terminal.has(job.status));
 const jobStatus=job?adminJobStatus({status:job.status,errorCode:job.error_code,stage:job.error_stage,
  finishedAt:job.finished_at,jobId:job.id,httpStatus:job.error_http_status,relatedCode:job.related_code}):'';
 return {logged,account,profile,challenge,authMessage,authResult,page,toast,theme,twoFactor,twoFactorSetup,backups,
  devices,activeDevice,presence,pcOptions,updateInfo,updateBusy,updateDismissed,
  dismissUpdate:()=>{
   const nextId=updateInfo?.manualStatus==='failed'
     ?(updateInfo.requestReleaseId||'none')+':'+(updateInfo.latestReleaseId||'none')
     :['approved','installing'].includes(updateInfo?.manualStatus)
       ?updateInfo?.requestReleaseId||'none'
       :updateInfo?.latestReleaseId||updateInfo?.requestReleaseId||'none';
   setUpdateDismissed(nextId);
   try{
    if(activeDevice)localStorage.setItem('linsumi-dismissed-update-notice:'+activeDevice,nextId);
    localStorage.setItem('linsumi-dismissed-update-notice',nextId);
   }catch{}
  },
  requestUpdate:()=>void safe(requestUpdate()),conversations,tabs,activeId,turns,logData,pageSize,logSearch,logDetail,
  job,jobEvents,approval,busy,screen,activity,stopButton,jobStatus,
  attachments,onFilesSelected,removeAttachment,remoteToolsEnabled,setTabRemoteTools,
  onAction,onForm,onChange,onKeyDown,onClick,selectConversation,newConversation,closeTab,openSaved,
  renameSaved:c=>void safe(renameSaved(c)),deleteSaved:c=>void safe(deleteSaved(c)),
  selectDevice,loadHistory:()=>void safe(loadHistory()),
  refreshJob:()=>void safe(refreshJob()),refreshApprovals:()=>void safe(refreshApprovals()),
  onLogPage:p=>void safe(loadLogs(p)),openLogDetails:id=>void safe(openLogDetails(id)),closeLogDetails,setPage,
  setToast:updateToast};
}
