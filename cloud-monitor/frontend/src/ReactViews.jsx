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
import {resolveToolRecovery,summarizeJobActivityStatus,filterDeveloperTrace,formatActivityDuration,redactUiText} from './activity-timeline.mjs';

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
const knownStages=[
 ['job.created','Đã tiếp nhận yêu cầu'],
 ['thread.started','Đã bắt đầu thực hiện yêu cầu'],
 ['job.cancel.requested','Đang dừng tác vụ'],
 ['job.completed','Đã hoàn thành yêu cầu'],
 ['job.cancelled','Đã dừng xử lý'],
 ['job.failed','Tác vụ gặp lỗi']
];
const token=(usage,key)=>Number.isFinite(usage?.[key])?String(usage[key]):'';
function SymbolIcon({name}){return <svg className="icon" aria-hidden="true"><use href={'#i-'+name}/></svg>}
// Preserve textarea focus through the pointer-down half of a composer
// gesture. Otherwise the focused two-row layout collapses before click, so
// image X / PC / microphone / Send move away from the finger on mobile Safari.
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
function ActivitySteps({events,active,cloudStatus,artifacts=[],task=''}){
 // Raw events are retained for debug. The default view is an evidence-based
 // summary of user-relevant work, not a transcript of each tool invocation.
 const [traceFilter,setTraceFilter]=React.useState('all');
 const source=Array.isArray(events)?events:[];
 const persistedSources=new Set(source.filter(e=>e?.sourceSeq!=null).map(e=>String(e.sourceSeq)));
 const seenKeys=new Set();
 const deduped=source.filter(e=>{
  if(!e||typeof e!=='object')return false;
  if(e.sourceSeq==null&&e.seq!=null&&persistedSources.has(String(e.seq)))return false;
  const k=e.sourceSeq!=null?'src:'+e.sourceSeq:e.seq!=null?'seq:'+e.seq:'';
  if(k){if(seenKeys.has(k))return false;seenKeys.add(k)}
  return true;
 });
 const time=value=>typeof value==='number'?value*1000:Date.parse(value)||0;
 const ordered=deduped
  .map((event,index)=>({event,index}))
  .sort((a,b)=>{
   const diff=time(a.event.at)-time(b.event.at);
   if(diff!==0)return diff;
   const seqA=Number(a.event.sourceSeq??a.event.seq??a.index);
   const seqB=Number(b.event.sourceSeq??b.event.seq??b.index);
   return seqA-seqB||a.index-b.index;
  });
 const details=[],pending=new Map(),pendingById=new Map(),stages=new Set();
 let hasRecoveredEvent=false,failureCode='',minAtMs=Infinity,maxAtMs=0;
 for(const {event,index} of ordered){
  const evMs=time(event.at);
  if(evMs>0){if(evMs<minAtMs)minAtMs=evMs;if(evMs>maxAtMs)maxAtMs=evMs}
  const type=String(event.type||event.event_type||'');
  if(type==='tool.recovered'){hasRecoveredEvent=true;continue}
  if(['tool.started','tool.completed','tool.failed'].includes(type)){
   const description=typeof event.payload?.description==='string'
    ?redactUiText(event.payload.description,220):'';
   const tool=typeof event.payload?.tool==='string'&&event.payload.tool?event.payload.tool:'unknown';
   const runtime=typeof event.payload?.runtime==='string'?event.payload.runtime:'';
   const toolCallId=typeof event.payload?.toolCallId==='string'&&event.payload.toolCallId
    ?event.payload.toolCallId:typeof event.payload?.id==='string'&&event.payload.id?event.payload.id:'';
   const meta=event.payload?.activity;
   const rawCat=meta?.category||(typeof event.payload?.category==='string'?event.payload.category:'');
   const activity=['technical','file','source','spreadsheet','browser','application'].includes(rawCat)
    ?{category:rawCat,action:String(meta?.action||event.payload?.action||'').slice(0,35),
      target:redactUiText(typeof (meta?.target??event.payload?.target)==='string'?(meta?.target??event.payload?.target):'',90),
      sheet:redactUiText(typeof meta?.sheet==='string'?meta.sheet:'',65)}:null;
   const errorCode=typeof event.payload?.errorCode==='string'?redactUiText(event.payload.errorCode,48):'';
   const errorSummary=typeof event.payload?.errorSummary==='string'?redactUiText(event.payload.errorSummary,160):'';
   const durationMs=Number.isFinite(event.payload?.durationMs)?Number(event.payload.durationMs):null;
   const explicitRecoveryStatus=typeof event.payload?.recoveryStatus==='string'?event.payload.recoveryStatus:'';
   if(type==='tool.started'){
    const step={key:'tool-'+(toolCallId||index),toolCallId,runtime,label:description||'Đang sử dụng công cụ',
     kind:'tool',tool,activity,phase:'running',startedAtMs:time(event.payload?.startedAt)||evMs||0,
     durationMs:null,errorCode:'',errorSummary:'',explicitRecoveryStatus:'',recoveryStatus:null};
    details.push(step);
    if(toolCallId)pendingById.set(toolCallId,step);
    if(!pending.has(tool))pending.set(tool,[]);
    pending.get(tool).push(step);
   }else{
    let started=toolCallId?pendingById.get(toolCallId):null;
    if(started){
     pendingById.delete(toolCallId);
     const q=pending.get(tool);if(q){const qi=q.indexOf(started);if(qi>=0)q.splice(qi,1)}
    }else if(!toolCallId){
     started=pending.get(tool)?.shift();
     if(started?.toolCallId)pendingById.delete(started.toolCallId);
    }
    const computedDuration=durationMs!=null?durationMs
     :(started?.startedAtMs&&evMs>=started.startedAtMs?evMs-started.startedAtMs:null);
    if(started){
     started.label=description||started.label;
     started.phase=type==='tool.failed'?'failed':'done';
     started.activity=activity||started.activity;
     started.runtime=runtime||started.runtime;
     started.durationMs=computedDuration;
     started.errorCode=errorCode||started.errorCode;
     started.errorSummary=errorSummary||started.errorSummary;
     started.explicitRecoveryStatus=explicitRecoveryStatus||started.explicitRecoveryStatus;
    }else details.push({key:'tool-'+(toolCallId||index),toolCallId,runtime,label:description||'Thao tác công cụ',
     kind:'tool',tool,activity,phase:type==='tool.failed'?'failed':'done',startedAtMs:evMs||0,
     durationMs:computedDuration,errorCode,errorSummary,explicitRecoveryStatus,recoveryStatus:null});
   }
   continue;
  }
  const stage=type==='job.completed.recovered'?'job.completed':type;
  if(stage==='job.failed'&&event.payload?.errorCode)failureCode=String(event.payload.errorCode);
  const entry=knownStages.find(([name])=>name===stage);
  if(!entry||stages.has(stage))continue;
  // Local completion is not authoritative until Cloud confirms.
  if(['job.completed','job.cancelled','job.failed'].includes(stage)&&
   !((stage==='job.completed'&&cloudStatus==='completed')||
     (stage==='job.cancelled'&&cloudStatus==='cancelled')||
     (stage==='job.failed'&&['failed','needs_review'].includes(cloudStatus))))continue;
  stages.add(stage);
  details.push({key:'stage-'+stage,kind:stage,label:stage==='job.failed'
   ?jobFailureText(event.payload?.errorCode,event.payload?.httpStatus):entry[1],
   phase:stage==='job.failed'?'failed':stage==='job.cancel.requested'?'running':'done'});
 }
 const rawTools=details.filter(s=>s.kind==='tool');
 resolveToolRecovery(rawTools,{hasRecoveredEvent,active,cloudStatus});
 const failures=rawTools.filter(s=>s.phase==='failed').length;
 const recoveredCount=rawTools.filter(s=>s.phase==='failed'&&s.recoveryStatus==='recovered').length;
 const unrecoveredTools=rawTools.filter(s=>s.phase==='failed'&&s.recoveryStatus==='unrecovered');
 const pendingErrorCount=rawTools.filter(s=>s.phase==='failed'&&s.recoveryStatus==='pending').length;
 const unrecoveredCount=unrecoveredTools.length;
 const lastUnrecovered=unrecoveredTools.at(-1)||null;
 // Only confirmed tool actions make completed activity claims. A script/terminal
 // call never proves file contents, row counts, formulas, or successful upload.
 const grouped=new Map();
 // Source scripts are intermediate implementation details for document/data tasks.
 // Only surface code changes when the user's task is explicitly about coding.
 const showSource=/(?:\bcode\b|\bscript\b|\bpython\b|\bjavascript\b|\btypescript\b|\brefactor\b|\bdebug\b|lập trình|mã nguồn|sửa code|viết code|chỉnh code|fix bug)/i.test(task);
 const hasDomainTool=rawTools.some(s=>s.activity&&['spreadsheet','browser','application'].includes(s.activity.category));
 const labelFor=meta=>{
  const subject=meta.target?' "'+meta.target+'"':'';
  const sheet=meta.sheet?' (sheet '+meta.sheet+')':'';
  if(meta.category==='source')return meta.action==='create'?'Tạo script'+subject:
   meta.action==='search'?'Tìm kiếm trong mã nguồn'+subject:
   meta.action==='read'?'Đọc mã nguồn'+subject:'Cập nhật script'+subject;
  if(meta.category==='spreadsheet')return (meta.action==='read'?'Đọc bảng tính':meta.action==='create'?'Tạo bảng tính':
    meta.action==='update'?'Cập nhật bảng tính':'Xử lý bảng tính')+subject+sheet;
  if(meta.category==='file')return (meta.action==='read'?'Đọc file':meta.action==='create'?'Tạo file':
    meta.action==='delete'?'Xóa file':'Cập nhật file')+subject;
  if(meta.category==='browser')return meta.action==='open'?'Mở '+(meta.target||'trình duyệt'):
   meta.action==='fill'?'Nhập dữ liệu trên trang web':
   meta.action==='click'?'Chọn mục trên trang web':'Thao tác trên trang web';
  if(meta.category==='application')return 'Mở '+(meta.target||'ứng dụng');
  if(meta.category==='technical'){
   if(meta.action==='python')return 'Chạy script Python';
   if(meta.action==='recalc')return 'Tính toán lại công thức bảng tính';
   if(meta.action==='verify')return 'Kiểm tra file kết quả';
   if(meta.action==='test')return 'Chạy kiểm thử';
  }
  return '';
 };
 for(const step of rawTools){
  const meta=step.activity;
  if(!meta||step.phase==='failed')continue;
  if(meta.category==='technical'&&!['python','recalc','verify','test'].includes(meta.action))continue;
  if((meta.category==='source'&&!showSource)&&hasDomainTool)continue;
  const label=labelFor(meta);if(!label)continue;
  const key=[meta.category,meta.action,meta.target,meta.sheet].join('|');
  const existing=grouped.get(key);
  if(existing){
   existing.count++;
   if(step.phase==='running')existing.phase='running';
   else if(existing.phase!=='running')existing.phase='done';
  }else grouped.set(key,{key,label,phase:step.phase,count:1});
 }
 const meaningful=[...grouped.values()].slice(-5);
 const latestExcel=ordered.map(o=>o.event).filter(e=>
   String(e.type||e.event_type)==='excel.verify.result').at(-1)?.payload||null;
 const excelStatus=['PASS','FAIL','UNKNOWN'].includes(latestExcel?.status)?latestExcel.status:null;
 const excelIssues=Array.isArray(latestExcel?.checks)?latestExcel.checks.slice(0,3):[];
 const excelRepairs=ordered.filter(o=>String(o.event.type||o.event.event_type)==='excel.repair.started').length;
 const deliverables=Array.isArray(artifacts)?artifacts.filter(f=>typeof f?.name==='string'):[];
 if(!meaningful.length&&!rawTools.length&&!deliverables.length&&!excelStatus)return null;
 const spanMs=maxAtMs>minAtMs&&Number.isFinite(minAtMs)?maxAtMs-minAtMs:0;
 const sumDurMs=rawTools.reduce((a,s)=>a+(Number.isFinite(s.durationMs)?s.durationMs:0),0);
 const durationText=formatActivityDuration(spanMs>0?spanMs:sumDurMs>0?sumDurMs:NaN);
 const statusInfo=summarizeJobActivityStatus({cloudStatus,active,recoveredCount,unrecoveredCount,failureCode,deliverables});
 const traceSlice=details.slice(-35);
 const visibleTrace=filterDeveloperTrace(traceSlice,traceFilter);
 return <section className="chat-job-progress" aria-label="Tiến độ xử lý">
  <div className="chat-progress-overview">
   <span className={'chat-progress-badge is-'+statusInfo.tone}>{statusInfo.label}</span>
   {rawTools.length>0&&<span className="chat-progress-stat">{rawTools.length} thao tác</span>}
   {durationText&&<span className="chat-progress-stat">{durationText}</span>}
   {recoveredCount>0&&<span className="chat-progress-stat is-recovered">{recoveredCount} lỗi đã khắc phục</span>}
   {unrecoveredCount>0&&<span className="chat-progress-stat is-error">{unrecoveredCount} lỗi chưa khắc phục</span>}
   {pendingErrorCount>0&&<span className="chat-progress-stat is-warning">{pendingErrorCount} lỗi đang xử lý</span>}
  </div>
  {meaningful.length>0&&<ol className="chat-progress-list">
   {meaningful.map(step=><li key={step.key} className={'chat-progress-step'+
    (step.phase==='running'?' is-running':'')}>
    {step.label}{step.count>1?' ('+step.count+' lần)':''}
   </li>)}
  </ol>}
  {recoveredCount>0&&unrecoveredCount===0&&<div className="chat-progress-recovery is-recovered">
   Đã tự khắc phục {recoveredCount} lỗi công cụ trong quá trình xử lý
  </div>}
  {excelStatus&&<div className={'chat-progress-recovery '+(excelStatus==='PASS'?'is-recovered':'is-error')}>
    <strong>{excelStatus==='PASS'?'Excel: kiểm tra độc lập đạt':
      excelStatus==='FAIL'?'Excel: phát hiện sai dữ liệu':'Excel: chưa đủ bằng chứng xác minh'}</strong>
    {excelRepairs>0&&<span> · {excelRepairs} lần thử sửa</span>}
    {excelIssues.length>0&&<ul>{excelIssues.map((c,i)=><li key={i}>
      {String(c.code||'Excel verification').slice(0,55)}
      {c.cell?' · '+String(c.cell).slice(0,40):''}
      {c.detail?' · '+String(c.detail).slice(0,120):''}
    </li>)}</ul>}
   </div>}
  {lastUnrecovered&&<div className="chat-progress-recovery is-error">
   {lastUnrecovered.label}{lastUnrecovered.errorSummary?' — '+lastUnrecovered.errorSummary:''}
  </div>}
  {deliverables.length>0&&<div className="chat-progress-delivered">
   Đã nhận {deliverables.length} file kết quả
  </div>}
  {(rawTools.length>0||failures>0)&&<details className="chat-progress-expand">
   <summary>Chi tiết kỹ thuật · {rawTools.length} thao tác{failures?' · '+failures+' lỗi'+(recoveredCount?' ('+recoveredCount+' đã khắc phục)':''):''}</summary>
   {failures>0&&<div className="chat-trace-filters" role="group" aria-label="Lọc thao tác kỹ thuật">
    <button type="button" className={'chat-trace-filter'+(traceFilter==='all'?' is-active':'')}
     onClick={()=>setTraceFilter('all')}>Tất cả ({traceSlice.length})</button>
    <button type="button" className={'chat-trace-filter'+(traceFilter==='failed'?' is-active':'')}
     onClick={()=>setTraceFilter('failed')}>Thất bại ({unrecoveredCount+pendingErrorCount})</button>
    <button type="button" className={'chat-trace-filter'+(traceFilter==='recovered'?' is-active':'')}
     onClick={()=>setTraceFilter('recovered')}>Đã khắc phục ({recoveredCount})</button>
   </div>}
   <ol className="chat-progress-list">
    {visibleTrace.map(s=><li key={s.key} className={'chat-progress-step'
     +(s.phase==='failed'?(s.recoveryStatus==='recovered'?' is-recovered':' is-error'):s.phase==='running'?' is-running':'')}>
     <div className="chat-trace-row">
      <span className="chat-trace-label">{s.label}</span>
      {s.kind==='tool'&&<span className={'chat-trace-status is-'+(s.phase==='failed'?(s.recoveryStatus==='recovered'?'recovered':'error'):s.phase)}>
       {s.phase==='running'?'Đang chạy':s.phase==='done'?'Hoàn thành':s.recoveryStatus==='recovered'?'Đã khắc phục':'Thất bại'}
      </span>}
     </div>
     {s.kind==='tool'&&(s.tool||s.durationMs!=null||s.errorSummary||s.errorCode)&&<div className="chat-trace-meta">
      {s.tool&&<span className="chat-trace-tag">{s.runtime?s.runtime+' · '+s.tool:s.tool}</span>}
      {s.durationMs!=null&&<span className="chat-trace-duration">{formatActivityDuration(s.durationMs)}</span>}
      {(s.errorSummary||s.errorCode)&&<span className="chat-trace-error">
       {s.errorCode?'['+s.errorCode+'] ':''}{s.errorSummary||'Thao tác thất bại'}
      </span>}
     </div>}
    </li>)}
   </ol>
  </details>}
 </section>;
}
function JobArtifacts({artifacts,status}){
 if(!Array.isArray(artifacts)||!artifacts.length)return null;
 return <section className="job-artifacts" aria-label="File kết quả">
  {artifacts.map(file=><a key={file.id} className="job-artifact-card"
   href={'/api/ai/artifacts/'+encodeURIComponent(file.id)+'/download'} download={file.name}>
   <span className="job-artifact-icon"><SymbolIcon name="file"/></span>
   <span className="job-artifact-info"><strong title={file.name}>{file.name}</strong>
    <small>{Number(file.size)>1024*1024?(file.size/1024/1024).toFixed(1)+' MB':Math.max(1,Math.ceil(file.size/1024))+' KB'} · Lưu 3 ngày{status==='needs_review'?' · Chưa xác minh số liệu':''}</small></span>
   <span className="job-artifact-download" aria-label={'Tải '+file.name} aria-hidden="true">↓</span>
  </a>)}
 </section>;
}
function ChatMessages({m}){
 const turns=m.turns||[];
 return <>
  <div className="date-chip">{turns.length?'':'Bắt đầu trò chuyện với LinSuMi'}</div>
  {turns.flatMap((turn,i)=>{
   const currentJob=m.job?.conversationId===m.activeId&&m.job?.id===turn.job_id?m.job:null;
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
     <div className="message-bubble">{turn.prompt||''}</div>
     <span className="chat-timestamp">{timeLabel(turn.created_at)}</span>
    </div></div>,
    <div key={'assistant-'+i} className="chat-row assistant" data-job-id={jobId||undefined}>
     <span className="assistant-icon"><SymbolIcon name="sparkles"/></span>
     <div className="message-content">
      <div className="message-bubble">{response}
       <JobArtifacts artifacts={turn.artifacts} status={turn.status}/>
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
 <td className="log-status-cell">{({queued:'Đang chờ',claimed:'Đã nhận',running:'Đang chạy',verifying:'Đang kiểm tra',completed:'Hoàn thành',failed:'Lỗi',cancelled:'Đã hủy',needs_review:'Cần xem lại',waiting_approval:'Chờ quyền'})[r.status]||r.status||'—'}</td>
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
  <div className="log-detail-header"><div><small>LIN SUMI · LOG</small><h2>Chi tiết hội thoại</h2></div>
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
 return React.createElement(tag,props,...Array.from(el.childNodes,(child,i)=>renderStatic(child,i,m)));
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
   role="menu" aria-label="Điều hướng LinSumi" hidden={!open}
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
   <svg className="icon mobile-quick-launch" aria-hidden="true"><use href="#i-message-circle"/></svg>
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
function UpdateNotice({m}){
 const info=m.updateInfo;
 if(!m.logged||!info)return null;
 const phase=info.progress?.stage||'idle';
 const active=['approved','installing'].includes(info.manualStatus);
 const failed=info.manualStatus==='failed';
 const complete=info.manualStatus==='completed'&&!info.updateAvailable;
 if(!active&&!complete&&!failed&&!info.updateAvailable)return null;
 const noticeId=failed?(info.requestReleaseId||'none')+':'+(info.latestReleaseId||'none')
   :active?(info.requestReleaseId||'none'):(info.latestReleaseId||info.requestReleaseId||'none');
 if(!active&&m.updateDismissed===noticeId)return null;
 const blocked=active||m.updateBusy||!info.online||info.activeJobs>0||!info.updateAvailable;
 const label=active?'Đang cập nhật LinSuMi':failed?'Cập nhật thất bại':complete?'Cập nhật thành công':'Có bản cập nhật LinSuMi';
 const showAttempt=active||failed||complete;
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
