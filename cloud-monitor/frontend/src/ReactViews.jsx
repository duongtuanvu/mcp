import React from 'react';
import AiModelSettings from './AiModelSettings.jsx';
import ChatModelPicker from './ChatModelPicker.jsx';
import WorkflowSettings from './WorkflowSettings.jsx';
import WorkflowMention from './WorkflowMention.jsx';
import PublicLanding from './PublicLanding.jsx';
import AdminDashboard from './AdminDashboard.jsx';
import './artifact-cards.css';
import './update-notice.css';
import {QRCodeSVG} from 'qrcode.react';
import {createPortal} from 'react-dom';
import shell from '../shell.html?raw';
import {useMonitorApp,timeLabel,terminal} from './useMonitorApp.jsx';
import {jobFailureText} from '../../public/job-errors.mjs';
import {buildUserProgress} from './user-progress.mjs';

// Static visual skeleton is translated to React elements; all application data,
// actions, auth and viewer state are owned by React instead of DOM controllers.
// The pinned, source-controlled shell cannot contain untrusted user HTML.
const parsed=new DOMParser().parseFromString('<body>'+shell+'</body>','text/html');
const attrNames={class:'className',for:'htmlFor',tabindex:'tabIndex',autocomplete:'autoComplete',
 minlength:'minLength',maxlength:'maxLength',inputmode:'inputMode',readonly:'readOnly',
 autofocus:'autoFocus',colspan:'colSpan',rowspan:'rowSpan','stroke-width':'strokeWidth',
 'stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin','fill-rule':'fillRule',
 'clip-rule':'clipRule','stroke-dasharray':'strokeDasharray','stop-color':'stopColor'};
const bools=new Set(['required','hidden','disabled','multiple','open','readOnly','autoFocus','noValidate']);
const empty=new Set(['input','img','br','hr','link','meta','source','wbr','area']);
const token=(usage,key)=>Number.isFinite(usage?.[key])?String(usage[key]):'';
function SymbolIcon({name}){return <svg className="icon" aria-hidden="true"><use href={'#i-'+name}/></svg>}
function ChatTopbarStatus({m}){
 const runtime=useChatRuntimeStatus(m.logged,m.job?.status);
 const dev=m.devices?.find(d=>d.id===m.activeDevice)||m.devices?.[0];
 const online=Boolean(dev&&m.presence?.[dev.id]);
 const lowCredit=runtime&&!runtime.byok&&typeof runtime.credits==='number'&&runtime.credits<Math.max(20,runtime.minCredits||10);
 return <div className="chat-topbar-status">
  {runtime&&(runtime.model||typeof runtime.credits==='number'||runtime.byok)&&<div className={'chat-runtime-pill'+(lowCredit?' is-warning':'')} title="Model AI và số dư Credit hiện tại">
   {runtime.model&&<span className="chat-runtime-model">{runtime.model}</span>}
   {runtime.byok
    ?<span className="chat-runtime-credit">BYOK</span>
    :typeof runtime.credits==='number'&&<span className="chat-runtime-credit">{runtime.credits.toLocaleString('vi-VN')} cr</span>}
  </div>}
  {Boolean(m.devices?.length)&&<div className="chat-pc-pill" title="Trạng thái PC kết nối">
   <span className={'chat-pc-dot'+(online?' is-online':'')} aria-hidden="true"/>
   <span className="chat-pc-label">{dev?.display_name||'My PC'}</span>
   <span className={'chat-pc-state'+(online?' is-online':'')}>{online?'Trực tuyến':'Ngoại tuyến'}</span>
  </div>}
 </div>;
}
// gesture. Otherwise the focused two-row layout collapses before click, so
// image X / PC / microphone / Send move away from the finger on mobile Safari.
// Preserve textarea focus through the pointer-down half of a composer
function keepComposerTextFocus(event){
 if(document.activeElement?.id==='chat-text')event.preventDefault();
}
function AttachmentTray({m}){
 const files=m.attachments||[];
 if(!files.length)return null;
 return <div className="chat-attachment-items">
  {files.map(item=>item.preview
   ?<div className="chat-attachment-image" key={item.id} title={item.name}>
     <img src={item.preview} alt={'Ảnh đính kèm: '+item.name} className="chat-attachment-thumb"/>
     <button type="button" className="chat-attachment-remove is-overlay"
      title={'Bỏ ảnh '+item.name} aria-label={'Xóa ảnh '+item.name} disabled={m.busy}
      onPointerDown={keepComposerTextFocus} onClick={()=>m.removeAttachment(item.id)}><SymbolIcon name="x"/></button>
    </div>
   :<div className="chat-attachment-item" key={item.id} title={item.name}>
     <SymbolIcon name="paperclip"/>
     <span className="chat-attachment-label">{item.name}</span>
     <button type="button" className="chat-attachment-remove" title={'Bỏ đính kèm '+item.name}
      aria-label={'Xóa file '+item.name} disabled={m.busy}
      onPointerDown={keepComposerTextFocus} onClick={()=>m.removeAttachment(item.id)}><SymbolIcon name="x"/></button>
    </div>)}
 </div>;
}
function RemoteToolsControl({m}){
 const [open,setOpen]=React.useState(false);
 const panel=React.useRef(null);
 const keepOpenForInitialDraft=React.useRef(false);
 React.useEffect(()=>{
  if(keepOpenForInitialDraft.current){
   keepOpenForInitialDraft.current=false;
   return;
  }
  setOpen(false);
 },[m.activeId]);
 React.useEffect(()=>{
  if(!open)return;
  const outside=event=>{if(!panel.current?.contains(event.target))setOpen(false)};
  const escape=event=>{if(event.key==='Escape')setOpen(false)};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[open]);
 return <div ref={panel} className="chat-remote-control">
  <button id="chat-remote-toggle" type="button"
   className={'chat-remote-icon'+(m.remoteToolsEnabled?' is-enabled':'')}
   aria-label={'Desktop và Browser: '+(m.remoteToolsEnabled?'Đang bật':'Đang tắt')}
   aria-expanded={open} aria-controls="chat-remote-popover" aria-haspopup="true"
   title="Công cụ Desktop + Browser" onPointerDown={keepComposerTextFocus}
   onClick={()=>setOpen(v=>!v)}>
   <SymbolIcon name="monitor"/>
  </button>
  {open&&<div id="chat-remote-popover" className="chat-remote-popover" role="group"
   aria-label="Quyền công cụ cho tab Chat này">
   <div className="chat-remote-heading"><strong>Desktop + Browser</strong>
    <small>Chỉ áp dụng cho tab Chat này</small></div>
   <button type="button" role="switch" aria-checked={m.remoteToolsEnabled}
    className={'chat-remote-switch'+(m.remoteToolsEnabled?' is-on':'')}
    aria-label="Cho phép Codex sử dụng Desktop và Browser"
    onPointerDown={keepComposerTextFocus}
    onClick={()=>{
     // The first PC toggle may create the initial Chat draft. Keep the popup
     // open so the same switch can be toggled back off on iPhone.
     if(!m.activeId)keepOpenForInitialDraft.current=true;
     m.setTabRemoteTools(!m.remoteToolsEnabled);
    }}>
    <span className="chat-remote-switch-track"><span/></span>
    <span>{m.remoteToolsEnabled?'Đã bật':'Đã tắt'}</span>
   </button>
  </div>}
 </div>;
}
function Tabs({m}){
 const conversations=m.conversations||[];
 return <>
 {m.tabs.map(id=>{
  const c=conversations.find(x=>x.id===id);if(!c)return null;
  return <div key={id} className={'conversation-tab'+(id===m.activeId?' active':'')}>
    <button className="conversation-tab-select" type="button" role="tab"
      aria-label={'Hội thoại: '+c.title} aria-selected={id===m.activeId} title={c.title}
      onClick={()=>m.selectConversation(id)}><span className="conversation-tab-title">{c.title}</span></button>
    <button className="conversation-tab-close" type="button" title="Đóng hội thoại"
      aria-label={'Đóng hội thoại '+c.title} onClick={()=>m.closeTab(id)}><SymbolIcon name="x"/></button>
   </div>;
 })}
 </>;
}
function handleCard3DTilt(ev){
 const el=ev.currentTarget;
 if(!el)return;
 const rect=el.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const px=(ev.clientX-rect.left)/rect.width;
 const py=(ev.clientY-rect.top)/rect.height;
 const rx=((0.5-py)*10).toFixed(2)+'deg';
 const ry=((px-0.5)*12).toFixed(2)+'deg';
 el.style.setProperty('--rx',rx);
 el.style.setProperty('--ry',ry);
 el.style.setProperty('--gx',(px*100).toFixed(1)+'%');
 el.style.setProperty('--gy',(py*100).toFixed(1)+'%');
}
function resetCard3DTilt(ev){
 const el=ev.currentTarget;
 if(!el)return;
 el.style.setProperty('--rx','0deg');
 el.style.setProperty('--ry','0deg');
 el.style.setProperty('--gx','50%');
 el.style.setProperty('--gy','50%');
}
function handleWelcome3DMove(ev){
 const el=ev.currentTarget;
 if(!el)return;
 const rect=el.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const nx=((ev.clientX-rect.left)/rect.width)-0.5;
 const ny=((ev.clientY-rect.top)/rect.height)-0.5;
 el.style.setProperty('--orb-rx',(ny*-22).toFixed(2)+'deg');
 el.style.setProperty('--orb-ry',(nx*26).toFixed(2)+'deg');
 el.style.setProperty('--orb-tx',(nx*10).toFixed(1)+'px');
 el.style.setProperty('--orb-ty',(ny*8).toFixed(1)+'px');
}
function resetWelcome3DMove(ev){
 const el=ev.currentTarget;
 if(!el)return;
 el.style.setProperty('--orb-rx','0deg');
 el.style.setProperty('--orb-ry','0deg');
 el.style.setProperty('--orb-tx','0px');
 el.style.setProperty('--orb-ty','0px');
}
function detectCockpitMode(events,task){
 const blob=(String(task||'')+' '+(Array.isArray(events)?events.map(e=>String(e?.type||'')+' '+String(e?.message||'')+' '+String(e?.tool||'')).join(' '):'')).toLowerCase();
 if(/browser|chrome|zalo|web|tab|url|http|trình duyệt|tìm kiếm/.test(blob))return {id:'browser',badge:'PHÒNG GIÁM ĐỐC 3D · ĐIỀU PHỐI WEB & PC',station:'Web Browser'};
 if(/excel|xlsx|csv|sheet|spreadsheet|bảng tính|biểu đồ|báo cáo|doanh thu|số liệu/.test(blob))return {id:'sheet',badge:'PHÒNG GIÁM ĐỐC 3D · PHÂN TÍCH & BÁO CÁO',station:'Excel Studio'};
 if(/desktop|window|screen|click|app|màn hình|ứng dụng/.test(blob))return {id:'desktop',badge:'PHÒNG GIÁM ĐỐC 3D · ĐIỀU KHIỂN WINDOWS',station:'Windows PC'};
 return {id:'neural',badge:'PHÒNG GIÁM ĐỐC 3D · TRUNG TÂM ĐIỀU HÀNH AI',station:'AI Executive'};
}
function getDeskItemSpec(step,idx,total){
 const txt=String(step?.label||'').toLowerCase();
 if(idx===0||(/nhận|đọc|tạo dữ liệu|thu thập|khởi tạo|mở/.test(txt)&&idx<total-1)){
  if(idx===0)return {kind:'inbox',zone:'HỒ SƠ ĐẦU VÀO',poseX:-82,spotX:238};
 }
 if((idx===total-1&&total>1)||/bàn giao|gửi file|hoàn tất bàn giao|tải về/.test(txt)){
  return {kind:'outbox',zone:'BÀN GIAO KẾT QUẢ',poseX:86,spotX:525};
 }
 if(/kiểm tra|nhất quán|đối soát|xác minh|xuất file|rà soát/.test(txt)||(idx===2&&total>=4)){
  return {kind:'qa',zone:'KIỂM DUYỆT & ĐÓNG DẤU',poseX:34,spotX:442};
 }
 return {kind:'monitor',zone:'MÀN HÌNH ĐIỀU HÀNH',poseX:-24,spotX:345};
}
function useWorkspaceRobot({events,active,cloudStatus,task,progress}){
 const total=Math.max(1,progress.length);
 const mode=detectCockpitMode(events,task);
 const isLive=Boolean(active||['queued','claimed','running','verifying'].includes(cloudStatus));
 const runningIdx=progress.findIndex(s=>s.phase==='running');
 const failedIdx=progress.findIndex(s=>s.phase==='failed');
 const liveTargetIdx=runningIdx!==-1?runningIdx:failedIdx!==-1?failedIdx:total-1;
 const [tourIdx,setTourIdx]=React.useState(0);
 const [hoverIdx,setHoverIdx]=React.useState(null);
 React.useEffect(()=>{
  if(isLive){setTourIdx(liveTargetIdx);return}
  if(total<=1){setTourIdx(0);return}
  const timer=setInterval(()=>{
   setTourIdx(prev=>(prev+1)%total);
  },2500);
  return()=>clearInterval(timer);
 },[isLive,liveTargetIdx,total]);
 const botIdx=hoverIdx!==null&&hoverIdx<total?hoverIdx:isLive?liveTargetIdx:(tourIdx%total);
 const doneCount=progress.filter(s=>s.phase!=='running'&&s.phase!=='failed').length;
 return {mode,isLive,doneCount,total,botIdx,setHoverIdx};
}
function CeoOfficeRoom3D({mode,isLive,doneCount,total,botIdx,progress,activeSpec,activeStep,onSelectStation}){
 const pose=activeSpec.kind;
 const extLabel=mode.id==='sheet'?'XLSX':'FILE';
 return <div className="ceo-room-viewport" aria-hidden="true">
  <div className="ceo-room-speech">
   <span className="ceo-speech-badge">👔 KHÂU {String(botIdx+1).padStart(2,'0')}/{String(total).padStart(2,'0')} · {activeSpec.zone}</span>
   <strong className="ceo-speech-text">{activeStep?.label||'Giám đốc đang điều hành công việc…'}</strong>
  </div>
  <svg className={'ceo-room-svg is-pose-'+pose} viewBox="0 0 760 250" preserveAspectRatio="xMidYMid slice">
   <defs>
    <linearGradient id="ceoBackWall" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#1b2842"/>
     <stop offset="100%" stopColor="#10192d"/>
    </linearGradient>
    <linearGradient id="ceoSideWallL" x1="0" y1="0" x2="1" y2="0">
     <stop offset="0%" stopColor="#243556"/>
     <stop offset="100%" stopColor="#16223a"/>
    </linearGradient>
    <linearGradient id="ceoSideWallR" x1="0" y1="0" x2="1" y2="0">
     <stop offset="0%" stopColor="#152038"/>
     <stop offset="100%" stopColor="#223252"/>
    </linearGradient>
    <linearGradient id="ceoFloor" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#3b2618"/>
     <stop offset="55%" stopColor="#2a1a10"/>
     <stop offset="100%" stopColor="#1a0f09"/>
    </linearGradient>
    <linearGradient id="ceoRug" x1="0" y1="0" x2="1" y2="1">
     <stop offset="0%" stopColor="#1e3a5f"/>
     <stop offset="100%" stopColor="#0f2342"/>
    </linearGradient>
    <linearGradient id="ceoSky" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#09152e"/>
     <stop offset="60%" stopColor="#1d3b6e"/>
     <stop offset="100%" stopColor="#3b6998"/>
    </linearGradient>
    <linearGradient id="ceoDeskTop" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#6e4226"/>
     <stop offset="100%" stopColor="#4a2a16"/>
    </linearGradient>
    <linearGradient id="ceoDeskFront" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#3d2210"/>
     <stop offset="100%" stopColor="#241308"/>
    </linearGradient>
    <linearGradient id="ceoSpot" x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34"/>
     <stop offset="60%" stopColor="#fbbf24" stopOpacity="0.14"/>
     <stop offset="100%" stopColor="#fbbf24" stopOpacity="0"/>
    </linearGradient>
   </defs>

   {/* 3D Room Architecture: Ceiling, Back Wall, Perspective Side Walls & Hardwood Floor */}
   <rect x="0" y="0" width="760" height="250" fill="#0d1526"/>
   <polygon points="0,0 760,0 648,18 112,18" fill="#111b30"/>
   <rect x="112" y="18" width="536" height="134" fill="url(#ceoBackWall)"/>
   <polygon points="0,0 112,18 112,152 0,224" fill="url(#ceoSideWallL)"/>
   <polygon points="648,18 760,0 760,224 648,152" fill="url(#ceoSideWallR)"/>
   <polygon points="0,224 112,152 648,152 760,224 760,250 0,250" fill="url(#ceoFloor)"/>

   {/* Hardwood Floor Perspective Planks & Baseboards */}
   <line x1="112" y1="152" x2="648" y2="152" stroke="#5c3d28" strokeWidth="2.5"/>
   <line x1="0" y1="224" x2="112" y2="152" stroke="#5c3d28" strokeWidth="2"/>
   <line x1="760" y1="224" x2="648" y2="152" stroke="#5c3d28" strokeWidth="2"/>
   <line x1="200" y1="152" x2="105" y2="250" stroke="#4d311f" strokeWidth="1" opacity="0.55"/>
   <line x1="295" y1="152" x2="245" y2="250" stroke="#4d311f" strokeWidth="1" opacity="0.55"/>
   <line x1="380" y1="152" x2="380" y2="250" stroke="#4d311f" strokeWidth="1" opacity="0.55"/>
   <line x1="465" y1="152" x2="515" y2="250" stroke="#4d311f" strokeWidth="1" opacity="0.55"/>
   <line x1="560" y1="152" x2="655" y2="250" stroke="#4d311f" strokeWidth="1" opacity="0.55"/>

   {/* Luxury Executive Area Rug Under the Desk */}
   <polygon points="142,168 618,168 676,240 84,240" fill="url(#ceoRug)" stroke="#fbbf24" strokeWidth="1.5" strokeOpacity="0.55"/>
   <polygon points="154,173 606,173 656,234 104,234" fill="none" stroke="#38bdf8" strokeWidth="0.8" strokeOpacity="0.35" strokeDasharray="4 3"/>

   {/* LEFT WALL: Floor-to-Ceiling Penthouse Window & City Skyline */}
   <polygon points="14,16 98,27 98,144 14,194" fill="url(#ceoSky)" stroke="#475569" strokeWidth="2.5"/>
   <circle cx="38" cy="46" r="7" fill="#fef08a" opacity="0.85"/>
   {/* City Skyscrapers Outside Window */}
   <polygon points="20,188 20,104 36,100 36,179" fill="#0f172a"/>
   <polygon points="38,178 38,84 58,80 58,166" fill="#1e293b"/>
   <polygon points="60,165 60,96 76,94 76,156" fill="#0f172a"/>
   <polygon points="78,155 78,110 94,108 94,145" fill="#1e293b"/>
   {/* Glowing City Building Windows */}
   <rect x="43" y="92" width="3" height="4" fill="#fbbf24" opacity="0.8"/>
   <rect x="50" y="92" width="3" height="4" fill="#38bdf8" opacity="0.8"/>
   <rect x="43" y="102" width="3" height="4" fill="#fde047" opacity="0.7"/>
   <rect x="50" y="112" width="3" height="4" fill="#fbbf24" opacity="0.85"/>
   <rect x="65" y="106" width="3" height="3" fill="#38bdf8" opacity="0.75"/>
   <rect x="65" y="116" width="3" height="3" fill="#fbbf24" opacity="0.8"/>
   {/* Window Mullion Bars */}
   <line x1="58" y1="22" x2="58" y2="167" stroke="#334155" strokeWidth="2"/>
   <line x1="14" y1="98" x2="98" y2="85" stroke="#334155" strokeWidth="1.8"/>

   {/* BACK WALL LEFT: Built-in Mahogany Executive Bookshelf & Trophy Cabinet */}
   <g className="ceo-bookshelf">
    <rect x="132" y="30" width="96" height="122" rx="3" fill="#2a180d" stroke="#5c3820" strokeWidth="2"/>
    <rect x="137" y="35" width="86" height="26" fill="#1a0f08"/>
    <rect x="137" y="66" width="86" height="26" fill="#1a0f08"/>
    <rect x="137" y="97" width="86" height="26" fill="#1a0f08"/>
    {/* Books & Golden Trophy on Shelves */}
    <rect x="142" y="42" width="6" height="18" rx="1" fill="#3b82f6"/>
    <rect x="150" y="44" width="5" height="16" rx="1" fill="#ef4444"/>
    <rect x="157" y="40" width="7" height="20" rx="1" fill="#10b981"/>
    <rect x="166" y="43" width="5" height="17" rx="1" fill="#f59e0b"/>
    <circle cx="204" cy="49" r="6" fill="#fbbf24"/>
    <rect x="200" y="55" width="8" height="4" fill="#d97706"/>
    <rect x="144" y="72" width="8" height="19" rx="1" fill="#6366f1"/>
    <rect x="154" y="74" width="6" height="17" rx="1" fill="#06b6d4"/>
    <rect x="162" y="71" width="7" height="20" rx="1" fill="#ec4899"/>
    <rect x="186" y="74" width="28" height="17" rx="2" fill="#334155" stroke="#64748b" strokeWidth="1"/>
    <rect x="143" y="103" width="10" height="19" rx="1" fill="#0ea5e9"/>
    <rect x="155" y="104" width="8" height="18" rx="1" fill="#14b8a6"/>
    <rect x="165" y="102" width="9" height="20" rx="1" fill="#f97316"/>
   </g>

   {/* BACK WALL CENTER: Executive Glass Strategy Wall Screen */}
   <g className="ceo-wall-board">
    <rect x="256" y="26" width="248" height="76" rx="6" fill="#0c1933" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.65"/>
    <rect x="262" y="31" width="236" height="12" rx="3" fill="#15294d"/>
    <circle cx="270" cy="37" r="2.5" fill="#10b981"/>
    <text x="278" y="40" fill="#7dd3fc" fontSize="7.5" fontWeight="800" letterSpacing="0.7">LINSUMI EXECUTIVE SUITE · {mode.station.toUpperCase()}</text>
    {/* Wall Board Mini Charts */}
    <polyline points="270,86 292,74 314,79 338,60 362,65 386,50 410,54" fill="none" stroke="#38bdf8" strokeWidth="2"/>
    <polyline points="270,92 292,84 314,87 338,75 362,77 386,66 410,62" fill="none" stroke="#10b981" strokeWidth="1.5" strokeDasharray="3 2"/>
    <rect x="430" y="68" width="8" height="22" rx="1.5" fill="#3b82f6"/>
    <rect x="443" y="58" width="8" height="32" rx="1.5" fill="#06b6d4"/>
    <rect x="456" y="63" width="8" height="27" rx="1.5" fill="#10b981"/>
    <rect x="469" y="50" width="8" height="40" rx="1.5" fill="#a855f7"/>
   </g>

   {/* BACK WALL RIGHT: Executive Wall Clock, Monstera Office Tree & Designer Floor Lamp */}
   <g className="ceo-wall-decor">
    <circle cx="552" cy="48" r="16" fill="#0f172a" stroke="#fbbf24" strokeWidth="2"/>
    <line x1="552" y1="48" x2="552" y2="38" stroke="#f8fafc" strokeWidth="1.8" strokeLinecap="round"/>
    <line x1="552" y1="48" x2="560" y2="48" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round"/>
    {/* Designer Floor Lamp */}
    <line x1="622" y1="62" x2="622" y2="154" stroke="#d97706" strokeWidth="2.5"/>
    <ellipse cx="622" cy="154" rx="12" ry="4" fill="#b45309"/>
    <polygon points="608,64 636,64 630,48 614,48" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5"/>
    {/* Potted Office Tree */}
    <polygon points="566,136 594,136 589,156 571,156" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="1"/>
    <ellipse cx="580" cy="118" rx="14" ry="18" fill="#065f46"/>
    <ellipse cx="570" cy="122" rx="11" ry="13" fill="#047857"/>
    <ellipse cx="590" cy="122" rx="11" ry="13" fill="#059669"/>
    <ellipse cx="580" cy="110" rx="10" ry="12" fill="#10b981"/>
   </g>

   {/* RIGHT WALL: Framed Executive Certificate & Wainscot Panel */}
   <polygon points="670,48 736,38 736,102 670,108" fill="#1e293b" stroke="#fbbf24" strokeWidth="2"/>
   <line x1="682" y1="64" x2="724" y2="59" stroke="#94a3b8" strokeWidth="2"/>
   <line x1="682" y1="76" x2="716" y2="72" stroke="#38bdf8" strokeWidth="2"/>
   <circle cx="718" cy="88" r="5" fill="#fbbf24"/>

   {/* Ceiling Spotlight Cone Tracking the Active Workstation on the CEO Desk */}
   <polygon className="ceo-spot-beam"
    points={`380,18 ${activeSpec.spotX-58},175 ${activeSpec.spotX+58},175`}
    fill="url(#ceoSpot)"/>

   {/* ========================================================================
      THE CEO ("ÔNG GIÁM ĐỐC") & HIGH-BACK LEATHER EXECUTIVE CHAIR BEHIND DESK
      ======================================================================== */}
   <g className="ceo-actor-group" style={{transform:`translateX(${activeSpec.poseX}px)`}}>
    {/* High-Back Tufted Black Leather Executive Chair */}
    <rect x="346" y="72" width="68" height="78" rx="14" fill="#111827" stroke="#374151" strokeWidth="2.5"/>
    <rect x="354" y="64" width="52" height="16" rx="7" fill="#1f2937" stroke="#fbbf24" strokeWidth="1.2"/>
    <line x1="356" y1="95" x2="404" y2="95" stroke="#1f2937" strokeWidth="2"/>
    <line x1="356" y1="115" x2="404" y2="115" stroke="#1f2937" strokeWidth="2"/>
    {/* Chair Gold Trim & Padded Armrests */}
    <rect x="336" y="124" width="12" height="22" rx="4" fill="#1f2937" stroke="#4b5563" strokeWidth="1.5"/>
    <rect x="412" y="124" width="12" height="22" rx="4" fill="#1f2937" stroke="#4b5563" strokeWidth="1.5"/>

    {/* CEO Torso: Tailored Navy/Charcoal Executive Suit, White Shirt & Red Silk Tie */}
    <path d="M350,148 L354,110 C355,103 364,99 380,99 C396,99 405,103 406,110 L410,148 Z" fill="#1e293b" stroke="#334155" strokeWidth="1.5"/>
    {/* White Dress Shirt V-Neck */}
    <polygon points="371,100 389,100 380,128" fill="#f8fafc"/>
    {/* Suit Lapels */}
    <polygon points="365,100 371,100 376,126 362,120" fill="#0f172a"/>
    <polygon points="395,100 389,100 384,126 398,120" fill="#0f172a"/>
    {/* Crimson Power Tie & Gold Tie Clip */}
    <polygon points="378,103 382,103 384,132 380,137 376,132" fill="#dc2626"/>
    <rect x="377" y="118" width="6" height="2" fill="#fbbf24"/>
    {/* Gold CEO Pocket Square */}
    <polygon points="392,116 399,116 397,111" fill="#fbbf24"/>

    {/* CEO Head, Executive Hair & Gold-Rimmed Glasses */}
    <g className="ceo-head-group">
     <rect x="375" y="92" width="10" height="10" rx="3" fill="#fcd34d"/>
     <circle cx="380" cy="79" r="16" fill="#fde68a" stroke="#f59e0b" strokeWidth="0.8"/>
     {/* Executive Styled Hair */}
     <path d="M364,78 C363,64 372,59 382,60 C392,60 397,66 396,77 C393,71 387,68 379,68 C371,68 367,72 364,78 Z" fill="#1e293b"/>
     {/* Gold-Rimmed Executive Glasses */}
     <rect x="369" y="74" width="9" height="6" rx="2" fill="#0f172a" fillOpacity="0.15" stroke="#d97706" strokeWidth="1.4"/>
     <rect x="382" y="74" width="9" height="6" rx="2" fill="#0f172a" fillOpacity="0.15" stroke="#d97706" strokeWidth="1.4"/>
     <line x1="378" y1="77" x2="382" y2="77" stroke="#d97706" strokeWidth="1.3"/>
     <circle cx="373.5" cy="77" r="1.4" fill="#0f172a"/>
     <circle cx="386.5" cy="77" r="1.4" fill="#0f172a"/>
     {/* Confident Smile */}
     <path d="M375,86 Q380,90 385,86" fill="none" stroke="#92400e" strokeWidth="1.5" strokeLinecap="round"/>
    </g>

    {/* CEO Animated Arms & Hands (Pose adapts to active workstation) */}
    <g className="ceo-arms-group">
     {/* Left Suit Arm & Hand */}
     <path className="ceo-arm-left" d="M353,110 Q342,130 356,144" fill="none" stroke="#1e293b" strokeWidth="10" strokeLinecap="round"/>
     <circle className="ceo-hand-left" cx="358" cy="145" r="5" fill="#fde68a"/>
     {/* Right Suit Arm & Hand */}
     <path className="ceo-arm-right" d="M407,110 Q418,130 404,144" fill="none" stroke="#1e293b" strokeWidth="10" strokeLinecap="round"/>
     <circle className="ceo-hand-right" cx="402" cy="145" r="5" fill="#fde68a"/>
    </g>
   </g>

   {/* ========================================================================
      THE GRAND 3D MAHOGANY EXECUTIVE DESK & 4 INTERACTIVE WORKSTATIONS
      ======================================================================== */}
   {/* 3D Desk Top Surface (Trapezoid) */}
   <polygon points="175,140 585,140 628,176 132,176" fill="url(#ceoDeskTop)" stroke="#8b5a2b" strokeWidth="2"/>
   {/* Leather Executive Desk Pad in Center */}
   <polygon points="275,144 485,144 504,171 256,171" fill="#1e293b" stroke="#475569" strokeWidth="1"/>
   {/* 3D Desk Front Mahogany Panel */}
   <polygon points="144,176 616,176 610,234 150,234" fill="url(#ceoDeskFront)" stroke="#6e4226" strokeWidth="2"/>
   <rect x="168" y="184" width="130" height="40" rx="3" fill="#2c180b" stroke="#5c3820" strokeWidth="1.2"/>
   <rect x="462" y="184" width="130" height="40" rx="3" fill="#2c180b" stroke="#5c3820" strokeWidth="1.2"/>
   {/* Gold CEO Nameplate on Desk Front */}
   <rect x="316" y="192" width="128" height="24" rx="4" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.6"/>
   <text x="380" y="207" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="800" letterSpacing="1">CEO · LINSUMI AI</text>

   {/* WORKSTATION 1 (LEFT OF DESK): Architect Lamp & 2-Tier Inbox Document Tray */}
   <g className={'desk-station-svg is-st-inbox'+(pose==='inbox'?' is-active':'')} onClick={()=>onSelectStation(0)}>
    {/* Golden Architect Desk Lamp */}
    <ellipse cx="182" cy="164" rx="11" ry="4" fill="#d97706"/>
    <polyline points="182,164 172,136 194,122" fill="none" stroke="#fbbf24" strokeWidth="2.5"/>
    <polygon points="190,118 206,124 200,132 186,126" fill="#f59e0b"/>
    {/* 2-Tier Document Tray & Animated Papers */}
    <polygon points="212,150 264,150 270,166 206,166" fill="#334155" stroke="#64748b" strokeWidth="1.2"/>
    <g className="svg-inbox-papers">
     <polygon points="216,158 258,158 262,138 220,138" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1"/>
     <line x1="224" y1="143" x2="252" y2="143" stroke="#3b82f6" strokeWidth="1.8"/>
     <line x1="224" y1="148" x2="248" y2="148" stroke="#94a3b8" strokeWidth="1.5"/>
     <line x1="224" y1="153" x2="242" y2="153" stroke="#94a3b8" strokeWidth="1.5"/>
    </g>
    <rect x="210" y="161" width="56" height="7" rx="2" fill="#1e293b" stroke="#fbbf24" strokeWidth="0.8"/>
   </g>

   {/* WORKSTATION 2 (CENTER-LEFT OF DESK): Dual Curved Ultrawide Monitors & Keyboard */}
   <g className={'desk-station-svg is-st-monitor'+(pose==='monitor'?' is-active':'')} onClick={()=>onSelectStation(Math.min(1,total-1))}>
    {/* Monitor Stand */}
    <rect x="340" y="148" width="16" height="10" fill="#475569"/>
    <ellipse cx="348" cy="159" rx="18" ry="4" fill="#334155"/>
    {/* Curved Ultrawide Monitor Screen */}
    <rect x="296" y="110" width="104" height="42" rx="5" fill="#091326" stroke={pose==='monitor'?'#38bdf8':'#64748b'} strokeWidth="2.2"/>
    <rect x="300" y="114" width="96" height="6" rx="2" fill="#16284c"/>
    <circle cx="305" cy="117" r="1.8" fill="#ef4444"/>
    <circle cx="310" cy="117" r="1.8" fill="#f59e0b"/>
    <circle cx="315" cy="117" r="1.8" fill="#10b981"/>
    {/* Animated 3D Bars & Data on CEO's Monitor */}
    <g className="svg-monitor-bars">
     <rect className="mbar b1" x="306" y="132" width="8" height="15" rx="1" fill="#10b981"/>
     <rect className="mbar b2" x="318" y="124" width="8" height="23" rx="1" fill="#38bdf8"/>
     <rect className="mbar b3" x="330" y="128" width="8" height="19" rx="1" fill="#6366f1"/>
     <rect className="mbar b4" x="342" y="122" width="8" height="25" rx="1" fill="#a855f7"/>
    </g>
    <line x1="358" y1="126" x2="390" y2="126" stroke="#38bdf8" strokeWidth="2"/>
    <line x1="358" y1="133" x2="386" y2="133" stroke="#64748b" strokeWidth="2"/>
    <line x1="358" y1="140" x2="382" y2="140" stroke="#10b981" strokeWidth="2"/>
    {/* Glowing Mechanical Keyboard */}
    <polygon points="316,161 380,161 384,169 312,169" fill="#0f172a" stroke="#38bdf8" strokeWidth="0.9"/>
   </g>

   {/* WORKSTATION 3 (CENTER-RIGHT OF DESK): Contract Ledger Pad & CEO Approval Stamp */}
   <g className={'desk-station-svg is-st-qa'+(pose==='qa'?' is-active':'')} onClick={()=>onSelectStation(Math.min(2,total-1))}>
    {/* Open Contract Book / Ledger */}
    <polygon points="418,144 476,144 482,167 414,167" fill="#fef9c3" stroke="#d97706" strokeWidth="1.5"/>
    <line x1="448" y1="144" x2="448" y2="167" stroke="#d97706" strokeWidth="1"/>
    <line x1="423" y1="150" x2="443" y2="150" stroke="#64748b" strokeWidth="1.4"/>
    <line x1="423" y1="155" x2="443" y2="155" stroke="#64748b" strokeWidth="1.4"/>
    <line x1="423" y1="160" x2="439" y2="160" stroke="#10b981" strokeWidth="1.6"/>
    {/* Stamped Seal Badge */}
    <rect x="453" y="153" width="22" height="9" rx="2" fill="#dcfce7" stroke="#059669" strokeWidth="1.2"/>
    <text x="464" y="160" textAnchor="middle" fill="#047857" fontSize="5.5" fontWeight="900">DUYỆT ✓</text>
    {/* Animated Executive Hand Stamper */}
    <g className="svg-qa-stamper">
     <rect x="458" y="134" width="12" height="11" rx="2" fill="#dc2626" stroke="#fca5a5" strokeWidth="1"/>
     <rect x="461" y="128" width="6" height="6" rx="3" fill="#fbbf24"/>
    </g>
   </g>

   {/* WORKSTATION 4 (RIGHT OF DESK): Cloud File Delivery Dock & CEO Espresso Cup */}
   <g className={'desk-station-svg is-st-outbox'+(pose==='outbox'?' is-active':'')} onClick={()=>onSelectStation(total-1)}>
    {/* Holographic Delivery Transmitter Pad */}
    <ellipse cx="526" cy="161" rx="26" ry="7" fill="#0f172a" stroke="#10b981" strokeWidth="1.8"/>
    <ellipse cx="526" cy="161" rx="18" ry="4" fill="#06b6d4" opacity="0.45"/>
    {/* Levitating 3D Deliverable File Crystal */}
    <g className="svg-outbox-parcel">
     <polygon points="506,126 546,126 546,154 506,154" opacity="0.18" fill="#10b981"/>
     <rect x="506" y="128" width="40" height="22" rx="5" fill="#059669" stroke="#6ee7b7" strokeWidth="1.5"/>
     <text x="526" y="142" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="900">{extLabel} ↑</text>
    </g>
    {/* CEO Porcelain Coffee Cup & Rising Steam */}
    <ellipse cx="578" cy="164" rx="10" ry="3.5" fill="#e2e8f0"/>
    <rect x="571" y="153" width="14" height="10" rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1"/>
    <path className="svg-coffee-steam" d="M576,149 Q574,143 578,139 M581,149 Q579,143 583,139" fill="none" stroke="#cbd5e1" strokeWidth="1.3" strokeLinecap="round" opacity="0.7"/>
   </g>
  </svg>
 </div>;
}
function ActivitySteps({events,active,cloudStatus,artifacts=[],task=''}){
 const progress=buildUserProgress({events,active,cloudStatus,artifacts,task});
 if(!progress.length)return null;
 const {mode,isLive,doneCount,total,botIdx,setHoverIdx}=useWorkspaceRobot({events,active,cloudStatus,task,progress});
 const activeStep=progress[botIdx]||progress[progress.length-1];
 const activeSpec=getDeskItemSpec(activeStep,botIdx,total);
 return <section className="chat-job-progress" aria-label="Tiến độ xử lý">
  <div className={'chat-cockpit-3d is-ceo-office-3d is-mode-'+mode.id+(isLive?' is-live':' is-done')}
   onPointerLeave={()=>setHoverIdx(null)}>
   <div className="exec-office-header" aria-hidden="true">
    <div className="cockpit-header-left">
     <span className="cockpit-mode-badge"><i className="cockpit-live-dot"/>{mode.badge}</span>
     <div className="cockpit-telemetry-mini">
      <span className="t-node is-on">Cloud</span>
      <span className="t-beam is-streaming"><i/></span>
      <span className="t-node is-on">{mode.station}</span>
     </div>
    </div>
    <span className="cockpit-step-counter">{isLive?'Giám đốc đang xử lý · ':'Hoàn tất · '}{doneCount}/{total} khâu</span>
   </div>
   <CeoOfficeRoom3D mode={mode} isLive={isLive} doneCount={doneCount} total={total} botIdx={botIdx} progress={progress} activeSpec={activeSpec} activeStep={activeStep} onSelectStation={setHoverIdx}/>
   <ol className="chat-progress-list ceo-floor-steps">
    {progress.map(step=>{
     const idx=progress.indexOf(step);
     const isBotHere=idx===botIdx;
     const spec=getDeskItemSpec(step,idx,total);
     return <li key={step.key}
      onPointerEnter={()=>setHoverIdx(idx)}
      className={'chat-progress-step ceo-floor-step'+
       (step.phase==='running'?' is-running':step.phase==='failed'?' is-error':' is-done-step')+
       (isBotHere?' is-bot-focus':'')}>
      <span className="ceo-step-num" aria-hidden="true">{String(idx+1).padStart(2,'0')}</span>
      <div className="ceo-step-body">
       <small className="ceo-step-zone" aria-hidden="true">{spec.zone}</small>
       <span className="ceo-step-label">{step.label}</span>
      </div>
     </li>;
    })}
   </ol>
  </div>
 </section>;
}
function fileBadge(name=''){
 const ext=(String(name).split('.').pop()||'').toLowerCase();
 if(['xlsx','xls','xlsm','csv'].includes(ext))return {label:ext.toUpperCase(),kind:'is-sheet'};
 if(ext==='pdf')return {label:'PDF',kind:'is-pdf'};
 if(['doc','docx'].includes(ext))return {label:'DOCX',kind:'is-doc'};
 if(['ppt','pptx'].includes(ext))return {label:'PPTX',kind:'is-slide'};
 if(['png','jpg','jpeg','webp','gif'].includes(ext))return {label:'IMG',kind:'is-img'};
 return {label:(ext&&ext.length<=5?ext.toUpperCase():'FILE'),kind:'is-file'};
}
function renderInlineMarkdown(text,keyPrefix='m'){
 const str=String(text||'');
 const pattern=/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
 const parts=[];
 let last=0,match,idx=0;
 while((match=pattern.exec(str))!==null){
  if(match.index>last)parts.push(str.slice(last,match.index));
  const token=match[0];
  if(token.startsWith('**')&&token.endsWith('**')){
   const inner=token.slice(2,-2);
   const isMetric=/\d/.test(inner)&&/(?:%|đồng|triệu|tỷ|nghìn|đơn|ngày|tháng|năm|KB|MB|GB|KH\d)/i.test(inner);
   parts.push(<strong key={keyPrefix+'-b-'+(idx++)} className={'chat-md-strong'+(isMetric?' is-metric':'')}>{inner}</strong>);
  }else if(token.startsWith('`')&&token.endsWith('`')){
   parts.push(<code key={keyPrefix+'-c-'+(idx++)} className="chat-md-code">{token.slice(1,-1)}</code>);
  }
  last=pattern.lastIndex;
 }
 if(last<str.length)parts.push(str.slice(last));
 return parts.length?parts:str;
}
function FormattedMessage({text,artifacts,delivery}){
 const raw=String(text||'');
 const hasArtifacts=Array.isArray(artifacts)&&artifacts.length>0;
 // PC-local paths are not downloadable URLs from a remote browser.
 const withoutPcLinks=raw.replace(/^\s*\[[^\]]+\]\(sandbox:\/mnt\/data\/[A-Za-z]:\/[^)\n]+\)\s*$/gim,'');
 const cleaned=hasArtifacts||delivery?.expected>0
  ?withoutPcLinks.replace(/^\s*\[[^\]]+\]\((?:outputs|\.\/outputs|\/outputs|sandbox:\/?outputs)\/[^)\n]+\)\s*$/gim,'')
      .replace(/\[[^\]]+\]\((?:outputs|\.\/outputs|\/outputs|sandbox:\/?outputs)\/[^)\n]+\)/gi,'')
  :withoutPcLinks;
 const lines=cleaned.replace(/\r\n/g,'\n').split('\n');
 const blocks=[];
 let listItems=[],listType=null,paraLines=[],bKey=0;
 const flushPara=()=>{
  if(!paraLines.length)return;
  const joined=paraLines.join('\n').trim();
  paraLines=[];
  if(!joined)return;
  if(/^\*\*[^*\n]+:\*\*$/.test(joined)||/^\*\*[^*\n]+\*\*:$/.test(joined)){
   const title=joined.replace(/^\*\*|\*\*:?$/g,'').replace(/:$/,'');
   blocks.push(<div key={'h-'+(bKey++)} className="chat-md-heading">{title}</div>);
   return;
  }
  const subLines=joined.split('\n');
  blocks.push(<p key={'p-'+(bKey++)} className="chat-md-p">
   {subLines.map((line,idx)=>idx===0?renderInlineMarkdown(line,'p'+bKey+'-'+idx):<React.Fragment key={'br-'+idx}><br/>{renderInlineMarkdown(line,'p'+bKey+'-'+idx)}</React.Fragment>)}
  </p>);
 };
 const flushList=()=>{
  if(!listItems.length)return;
  const items=listItems;
  const ordered=listType==='ol';
  listItems=[];listType=null;
  blocks.push(ordered
   ?<ol key={'ol-'+(bKey++)} className="chat-md-list is-ordered">{items.map((it,idx)=><li key={idx}>{renderInlineMarkdown(it,'li'+bKey+'-'+idx)}</li>)}</ol>
   :<ul key={'ul-'+(bKey++)} className="chat-md-list">{items.map((it,idx)=><li key={idx}>{renderInlineMarkdown(it,'li'+bKey+'-'+idx)}</li>)}</ul>);
 };
 for(const rawLine of lines){
  const trimmed=rawLine.trim();
  if(!trimmed){
   flushPara();
   flushList();
   continue;
  }
  const quoteMatch=trimmed.match(/^>\s+(.+)$/);
  if(quoteMatch){
   flushPara();flushList();
   blocks.push(<div key={'q-'+(bKey++)} className="chat-md-callout">{renderInlineMarkdown(quoteMatch[1],'q'+bKey)}</div>);
   continue;
  }
  const headingMatch=trimmed.match(/^(#{1,3})\s+(.+)$/);
  if(headingMatch){
   flushPara();flushList();
   blocks.push(<div key={'h-'+(bKey++)} className="chat-md-heading">{renderInlineMarkdown(headingMatch[2],'h'+bKey)}</div>);
   continue;
  }
  const bulletMatch=trimmed.match(/^[-*•]\s+(.+)$/);
  if(bulletMatch){
   flushPara();
   if(listType&&listType!=='ul')flushList();
   listType='ul';
   listItems.push(bulletMatch[1]);
   continue;
  }
  const orderedMatch=trimmed.match(/^\d+[.)]\s+(.+)$/);
  if(orderedMatch){
   flushPara();
   if(listType&&listType!=='ol')flushList();
   listType='ol';
   listItems.push(orderedMatch[1]);
   continue;
  }
  if(listType)flushList();
  paraLines.push(trimmed);
 }
 flushPara();
 flushList();
 if(!blocks.length)return <div className="chat-md-prose">{raw}</div>;
 return <div className="chat-md-prose">{blocks}</div>;
}
function JobArtifacts({artifacts,status}){
 if(!Array.isArray(artifacts)||!artifacts.length)return null;
 return <section className="job-artifacts" aria-label="File kết quả">
  {artifacts.map(file=>{
   const badge=fileBadge(file.name);
   return <a key={file.id} className="job-artifact-card"
    onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt}
    href={'/api/ai/artifacts/'+encodeURIComponent(file.id)+'/download'} download={file.name}>
    <span className="artifact-shimmer" aria-hidden="true"/>
    <span className={'job-artifact-icon '+badge.kind}>
     <SymbolIcon name="file"/>
     <b className="job-artifact-ext">{badge.label}</b>
    </span>
    <span className="job-artifact-info"><strong title={file.name}>{file.name}</strong>
     <small>{Number(file.size)>1024*1024?(file.size/1024/1024).toFixed(1)+' MB':Math.max(1,Math.ceil(file.size/1024))+' KB'} · Lưu 3 ngày{status==='needs_review'?' · Chưa xác minh số liệu':''}</small></span>
    <span className="job-artifact-download" aria-label={'Tải '+file.name} aria-hidden="true"><span className="job-artifact-dl-label">Tải về</span><span className="job-artifact-dl-arrow">↓</span></span>
   </a>;
  })}
 </section>;
}
function fillQuickPrompt(text){
 const el=document.getElementById('chat-text');
 if(!el)return;
 el.value=text;
 el.dispatchEvent(new Event('input',{bubbles:true}));
 el.focus();
}
function useChatRuntimeStatus(logged,jobStatus){
 const [info,setInfo]=React.useState(null);
 React.useEffect(()=>{
  if(!logged){setInfo(null);return}
  let cancelled=false;
  const load=async()=>{
   try{
    const [modelsRes,creditsRes]=await Promise.all([
     fetch('/api/ai/models',{credentials:'same-origin',cache:'no-store'}),
     fetch('/api/ai/credits',{credentials:'same-origin',cache:'no-store'})
    ]);
    const models=modelsRes.ok?await modelsRes.json().catch(()=>null):null;
    const credits=creditsRes.ok?await creditsRes.json().catch(()=>null):null;
    if(cancelled||(!models&&!credits))return;
    const chosen=models?.effective||models?.selection||models?.defaultModel;
    setInfo({
     model:chosen?.model||null,
     byok:Boolean(models?.useMyApiKey),
     credits:typeof credits?.balanceCredits==='number'?credits.balanceCredits:null,
     minCredits:typeof credits?.minCreditsToSend==='number'?credits.minCreditsToSend:10
    });
   }catch{}
  };
  void load();
  const reload=()=>void load();
  window.addEventListener('linsumi-model-changed',reload);
  return()=>{cancelled=true;window.removeEventListener('linsumi-model-changed',reload)};
 },[logged,jobStatus]);
 return info;
}
function ChatEmptyWelcome({m,runtime}){
 const dev=m?.devices?.find(d=>d.id===m.activeDevice)||m?.devices?.[0];
 const online=Boolean(dev&&m?.presence?.[dev.id]);
 const lowCredit=runtime&&!runtime.byok&&typeof runtime.credits==='number'&&runtime.credits<Math.max(20,runtime.minCredits||10);
 const armed=Boolean(m?.remoteToolsEnabled);
 return <div className="chat-empty-welcome" onPointerMove={handleWelcome3DMove} onPointerLeave={resetWelcome3DMove}>
  <div className={'chat-empty-emblem is-3d-orb'+(online?' is-online':'')+(armed?' is-armed':'')} aria-hidden="true">
   <span className="orb-aura"/>
   <span className="orb-ring orb-ring-1"/>
   <span className="orb-ring orb-ring-2"/>
   <span className="orb-ring orb-ring-3"/>
   <span className="orb-particle orb-p1"/>
   <span className="orb-particle orb-p2"/>
   <span className="orb-particle orb-p3"/>
   <span className="orb-core"><SymbolIcon name="sparkles"/></span>
  </div>
  <h2 className="chat-empty-title">Hôm nay LinSuMi giúp gì cho bạn?</h2>
  <p className="chat-empty-sub">Giao việc xử lý bảng tính, đọc tài liệu trên PC hoặc gõ <code>@</code> để chạy quy trình tự động.</p>
  <div className="chat-telemetry-bridge" aria-hidden="true">
   <span className="telemetry-node is-active"><i className="telemetry-dot"/>Bạn</span>
   <span className="telemetry-track is-online"><i className="telemetry-comet"/></span>
   <span className="telemetry-node is-active"><i className="telemetry-dot"/>Cloud AI</span>
   <span className={'telemetry-track'+(online?' is-online':'')+(armed?' is-armed':'')}><i className="telemetry-comet"/></span>
   <span className={'telemetry-node'+(online?' is-online':'')+(armed?' is-armed':'')}>
    <i className="telemetry-dot"/>{dev?(dev.display_name||'My PC'):'PC Agent'}
   </span>
  </div>
  <div className="chat-empty-status-strip" aria-label="Trạng thái không gian làm việc">
   <span className={'chat-empty-chip'+(online?' is-online':'')}>
    <i className="chat-empty-dot" aria-hidden="true"/>
    {dev?(dev.display_name||'My PC')+' · '+(online?'Sẵn sàng':'Ngoại tuyến'):'Chưa kết nối PC'}
   </span>
   <span className={'chat-empty-chip'+(m?.remoteToolsEnabled?' is-active':'')}>
    Quyền PC: {m?.remoteToolsEnabled?'Đã bật':'Đang tắt'}
   </span>
   {runtime?.model&&<span className="chat-empty-chip">Model: {runtime.model}</span>}
   {runtime&&(runtime.byok
    ?<span className="chat-empty-chip is-active">BYOK · API key riêng</span>
    :typeof runtime.credits==='number'&&<span className={'chat-empty-chip'+(lowCredit?' is-warning':'')}>
     Credit: {runtime.credits.toLocaleString('vi-VN')}
    </span>)}
  </div>
  <div className="chat-empty-grid">
   <button type="button" className="chat-starter-card" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} onClick={()=>fillQuickPrompt('Tổng hợp dữ liệu thành file Excel hoàn chỉnh, tạo bảng tổng quan kèm biểu đồ và nêu các điểm đáng chú ý.')}>
    <span className="card-3d-glare" aria-hidden="true"/>
    <strong><span className="chat-starter-icon"><SymbolIcon name="bar-chart"/></span>Lập báo cáo Excel &amp; Biểu đồ</strong>
    <small>Tự động đối soát số liệu, kiểm chứng công thức &amp; gửi file .xlsx</small>
   </button>
   <button type="button" className="chat-starter-card" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} onClick={()=>fillQuickPrompt('Đọc file tài liệu đính kèm hoặc trên PC, tóm tắt các ý chính, số liệu quan trọng và các mục cần lưu ý.')}>
    <span className="card-3d-glare" aria-hidden="true"/>
    <strong><span className="chat-starter-icon"><SymbolIcon name="file"/></span>Tóm tắt &amp; Phân tích tài liệu</strong>
    <small>Đọc nhanh hợp đồng PDF, Word, CSV và trích xuất điểm cốt lõi</small>
   </button>
   <button type="button" className="chat-starter-card" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} onClick={()=>fillQuickPrompt('Mở trình duyệt trên PC, tra cứu và tổng hợp thông tin theo yêu cầu rồi lập bảng kết quả.')}>
    <span className="card-3d-glare" aria-hidden="true"/>
    <strong><span className="chat-starter-icon"><SymbolIcon name="monitor"/></span>Làm việc trên Browser &amp; PC</strong>
    <small>Tự động thao tác web và ứng dụng khi bật công tắc quyền PC</small>
   </button>
   <button type="button" className="chat-starter-card" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} onClick={()=>fillQuickPrompt('@')}>
    <span className="card-3d-glare" aria-hidden="true"/>
    <strong><span className="chat-starter-icon"><SymbolIcon name="zap"/></span>Gọi nhanh quy trình @workflow</strong>
    <small>Thực thi kịch bản nhiều bước đã lưu chỉ với một lệnh gọi</small>
   </button>
  </div>
 </div>;
}
function ArtifactDeliveryStatus({delivery}){
 if(!delivery||delivery.status==='delivered')return null;
 const expired=delivery.status==='expired';
 return <p className={'chat-artifact-delivery'+(expired?' is-error':'')} role="status">
  {expired?'Không thể gửi file: thời hạn bàn giao đã hết. File có thể vẫn còn trên PC.':
   'AI đã xử lý xong · Đang gửi file kết quả ('+delivery.received+'/'+delivery.expected+'). Nếu mất mạng, PC sẽ tự thử lại.'}
 </p>;
}
function UserTurnAttachments({attachments}){
 if(!Array.isArray(attachments)||!attachments.length)return null;
 return <div className="chat-user-attachments" aria-label="Tệp đính kèm đã gửi">
  {attachments.map((file,idx)=>{
   const isImg=/^image\/(png|jpeg|webp|gif)$/i.test(file.mime||'')||/\.(png|jpe?g|webp|gif)$/i.test(file.name||'')||Boolean(file.preview);
   const url=file.preview||(/^[a-f0-9-]{36}$/i.test(file.id||'')?'/api/ai/uploads/'+encodeURIComponent(file.id):null);
   const sizeLabel=Number(file.size)>1024*1024?(file.size/1024/1024).toFixed(1)+' MB':Math.max(1,Math.ceil(Number(file.size||0)/1024))+' KB';
   if(isImg&&url){
    return <a key={file.id||idx} className="chat-user-attachment-img-wrap" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} href={url} target="_blank" rel="noopener noreferrer" title={file.name}>
     <img className="chat-user-attachment-img" src={url} alt={file.name||'Ảnh đính kèm'} loading="lazy"/>
     <span className="chat-user-attachment-caption">{file.name} · {sizeLabel}</span>
    </a>;
   }
   const badge=fileBadge(file.name||'');
   return <a key={file.id||idx} className="chat-user-attachment-chip" onPointerMove={handleCard3DTilt} onPointerLeave={resetCard3DTilt} href={url||'#'} download={file.name||undefined} title={file.name}>
    <span className={'chat-user-attachment-ext '+badge.kind}>{badge.label}</span>
    <span className="chat-user-attachment-meta">
     <strong>{file.name}</strong>
     <small>{sizeLabel}</small>
    </span>
   </a>;
  })}
 </div>;
}
function ChatMessages({m}){
 const turns=m.turns||[];
 const runtime=useChatRuntimeStatus(m.logged,m.job?.status);
 return <>
  <div className="date-chip">{turns.length?'':<span>Bắt đầu trò chuyện với LinSuMi</span>}</div>
  {!turns.length&&<ChatEmptyWelcome m={m} runtime={runtime}/>}
  {turns.flatMap((turn,i)=>{
   const currentJob=m.job?.conversationId===m.activeId&&m.job?.id===turn.job_id?m.job:null;
   const isTurnActive=Boolean((currentJob&&!terminal.has(currentJob.status))||['queued','claimed','running','verifying'].includes(turn.status));
   const response=turn.response===null||turn.response===undefined
     ?turn.status==='failed'?jobFailureText(turn.error_code)
      :turn.status==='cancelled'?'Tác vụ đã được hủy.'
      :turn.status==='needs_review'?'Tác vụ cần kiểm tra lại. Xem trạng thái và log để biết chi tiết.'
      :turn.status==='completed'?'Tác vụ đã hoàn thành nhưng chưa có nội dung phản hồi.'
      :currentJob?.cancelling?'LinSuMi đang dừng tác vụ…'
      :currentJob?.status==='verifying'?'LinSuMi đang chuyển kết quả…'
      :'LinSuMi đang xử lý…'
     :String(turn.response);
   const jobId=turn.job_id||((m.job?.conversationId===m.activeId&&i===turns.length-1)?m.job.id:null);
   return [
    <div key={'user-'+i} className="chat-row user"><div className="message-content">
     <div className="message-bubble">
      <UserTurnAttachments attachments={turn.attachments}/>
      {turn.prompt&&<div className="chat-user-prompt-text">{turn.prompt}</div>}
     </div>
     <span className="chat-timestamp">{timeLabel(turn.created_at)}</span>
    </div></div>,
    <div key={'assistant-'+i} className={'chat-row assistant'+(isTurnActive?' is-active-turn':'')} data-job-id={jobId||undefined}>
     <span className="assistant-icon"><span className="assistant-orb-ring" aria-hidden="true"/><SymbolIcon name="sparkles"/></span>
     <div className="message-content">
      <div className="message-bubble">
       <FormattedMessage text={response} artifacts={turn.artifacts} delivery={turn.delivery}/>
       <JobArtifacts artifacts={turn.artifacts} status={turn.status}/>
       <ArtifactDeliveryStatus delivery={turn.delivery}/>
       {jobId&&m.activeId===(m.job?.conversationId||m.activeId)&&i===turns.length-1&&
        <ActivitySteps events={m.jobEvents} active={Boolean(m.job)} cloudStatus={m.job?.id===jobId?m.job.status:turn.status} artifacts={turn.artifacts} task={turn.prompt||''}/>}
      </div>
      <span className="chat-timestamp">{timeLabel(turn.finished_at||turn.created_at)}</span>
     </div>
    </div>
   ];
  })}
 </>;
}
function DeviceOptions({m}){return <>
 {m.devices.map(d=><button type="button" key={d.id}
  className={'pc-option'+(m.activeDevice===d.id?' selected':'')}
  data-pc={d.id} role="option" aria-selected={m.activeDevice===d.id}
  onClick={()=>m.selectDevice(d.id)}>
  <span className={'small-state '+(m.presence[d.id]?'online':'offline')}></span>
  <span>{d.display_name||'My PC'}</span>
 </button>)}
 </>}
function SavedHistory({m}){return <>
  {m.conversations.filter(c=>!c.draft).length===0&&<p>Chưa có hội thoại được lưu.</p>}
  {m.conversations.filter(c=>!c.draft).map(c=>
  <div className="history-library-row" key={c.id}>
   <button type="button" className="history-library-open" onClick={()=>m.openSaved(c)}>{c.title||'Cuộc trò chuyện'}</button>
   <button type="button" className="history-library-action" aria-label={'Đổi tên '+c.title}
    onClick={()=>m.renameSaved(c)}>Đổi tên</button>
   <button type="button" className="history-library-action history-library-delete"
    aria-label={'Xóa '+c.title} onClick={()=>m.deleteSaved(c)}>Xóa</button>
  </div>)}
 </>}
function LogRows({m}){return <>
 {m.logData.logs?.length?m.logData.logs.map((r,i)=><tr className="log-row" key={r.id||i} title={r.status==='cancelled'?'Token có thể chưa gồm lượt xử lý cuối.':undefined}>
 <td className="log-no-cell">{((Number(m.logData.page)||1)-1)*(Number(m.logData.pageSize)||Number(m.pageSize)||10)+i+1}</td>
 <td className="log-prompt-cell"><button type="button" className="log-prompt-link"
  onClick={()=>m.openLogDetails(r.id)} aria-label={'Xem log: '+(r.promptPreview||'Prompt')}>
  {r.promptPreview||'—'}</button></td>
 {m.logData.isAdmin&&<td className="log-user-cell">{r.username||'—'}</td>}
 <td className="log-token-cell"><span className="log-token-values" title="Input / Output / Cache">
  {r.usage?[token(r.usage,'input_tokens'),token(r.usage,'output_tokens'),
    token(r.usage,'cached_input_tokens')].join('/'):''}
 </span></td>
 <td className="log-credit-cell">{Number.isSafeInteger(r.creditsCharged)?r.creditsCharged.toLocaleString('vi-VN'):''}</td>
 <td className="log-status-cell"><span className={'log-status-badge is-'+(r.status||'unknown')}>{({queued:'Đang chờ',claimed:'Đã nhận',running:'Đang chạy',verifying:'Đang kiểm tra',completed:'Hoàn thành',failed:'Lỗi',cancelled:'Đã hủy',needs_review:'Cần xem lại',waiting_approval:'Chờ quyền'})[r.status]||r.status||'—'}</span></td>
 <td className="log-time-cell">{Number(r.createdAt)?new Date(r.createdAt*1000).toLocaleString('vi-VN'):'—'}</td>
 </tr>):<tr><td className="log-empty" colSpan={m.logData.isAdmin?7:6}>Không tìm thấy yêu cầu nào.</td></tr>}
 </>}

function LogDetailDialog({m}){
 const ref=React.useRef(null);
 React.useEffect(()=>{
  const node=ref.current;
  if(node&&!node.open)node.showModal();
  return ()=>{if(node?.open)node.close()};
 },[]);
 const d=m.logDetail;
 if(!d)return null;
 return <dialog className="log-detail-dialog" ref={ref} onCancel={event=>{event.preventDefault();m.closeLogDetails()}}>
  <div className="log-detail-header"><div><small>LinSuMi · LOG</small><h2>Chi tiết hội thoại</h2></div>
   <button type="button" className="log-detail-close" aria-label="Đóng chi tiết log" onClick={m.closeLogDetails}>✕</button></div>
  {d.loading?<p>Đang tải…</p>:d.error?<p role="alert">{d.error}</p>:<div className="log-detail-content">
   {d.username&&<p className="log-detail-owner"><strong>User:</strong> {d.username}</p>}
   <section><h3>Prompt của user</h3><pre>{d.prompt||'—'}</pre></section>
   {d.username&&<>
    <section><h3>Phản hồi AI</h3><pre>{d.response??'Chưa có phản hồi được lưu.'}</pre></section>
    <section><h3>Prompt gửi đến AI (kèm hướng dẫn/setting)</h3>
     <pre>{d.executionPrompt??'Job này chưa lưu bản prompt thực thi đầy đủ.'}</pre></section>
    <section><h3>SDK / Runtime Settings</h3>
     <pre>{d.sdkInput?JSON.stringify(d.sdkInput,null,2):'Job này chưa lưu SDK settings.'}</pre></section>
    <p className="log-detail-note">Các hướng dẫn nội bộ do SDK quản lý không nằm trong snapshot LinSuMi.</p>
   </>}
  </div>}
 </dialog>;
}

function renderStatic(node,key,m){
 if(node.nodeType===Node.TEXT_NODE)return node.textContent;
 if(node.nodeType!==Node.ELEMENT_NODE)return null;
 const el=node,tag=el.tagName.toLowerCase(),id=el.id||'';
 const props={key};
 for(const attr of Array.from(el.attributes)){
  if(attr.name.startsWith('on'))continue;
  const name=attrNames[attr.name]||attr.name;
  if(name==='value')props.defaultValue=attr.value;
  else if(name==='checked')props.defaultChecked=true;
  else if(name==='style'){
   const pairs=attr.value.split(';').map(v=>v.trim()).filter(Boolean).map(pair=>{
    const pos=pair.indexOf(':');return pos===-1?[]:[
     pair.slice(0,pos).trim().replace(/-([a-z])/g,(_x,c)=>c.toUpperCase()),
     pair.slice(pos+1).trim()
    ];
   }).filter(x=>x.length===2);
   props.style=Object.fromEntries(pairs);
  }else if(name!=='selected')props[name]=bools.has(name)?true:attr.value;
 }
 if(id==='auth-screen'){props.hidden=m.logged||!m.publicAuthVisible;props.className='auth-screen'+(m.profile?' needs-setup':'');}
 if(id==='nav-dashboard')props.hidden=m.account?.role!=='admin';
 if(id==='linsumi-app')props.hidden=!m.logged;
 if(id?.startsWith('page-')){props.hidden=id!=='page-'+m.page;props.className='page'+(id==='page-'+m.page?' is-current':'');}
 if(id==='login-form')props.hidden=Boolean(m.challenge);
 if(id==='two-factor-login-form')props.hidden=!m.challenge;
 if(id==='account-setup-panel')props.hidden=m.profile!=='username';
 if(id==='force-password-panel')props.hidden=m.profile!=='password';
 if(id==='auth-result')props.hidden=!m.authResult;
 if(id==='two-factor-enable'){props.hidden=Boolean(m.twoFactor.enabled);props.disabled=Boolean(m.twoFactor.enabled||m.twoFactorSetup);}
 if(id==='two-factor-disable-form')props.hidden=!m.twoFactor.enabled;
 if(id==='two-factor-backups')props.hidden=!m.backups?.length;
 if(id==='pc-options')props.hidden=!m.pcOptions;
 if(id==='pc-status-dot')props.className='pc-status-dot'+(m.presence[m.activeDevice]?'':' offline');
 if(id==='offline-mask')props.hidden=Boolean(m.presence[m.activeDevice]);
 if(id==='live-screen-frame'){props.hidden=!m.screen.url;props.src=m.screen.url||undefined;}
 if(id==='chat-live-state')props.hidden=true;
 if(id==='composer'){
  const jobActive=Boolean(m.job&&!terminal.has(m.job.status));
  props.className='composer'+(m.remoteToolsEnabled?' is-remote-armed':'')+(jobActive?' is-job-active':'');
 }
 if(id==='job-resume-request')props.hidden=!m.job||!terminal.has(m.job.status)||!['failed','needs_review'].includes(m.job.status)||!m.job.thread_id||Boolean(m.approval);
 if(id==='job-cancel')props.hidden=!m.job||terminal.has(m.job.status)||Boolean(m.job.cancelling);
 if(id==='job-approve')props.hidden=m.approval?.status!=='pending';
 if(id==='job-resume')props.hidden=m.approval?.status!=='approved';
 if(id==='chat-send-stop'){
  props.type=m.stopButton?'button':'submit';props.title=m.stopButton?'Dừng tác vụ':'Gửi';
  props['aria-label']=m.stopButton?'Dừng tác vụ':'Gửi tin nhắn';
  props.className='submit-icon'+(m.stopButton?' is-stop':'');
  props.disabled=m.busy||Boolean(m.job?.cancelling);
 }
 if(id==='log-prev')props.disabled=(m.logData.page||1)<=1;
 if(id==='log-next')props.disabled=(m.logData.page||1)>=(m.logData.totalPages||1);
 if(id==='log-page-size'){props.value=String(m.pageSize);delete props.defaultValue;}
 if(id==='log-search'){props.value=m.logSearch;delete props.defaultValue;props.onChange=ev=>m.onChange(ev.currentTarget);}
 if(id==='log-user-header')props.hidden=!m.logData.isAdmin;
 if(id==='pc-button')props['aria-expanded']=m.pcOptions;
 if(el.matches('button[data-tab]')){
  const active=el.getAttribute('data-tab')===m.page;
  props.className='bottom-tab'+(active?' active':'');props['aria-current']=active?'page':undefined;
 }
 if(el.matches('button[data-theme]')){
  const selected=el.getAttribute('data-theme')===m.theme;
  props.className=selected?'selected':'';props['aria-pressed']=selected;
 }
 if(tag==='form')props.onSubmit=m.onForm;
 if(tag==='button'){
  props.onClick=(ev)=>m.onAction(ev);
  if(['chat-attach','chat-mic','chat-send-stop'].includes(id))
   props.onPointerDown=keepComposerTextFocus;
 }
 if(tag==='select')props.onChange=ev=>m.onChange(ev.currentTarget);
 if(id==='chat-text')props.onKeyDown=ev=>m.onKeyDown(ev.currentTarget,ev);
 if(id==='chat-files')props.onChange=ev=>m.onFilesSelected(ev.currentTarget);
 if(id==='open-recovery')props.onClick=ev=>{ev.preventDefault();m.onAction(ev)};

 // React-controlled presentation slots; text is escaped by React by default.
 const dynamic={
  'admin-dashboard':()=>m.page==='dashboard'&&m.account?.role==='admin'?<AdminDashboard navigate={m.onClick}/>:null,
  'ai-model-settings':()=> <AiModelSettings account={m.account} logged={m.logged} notify={m.setToast}/>,
  'workflow-settings':()=> <WorkflowSettings account={m.account} logged={m.logged} notify={m.setToast}/>,
  'workflow-mention':()=> <WorkflowMention logged={m.logged}/>,
  'account-name':()=>'Tài khoản: '+String(m.account?.username||''),
  'auth-message':()=>m.authMessage,
  'auth-result-title':()=>m.authResult?.title||'',
  'auth-result-content':()=>m.authResult?.text||'',
  'account-setup-prompt':()=>m.authMessage||'Thiết lập tên đăng nhập và mật khẩu.',
  'two-factor-status':()=>m.twoFactor.enabled
    ?'Đã bật xác thực hai bước · còn '+(m.twoFactor.backupRemaining||0)+' mã dự phòng.'
    :m.twoFactor.pending?'Thiết lập 2FA chưa hoàn tất.':'Chưa bật xác thực hai bước.',
  'two-factor-backup-codes':()=>m.backups?.join('\n')||'',
  'pc-name':()=>m.devices.find(d=>d.id===m.activeDevice)?.display_name||'Chọn PC',
  'pc-options':()=> <DeviceOptions m={m}/>,
  'settings-device-list':()=> <>{m.devices.map(d=><div key={d.id} className="setting-inline">
   <span>{d.display_name||'PC'}</span><span className={m.presence[d.id]?'green-text':'dim-text'}>
   {m.presence[d.id]?'● Online':'● Offline'}</span></div>)}</>,
  'recovery-device':()=> <>
   <option value="">Thêm PC mới</option>
   {m.devices.map(d=><option key={d.id} value={d.id}>{d.display_name||'PC'}</option>)}
  </>,
  'conversation-list':()=> <Tabs m={m}/>,
  'chat-attachments':()=> <AttachmentTray m={m}/>,
  'chat-remote-tools':()=> <RemoteToolsControl m={m}/>,
  'chat-model-picker':()=> <ChatModelPicker m={m}/>,
  'messages':()=> <ChatMessages m={m}/>,
  'conversation-library':()=> <SavedHistory m={m}/>,
  'log-list':()=> <LogRows m={m}/>,
  'log-page-info':()=> 'Trang '+(m.logData.page||1)+' / '+(m.logData.totalPages||1),
  'job-actions-state':()=>m.jobStatus,
  'job-event-timeline':()=> <ActivitySteps events={m.jobEvents} active={m.stopButton}/>,
  'screen-state-label':()=>m.screen.label,
  'screen-play':()=>m.screen.playing?'Ⅱ':'▶',
  'activity-hint':()=> 'Hoạt động AI sẽ cập nhật khi kết nối.',
  'toast':()=>m.toast?.text||''
 };
 if(id==='toast')props.className='toast'+(m.toast?' visible':'')+(m.toast?.error?' error':'');
 if(id==='two-factor-uri')props.href=m.twoFactorSetup?.uri||'#';
 if(id==='chat-send-stop')return React.createElement('button',props,
  <SymbolIcon name={m.stopButton?'stop':'arrow-up'}/>);
 if(id==='log-page-size')return React.createElement(tag,props,
  [10,20,50].map(n=><option value={String(n)} key={n}>{n} dòng</option>));
 if(Object.prototype.hasOwnProperty.call(dynamic,id))
  return React.createElement(tag,props,dynamic[id]());
 if(empty.has(tag))return React.createElement(tag,props);
 const children=Array.from(el.childNodes,(child,i)=>renderStatic(child,i,m));
 if(el.classList?.contains('chat-topbar')){
  children.push(<ChatTopbarStatus key="chat-topbar-status" m={m}/>);
 }
 return React.createElement(tag,props,...children);
}
function MobileMenu({m}){
 const [open,setOpen]=React.useState(false),[typing,setTyping]=React.useState(false);
 const [host,setHost]=React.useState(null);
 // Normalized floating position stays usable after rotation and refresh.
 const [pos,setPos]=React.useState({x:1,y:.5});
 const [bounds,setBounds]=React.useState({w:375,h:667});
 const [panelHeight,setPanelHeight]=React.useState(210);
 const drag=React.useRef(null),latest=React.useRef(pos),moved=React.useRef(false);
 // Move only the floating DOM layer while dragging; updating React state on
 // every touchmove would rerender the entire live Chat, causing Safari stutter.
 React.useEffect(()=>()=>{if(drag.current?.frame)cancelAnimationFrame(drag.current.frame)},[]);
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const key='linsumi-mobile-quick-position-v1';
 React.useEffect(()=>{
  setHost(document.getElementById('linsumi-app'));
  const el=document.getElementById('chat-text');
  const focus=()=>{setTyping(true);setOpen(false)},blur=()=>setTyping(false);
  const outside=ev=>{if(!ev.target?.closest?.('#mobile-quick-nav'))setOpen(false)};
  const escape=ev=>{if(ev.key==='Escape')setOpen(false)};
  el?.addEventListener('focus',focus);el?.addEventListener('blur',blur);
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{el?.removeEventListener('focus',focus);el?.removeEventListener('blur',blur);
   document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[]);
 React.useEffect(()=>{
  if(!host)return;
  try{
   const saved=JSON.parse(localStorage.getItem(key)||'null');
   if(Array.isArray(saved)&&saved.length===2&&saved.every(n=>typeof n==='number'&&Number.isFinite(n))){
    const p={x:clamp(saved[0],0,1),y:clamp(saved[1],0,1)};
    latest.current=p;setPos(p);
   }
  }catch{}
  const measure=()=>{
   const r=host.getBoundingClientRect();
   setBounds({w:r.width||375,h:r.height||667});
  };
  measure();
  window.addEventListener('resize',measure);
  window.visualViewport?.addEventListener('resize',measure);
  return()=>{
   window.removeEventListener('resize',measure);
   window.visualViewport?.removeEventListener('resize',measure);
  };
 },[host]);
 React.useEffect(()=>{
  if(open){
   const h=document.getElementById('mobile-quick-panel')?.offsetHeight;
   if(h>0)setPanelHeight(h);
  }
 },[open,pos,bounds]);
 const margin=12,bubble=52;
 const x=margin+pos.x*Math.max(0,bounds.w-bubble-2*margin);
 const y=margin+pos.y*Math.max(0,bounds.h-bubble-2*margin);
 const leftSpace=x-margin-10,rightSpace=bounds.w-x-bubble-margin-10;
 const menuRight=rightSpace>leftSpace;
 const panelWidth=Math.min(182,Math.max(90,Math.max(leftSpace,rightSpace)));
 const panelTop=clamp(y+bubble/2-panelHeight/2,8,Math.max(8,bounds.h-panelHeight-8));
 const down=e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  const nav=e.currentTarget.parentElement;
  if(!nav||!host)return;
  const box=nav.getBoundingClientRect(),root=host.getBoundingClientRect();
  // Lock the original thumb-to-bubble offset on pointerdown. Safari may change
  // its visual viewport mid-gesture; the starting screen rect stays anchored.
  drag.current={id:e.pointerId,sx:e.clientX,sy:e.clientY,
   left:box.left,top:box.top,root,nav,dx:0,dy:0,frame:0,dragged:false};
  moved.current=false;
  e.currentTarget.setPointerCapture?.(e.pointerId);
 };
 const move=e=>{
  const d=drag.current;
  if(!d||d.id!==e.pointerId)return;
  const deltaX=e.clientX-d.sx,deltaY=e.clientY-d.sy;
  if(!d.dragged&&Math.hypot(deltaX,deltaY)<7)return;
  if(!d.dragged){
   d.dragged=true;
   setOpen(false);
  }
  // Preserve the exact initial finger offset, rather than measuring new
  // layouts or recomputing normalized React position on every move.
  const left=clamp(d.left+deltaX,d.root.left+margin,d.root.right-bubble-margin);
  const top=clamp(d.top+deltaY,d.root.top+margin,d.root.bottom-bubble-margin);
  d.dx=left-d.left;d.dy=top-d.top;
  if(!d.frame){
   d.frame=requestAnimationFrame(()=>{
    d.frame=0;
    if(drag.current===d){
     d.nav.style.transform='translate3d('+d.dx+'px,'+d.dy+'px,0)';
    }
   });
  }
  e.preventDefault();
 };
 const end=e=>{
  const d=drag.current;
  if(!d||d.id!==e.pointerId)return;
  if(d.frame){cancelAnimationFrame(d.frame);d.frame=0;}
  drag.current=null;
  moved.current=d.dragged;
  if(d.dragged){
   // Safari can change the root viewport during a gesture. Never use the
   // root rectangle captured on pointerdown to calculate release position.
   // Preserve the pixel-perfect *visible* rectangle, then synchronize the
   // normalized React state and the root size in one batched commit.
   // Flush a pending compositor frame so the last finger movement is visible.
   d.nav.style.transform='translate3d('+d.dx+'px,'+d.dy+'px,0)';
   const box=d.nav.getBoundingClientRect();
   const root=host.getBoundingClientRect();
   const left=clamp(box.left-root.left,margin,Math.max(margin,root.width-bubble-margin));
   const top=clamp(box.top-root.top,margin,Math.max(margin,root.height-bubble-margin));
   d.nav.style.left=left+'px';
   d.nav.style.top=top+'px';
   d.nav.style.transform='';
   const p={
    x:clamp((left-margin)/Math.max(1,root.width-bubble-2*margin),0,1),
    y:clamp((top-margin)/Math.max(1,root.height-bubble-2*margin),0,1)
   };
   latest.current=p;
   setBounds({w:root.width,h:root.height});
   setPos(p);
   try{localStorage.setItem(key,JSON.stringify([p.x,p.y]))}catch{}
  }else d.nav.style.transform='';
  if(e.currentTarget.hasPointerCapture?.(e.pointerId))
   e.currentTarget.releasePointerCapture(e.pointerId);
 };
 const toggle=e=>{
  if(moved.current&&e.detail!==0){moved.current=false;e.preventDefault();return;}
  moved.current=false;setOpen(v=>!v);
 };
 const items=[...(m.account?.role==='admin'?[['dashboard','Dashboard','layout-dashboard',false]]:[]),
  ['desktop','Live Desktop','monitor',true],['chat','Chat','message-circle',false],
  ['logs','Log','file',false],['settings','Settings','settings',false]];
 if(!host)return null;
 return createPortal(<>
  <div id="mobile-quick-overlay" className="mobile-quick-overlay"
   hidden={!open} aria-hidden="true" onClick={()=>setOpen(false)}/>
  <div className={'mobile-quick-nav'+(open?' is-open':'')+(typing?' is-typing':'')}
   id="mobile-quick-nav" style={{left:x,top:y}}>
  <div id="mobile-quick-panel" className={'mobile-quick-panel'+(menuRight?' is-right':'')}
   role="menu" aria-label="Điều hướng LinSuMi" hidden={!open}
   style={{top:panelTop-y,width:panelWidth}}>
   {items.map(([tab,label,icon,disabled])=><button type="button" role="menuitem" key={tab}
    data-mobile-target={tab} className={'mobile-quick-item'+(m.page===tab?' is-selected':'')}
    disabled={disabled} aria-disabled={disabled||undefined} aria-current={m.page===tab?'page':undefined}
    onClick={()=>{if(disabled)return;setOpen(false);m.onClick({dataset:{tab}})}}>
    <SymbolIcon name={icon}/><span>{label}{disabled&&<small>Tạm ẩn trong V4</small>}</span>
   </button>)}
  </div>
  <button id="mobile-quick-toggle" type="button" className="mobile-quick-toggle"
   aria-label={open?'Đóng menu':'Mở menu'} aria-haspopup="menu" aria-controls="mobile-quick-panel"
   aria-expanded={open} onPointerDown={down} onPointerMove={move}
   onPointerUp={end} onPointerCancel={end} onClick={toggle}>
   <svg className="icon mobile-quick-launch" aria-hidden="true"><use href="#i-grid-nav"/></svg>
   <svg className="icon mobile-quick-close" aria-hidden="true"><use href="#i-x"/></svg>
  </button>
 </div></>,host);
}
function TwoFactorSetupModal({m}){
 const modal=React.useRef(null);
 React.useEffect(()=>{
  const dialog=modal.current;
  if(dialog&&!dialog.open)dialog.showModal();
  return ()=>{if(dialog?.open)dialog.close()};
 },[]);
 const close=()=>m.onClick({id:'two-factor-modal-close'});
 return <dialog ref={modal} id="two-factor-setup-modal" className="two-factor-modal"
  aria-labelledby="two-factor-modal-heading"
  onCancel={event=>{event.preventDefault();close()}}
  onClick={event=>{if(event.target===modal.current)close()}}>
  <div className="two-factor-modal-content">
   <header className="two-factor-modal-header">
    <h2 id="two-factor-modal-heading">Bật xác thực hai bước</h2>
    <button type="button" id="two-factor-modal-close" aria-label="Đóng thiết lập 2FA" onClick={close}>×</button>
   </header>
   <p>Quét mã QR bằng Google Authenticator, Microsoft Authenticator hoặc ứng dụng tương thích.</p>
   <div className="two-factor-qr-frame">
    <div id="two-factor-qr" className="two-factor-qr" role="group"
      aria-label="Mã QR liên kết Authenticator">
     <QRCodeSVG value={m.twoFactorSetup.uri} size={224} marginSize={4} level="M"
      fgColor="#10172c" bgColor="#ffffff" title="Mã QR thiết lập Authenticator LinSuMi"
      data-testid="two-factor-qr-svg"/>
    </div>
    <small>Quét mã bằng ứng dụng Authenticator trên một thiết bị khác.</small>
    <details className="two-factor-manual">
     <summary>Không quét được? Nhập khóa thủ công</summary>
     <p>Nhập khóa này trong ứng dụng Authenticator. Không chia sẻ cho người khác.</p>
     <code id="two-factor-secret" className="two-factor-secret">{m.twoFactorSetup.secret}</code>
     <button type="button" id="two-factor-copy-secret" className="live-action"
      onClick={()=>m.onClick({id:'two-factor-copy-secret'})}>Sao chép khóa</button>
    </details>
   </div>
   <p className="two-factor-same-device">Đang dùng chính iPhone này?
    <a id="two-factor-uri" href={m.twoFactorSetup.uri}> Mở bằng Authenticator / Mật khẩu</a>
   </p>
   <form id="two-factor-confirm-form" className="live-form" onSubmit={m.onForm}>
    <label htmlFor="two-factor-confirm-code">Mã xác minh 6 chữ số</label>
    <input id="two-factor-confirm-code" inputMode="numeric" autoComplete="one-time-code"
      pattern="[0-9]{6}" maxLength={6} type="text" required placeholder="000000"
      aria-label="Mã Authenticator 6 chữ số"/>
    <button type="submit">Xác minh và bật 2FA</button>
   </form>
   <small className="two-factor-expiry">Mã thiết lập hết hạn sau 10 phút. Nếu hết hạn, đóng và mở lại.</small>
  </div>
 </dialog>;
}
function compareVersionStrings(a,b){
 const rx=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?/;
 const pa=typeof a==='string'&&a.match(rx),pb=typeof b==='string'&&b.match(rx);
 if(!pa||!pb)return null;
 for(let i=1;i<=3;i++){
  const x=Number(pa[i]),y=Number(pb[i]);
  if(x!==y)return x>y?1:-1;
 }
 if(!pa[4]||!pb[4])return pa[4]===pb[4]?0:pa[4]?-1:1;
 return pa[4]===pb[4]?0:pa[4]>pb[4]?1:-1;
}
function UpdateNotice({m}){
 const info=m.updateInfo;
 if(!m.logged||!info)return null;
 const cmpRequest=compareVersionStrings(info.currentVersion,info.requestVersion);
 const requestSuperseded=cmpRequest!==null&&cmpRequest>0;
 const requestAlreadyReached=cmpRequest!==null&&cmpRequest>=0;
 const phase=info.progress?.stage||'idle';
 const active=['approved','installing'].includes(info.manualStatus)&&!requestAlreadyReached;
 const failed=info.manualStatus==='failed'&&!requestAlreadyReached;
 const complete=info.manualStatus==='completed'&&!info.updateAvailable&&!requestSuperseded;
 if(!active&&!complete&&!failed&&!info.updateAvailable)return null;
 const noticeId=failed?(info.requestReleaseId||'none')+':'+(info.latestReleaseId||'none')
   :active?(info.requestReleaseId||'none'):(info.latestReleaseId||info.requestReleaseId||'none');
 if(!active&&m.updateDismissed===noticeId)return null;
 const blocked=active||m.updateBusy||!info.online||info.activeJobs>0||!info.updateAvailable;
 const label=active?'Đang cập nhật LinSuMi':failed?'Cập nhật thất bại':complete?'Cập nhật thành công':'Có bản cập nhật LinSuMi';
 const showAttempt=(active||failed||complete)&&!requestSuperseded;
 const steps=[
  {id:'waiting_pc',title:info.manualStatus==='installing'?'PC đã nhận yêu cầu':'Chờ PC nhận yêu cầu'},
  {id:'downloading',title:'Tải bản vá'},
  {id:'verified',title:'Kiểm tra bản vá'},
  {id:'applying',title:'Cài đặt bản vá'},
  {id:'health_check',title:'Kiểm tra và khởi động lại'},
 ];
 const ordering=['waiting_pc','awaiting_report','available','downloading','verified','applying','health_check','completed'];
 const current=phase==='checking'?'awaiting_report':phase;
 const at=ordering.indexOf(current);
 const bytes=Number(info.progress?.downloadBytes)||0;
 const total=Number(info.progress?.downloadTotalBytes)||0;
 const downloadPercent=total>0?Math.min(100,Math.max(0,Math.round(bytes/total*100))):null;
 const isFailure=failed||['failed','rolled_back','needs_attention','rolling_back'].includes(current);
 const errorCode=info.progress?.errorCode||info.lastErrorCode;
 const errorStage=info.progress?.errorStage||null;
 const errorLabels={
  SYMLINK_ESCAPE:'Phát hiện liên kết thư mục không an toàn; bản cập nhật đã được hoàn tác.',
  PATCH_BASE_VERSION_MISMATCH:'Gói cập nhật không khớp phiên bản đang cài.',
  ARTIFACT_HASH_MISMATCH:'Gói cập nhật không khớp mã kiểm tra SHA-256.',
  RELEASE_NO_LONGER_APPROVED:'Bản cập nhật không còn được Cloud chấp thuận.',  POST_UPDATE_DOCTOR_FAILED:'Kiểm tra sức khỏe sau cập nhật không đạt. PC đã hoàn tác về phiên bản cũ.',  UPDATE_APPROVAL_EXPIRED:'Cloud chưa nhận kết quả đúng hạn. Hãy kiểm tra trạng thái Core trước khi thử lại.',
  DOWNLOAD_TOTAL_TIMEOUT:'Đã hết giới hạn tải 30 phút. Lần cập nhật tiếp theo sẽ tải tiếp phần còn thiếu.',
  DOWNLOAD_CONNECT_TIMEOUT:'Kết nối đến máy chủ tải bản cập nhật quá thời gian chờ.',
  DOWNLOAD_IDLE_TIMEOUT:'Không nhận được dữ liệu trong 60 giây. Phần đã tải được giữ lại trên PC.',
  DOWNLOAD_NETWORK_INTERRUPTED:'Kết nối tải bản vá bị gián đoạn sau các lần thử lại.',
  DOWNLOAD_INCOMPLETE:'Bản vá chưa đủ dung lượng; phần đã tải được giữ lại để tiếp tục.',
  DOWNLOAD_RANGE_INVALID:'Máy chủ trả về dải byte không khớp bản vá, đã dừng để bảo vệ dữ liệu.',
  DOWNLOAD_RANGE_UNSUPPORTED:'Máy chủ không hỗ trợ tải tiếp bản vá này.',
  DOWNLOAD_HTTP_503:'Máy chủ phát hành tạm thời không khả dụng.',
  ARTIFACT_SIZE_MISMATCH:'Dung lượng bản vá không chính xác; bản cập nhật chưa được cài.',
  DOWNLOAD_FILE_UNSAFE:'File tải xuống không an toàn; bản cập nhật đã được chặn.',

 };
 const failingStep=errorCode==='POST_UPDATE_DOCTOR_FAILED'&&!errorStage?'health_check':errorStage==='checking'||errorStage==='available'?'waiting_pc':errorStage;
 const failingIndex=steps.findIndex(step=>step.id===failingStep);
 const fmtBytes=n=>n>=1048576?(n/1048576).toFixed(2)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
 return <aside className="linsumi-update-notice" role="status" aria-live="polite">
  <div className="linsumi-update-notice-icon" aria-hidden="true">↑</div>
  <div className="linsumi-update-notice-body">
   <strong>{label}</strong>
   <div className="linsumi-ota-versions">
    <span>Đang cài: <strong>{info.currentVersion||'Chưa xác định'}</strong></span>
    <span>Mới nhất khả dụng: <strong>{info.latestVersion||'Không có bản phù hợp'}</strong></span>
    <span>Yêu cầu cập nhật: <strong>{showAttempt?(info.requestVersion||'Chưa xác định'):'Chưa có'}</strong></span>
   </div>
   {showAttempt&&<div className="linsumi-ota-steps">
     {steps.map((step,i)=>{
       const errored=isFailure&&failingIndex===i;
       const done=complete||isFailure&&failingIndex>=0&&i<failingIndex||
        !isFailure&&(at>ordering.indexOf(step.id));
       const running=!complete&&!isFailure&&(current===step.id||
        current==='available'&&step.id==='waiting_pc');
       return <div className={'linsumi-ota-step '+(errored?'is-error':done?'is-done':running?'is-running':'')} key={step.id}>
        <span className="linsumi-ota-step-marker" aria-hidden="true">{errored?'!':done?'✓':running?'●':String(i+1)}</span>
        <div className="linsumi-ota-step-content">
         <span>{step.title}</span>
         {running&&step.id==='waiting_pc'&&<small>Yêu cầu đã được Cloud ghi nhận. Đang đợi Core kiểm tra cập nhật.</small>}
         {running&&step.id==='downloading'&&<small>{fmtBytes(bytes)} / {total?fmtBytes(total):'Chưa có dung lượng'}{downloadPercent!==null?' ('+downloadPercent+'%)':''}</small>}
         {running&&<div className={'linsumi-ota-progress '+(downloadPercent!==null&&step.id==='downloading'?'has-measure':'is-indeterminate')}
           role="progressbar" aria-label={step.title}
           aria-valuemin={0} aria-valuemax={100}
           {...(step.id==='downloading'&&downloadPercent!==null?{'aria-valuenow':downloadPercent}:{})}>
          <div className="linsumi-ota-progress-fill"
           style={step.id==='downloading'&&downloadPercent!==null?{width:downloadPercent+'%'}:undefined}/>
         </div>}
        </div>
       </div>;
     })}
   </div>}
   {active&&current==='awaiting_report'&&<small>PC đã nhận yêu cầu, nhưng Cloud chưa nhận được báo cáo tiến độ từ Core. {info.currentVersion==='4.0.20'?'Core 4.0.20 báo trạng thái định kỳ khoảng 15 phút nên thông tin có thể đến muộn.':'Đang chờ Core gửi trạng thái thực tế.'}</small>} {isFailure&&<small className="linsumi-ota-error">Lỗi: {errorCode||'Chưa có mã lỗi chi tiết'}. {errorLabels[errorCode]||'Bản cập nhật chưa hoàn thành; PC giữ phiên bản cũ.'} {info.progress?.doctorRequiredMissing?.length?' Kiểm tra bắt buộc không đạt: '+info.progress.doctorRequiredMissing.join(', ')+'.':''} {failingIndex<0?'Core chưa cung cấp chính xác bước gặp lỗi.':''}</small>}
   {info.activeJobs>0&&!active&&<small>PC còn {info.activeJobs} job chưa hoàn thành.</small>}
   {!info.online&&!active&&<small>PC chưa online. Kết nối PC trước khi cập nhật.</small>}
  </div>
  <div className="linsumi-update-notice-actions">
   {info.updateAvailable&&!active&&<button type="button" onClick={m.requestUpdate} disabled={blocked}>
    {m.updateBusy?'Đang gửi...':failed?'Cập nhật bản mới':'Cập nhật'}
   </button>}
   {!active&&<button type="button" className="linsumi-update-later"
    onClick={m.dismissUpdate}>{complete?'Đóng':'Để sau'}</button>}
  </div>
 </aside>;
}
export default function MonitorView(){
 const m=useMonitorApp();
 // Unauthenticated visitors see the public Home unless they explicitly
 // open Login or arrive through the one-use PC setup/authentication flow.
 const [guestView,setGuestView]=React.useState(()=>
  location.hash.startsWith('#setup=')?'login':'home');
 React.useEffect(()=>{if(m.logged)setGuestView('home')},[m.logged]);
 const authRequired=Boolean(m.profile||m.challenge||m.authResult);
 const showLogin=!m.logged&&(guestView==='login'||authRequired);
 const visibleModel={...m,publicAuthVisible:showLogin};
 const tree=Array.from(parsed.body.childNodes,(el,i)=>renderStatic(el,i,visibleModel));
 return <>
  {tree}
  <UpdateNotice m={m}/>
  {!m.logged&&!showLogin&&<PublicLanding view={guestView}
   onNavigate={setGuestView}/>}
  {showLogin&&!authRequired&&<button type="button" id="public-back-home"
   className="public-return-home" onClick={()=>setGuestView('home')}>
   <span aria-hidden="true">←</span> Về trang chủ
  </button>}
  <MobileMenu m={m}/>{m.logDetail&&<LogDetailDialog m={m}/>} {m.twoFactorSetup&&<TwoFactorSetupModal m={m}/>}
 </>;
}
