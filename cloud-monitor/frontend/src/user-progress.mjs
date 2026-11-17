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

export function buildUserProgress({events=[],active=false,cloudStatus='',artifacts=[],task=''}={}){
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
