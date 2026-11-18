// User-facing milestones for all runtimes. Raw tool diagnostics stay in
// persisted events; retriable tool errors never become Chat progress entries.
import {correlateActivityEvents,redactUiText} from './activity-timeline.mjs';

const CODING=/(?:\bcode\b|\bscript\b|\bpython\b|\bjavascript\b|\btypescript\b|\brefactor\b|\bdebug\b|lập trình|mã nguồn|sửa code|viết code|chỉnh code|fix bug)/i;
const INTERNAL=/(?:^|[\\/])(?:SKILL\.md|AGENTS\.md|CLAUDE\.md|node_modules|\.agents|\.git|package-lock\.json)(?:$|[\\/])/i;
const USER_FILE=/\.(?:xlsx?|xlsm|csv|docx?|pdf|pptx?|txt|md|json|png|jpe?g|webp|jsx?|tsx?|mjs|cjs|py|ps1|html|css)$/i;
const fileType=name=>/\.(?:xlsx?|xlsm|csv)$/i.test(name)?'bảng tính':
  /\.(?:docx?|pdf|pptx?)$/i.test(name)?'tài liệu':
  /\.(?:png|jpe?g|webp)$/i.test(name)?'hình ảnh':'file';

function businessAction(tool,task){
  const meta=tool.activity;
  if(!meta)return null;
  const {category,action}=meta;
  const name=redactUiText(meta.target||'',75);
  if(name&&INTERNAL.test(name))return null;
  if(category==='technical')return null;
  if(category==='source'&&!CODING.test(task))return null;
  if(['source','file'].includes(category)&&(!name||!USER_FILE.test(name)))return null;
  // Only surface actions on user files; implementation scripts and skill reads
  // belong to the backend trace, not the Chat timeline.
  if(category==='file'&&action==='read'&&/\.(?:js|jsx|ts|tsx|mjs|cjs|py|ps1)$/i.test(name)&&!CODING.test(task))return null;
  const subject=name?' "'+name+'"':'';
  const sheet=meta.sheet?' (sheet '+redactUiText(meta.sheet,35)+')':'';
  let verb='',object='';
  if(category==='spreadsheet'){
    if(!name)return null;
    verb=action==='read'?'đọc':action==='create'?'tạo':action==='update'?'cập nhật':'xử lý';
    object='bảng tính'+subject+sheet;
  }else if(category==='file'||category==='source'){
    if(!['read','create','update','delete'].includes(action))return null;
    verb={read:'đọc',create:'tạo',update:'cập nhật',delete:'xóa'}[action];
    object=(category==='source'?'mã nguồn':fileType(name))+subject;
  }else if(category==='browser'){
    if(!name)return null;
    if(action==='open'){verb='mở';object='trang '+name;}
    else if(action==='submit'){verb='gửi';object='thông tin trên '+name;}
    else return null; // Do not show mouse clicks or keystrokes.
  }else if(category==='application'){
    if(action!=='open'||!name)return null;
    verb='mở';object='ứng dụng '+name;
  }else return null;
  return {key:[category,verb,name,meta.sheet||''].join('|'),
    pending:'Đang '+verb+' '+object,done:'Đã '+verb+' '+object};
}

// Explicit AI work events are authoritative for the *displayed step identity*.
// React always uses the same key (step id), updating "Đang..." to "Đã..."
// in place instead of rendering a second log line. Raw tool errors stay hidden.
export function buildStructuredProgress({events=[],cloudStatus='',artifacts=[]}={}){
  if(!Array.isArray(events))return null;
  const hasStructured=events.some(e=>e?.type==='work.plan'||e?.type==='work.step');
  if(!hasStructured)return null; // legacy jobs use the existing fallback.
  const raw=events.filter(e=>e&&['work.plan','work.step'].includes(e.type));
  const seen=new Set(),stream=[];
  const sourceSeqs=new Set(raw.filter(e=>e.sourceSeq!=null).map(e=>String(e.sourceSeq)));
  for(const event of raw){
    if(event.sourceSeq==null&&event.seq!=null&&sourceSeqs.has(String(event.seq)))continue;
    const key=event.sourceSeq!=null?'source:'+event.sourceSeq:
      event.seq!=null?'seq:'+event.seq:null;
    if(key){if(seen.has(key))continue;seen.add(key);}
    stream.push(event);
  }
  stream.sort((a,b)=>{
    const aTime=typeof a.at==='number'?a.at*1000:Date.parse(a.at)||0;
    const bTime=typeof b.at==='number'?b.at*1000:Date.parse(b.at)||0;
    return aTime-bTime||Number(a.sourceSeq??a.seq??0)-Number(b.sourceSeq??b.seq??0);
  });
  const steps=new Map();
  for(const event of stream){
    if(event.type==='work.plan'){
      for(const item of Array.isArray(event.payload?.steps)?event.payload.steps:[]){
        if(typeof item?.id!=='string'||typeof item?.title!=='string')continue;
        const title=redactUiText(item.title,110);
        if(!title)continue;
        if(!steps.has(item.id))steps.set(item.id,{id:item.id,title,status:'planned'});
        else steps.get(item.id).title=title;
      }
    }else{
      const id=event.payload?.id;
      if(typeof id!=='string'||!steps.has(id))continue;
      const step=steps.get(id);
      if(event.payload?.status==='started'&&step.status==='planned')step.status='started';
      if(event.payload?.status==='completed'&&step.status==='started')step.status='completed';
    }
  }
  // An empty/stripped live plan must not hide usable tool progress.
  if(!steps.size)return null;
  const terminal=['completed','failed','needs_review','cancelled'].includes(cloudStatus);
  const out=[...steps.values()].filter(s=>s.status==='completed'||(s.status==='started'&&!terminal))
    .map(s=>({key:'work:'+s.id,phase:s.status==='completed'?'done':'running',
      label:(s.status==='completed'?'Đã ':'Đang ')+s.title+(s.status==='started'?'…':'')}));
  // A planned step is evidence of intent only; do not claim it has started.
  if(!terminal&&!out.length){
    const next=[...steps.values()].find(s=>s.status==='planned');
    if(next)out.push({key:'work:'+next.id,phase:'planned',label:'Sắp '+next.title});
  }
  const delivered=Array.isArray(artifacts)?artifacts.filter(f=>typeof f?.name==='string'&&f.name):[];
  if(cloudStatus==='completed'&&delivered.length)out.push({
    key:'delivery',phase:'done',label:delivered.length===1
      ?'Đã bàn giao file "'+redactUiText(delivered[0].name,90)+'"'
      :'Đã bàn giao '+delivered.length+' file kết quả',
  });
  if(cloudStatus==='failed')out.push({key:'terminal',phase:'failed',label:'Yêu cầu chưa hoàn thành'});
  else if(cloudStatus==='needs_review')out.push({key:'terminal',phase:'review',label:'Kết quả cần kiểm tra lại'});
  else if(cloudStatus==='cancelled')out.push({key:'terminal',phase:'cancelled',label:'Đã dừng xử lý'});
  return out.slice(-12);
}

export function buildUserProgress({events=[],active=false,cloudStatus='',artifacts=[],task=''}={}){
  const structured=buildStructuredProgress({events,cloudStatus,artifacts});
  if(structured!==null)return structured;
  const {rawTools}=correlateActivityEvents({events,active,cloudStatus,artifacts,task});
  const items=new Map();
  for(const tool of rawTools){
    const b=businessAction(tool,task);
    if(!b)continue;
    if(!items.has(b.key))items.set(b.key,{...b,succeeded:false});
    // tool.failed does not alter the displayed status; a subsequent retry
    // must actually succeed to switch "Đang..." to "Đã...".
    if(tool.phase==='done')items.get(b.key).succeeded=true;
  }
  const terminal=['completed','failed','cancelled','needs_review'].includes(cloudStatus);
  const steps=[...items.values()].filter(s=>s.succeeded||!terminal).map(s=>({
    key:s.key,phase:s.succeeded?'done':'running',label:s.succeeded?s.done:s.pending,
  }));
  if(!steps.length&&!terminal&&active&&events.some(e=>e?.type==='thread.started'||e?.type==='job.started'))
    steps.push({key:'agent-started',phase:'running',label:'AI đã bắt đầu thực hiện yêu cầu…'});
  const delivered=Array.isArray(artifacts)?artifacts.filter(x=>typeof x?.name==='string'&&x.name):[];
  if(cloudStatus==='completed'&&delivered.length){
    steps.push({key:'delivery',phase:'done',label:delivered.length===1
      ?'Đã bàn giao file "'+redactUiText(delivered[0].name,90)+'"'
      :'Đã bàn giao '+delivered.length+' file kết quả'});
  }
  // A terminal failure must never look successful. Retry failures remain hidden.
  if(cloudStatus==='failed')steps.push({key:'terminal',phase:'failed',label:'Yêu cầu chưa hoàn thành'});
  else if(cloudStatus==='needs_review')steps.push({key:'terminal',phase:'review',label:'Kết quả cần kiểm tra lại'});
  else if(cloudStatus==='cancelled')steps.push({key:'terminal',phase:'cancelled',label:'Đã dừng xử lý'});
  return steps.slice(-12);
}
