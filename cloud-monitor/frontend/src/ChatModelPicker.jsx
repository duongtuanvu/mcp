import React from 'react';
import './chat-model-picker.css';
import {selectableChatModels} from './chat-model-options.mjs';
const Icon=({name})=><svg className="icon" aria-hidden="true"><use href={'#i-'+name}/></svg>;
const keepFocus=e=>{if(document.activeElement?.id==='chat-text')e.preventDefault()};

export default function ChatModelPicker({m}){
 const [open,setOpen]=React.useState(false);
 const [catalog,setCatalog]=React.useState(null),[loading,setLoading]=React.useState(false);
 const [saving,setSaving]=React.useState(false),[error,setError]=React.useState(''),[retry,setRetry]=React.useState(0);
 const wrap=React.useRef(null);
 React.useEffect(()=>{setOpen(false)},[m.activeId,m.page,m.logged]);
 React.useEffect(()=>{
  if(!open||!m.logged)return;
  const controller=new AbortController();
  setCatalog(null);setLoading(true);setError('');
  fetch('/api/ai/models',{credentials:'same-origin',cache:'no-store',signal:controller.signal})
   .then(async response=>{
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Không tải được model');
    return data;
   }).then(data=>{if(!controller.signal.aborted)setCatalog(data)})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message)})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[open,retry,m.logged]);
 React.useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!wrap.current?.contains(e.target))setOpen(false)};
  const escape=e=>{if(e.key==='Escape')setOpen(false)};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[open]);
 const choose=async item=>{
  if(saving)return;
  setSaving(true);setError('');
  try{
   const response=await fetch('/api/ai/models/selection',{
    method:'PUT',credentials:'same-origin',cache:'no-store',
    headers:{'content-type':'application/json'},body:JSON.stringify({provider:item.provider,model:item.model})
   });
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Không lưu được model');
   setCatalog(data);setOpen(false);
   window.dispatchEvent(new Event('linsumi-model-changed'));
   m.setToast?.('Đã chọn model '+item.model);
  }catch(e){setError(e.message)}
  finally{setSaving(false)}
 };
 const models=selectableChatModels(catalog);
 const chosen=catalog?.effective||catalog?.selection||catalog?.defaultModel;
 return <div className="chat-model-control" ref={wrap}>
  <button type="button" id="chat-model-toggle" className={'chat-model-icon'+(catalog?.selection?' is-selected':'')}
   title={'Model AI'+(chosen?.model?': '+chosen.model:'')}
   aria-label={'Chọn model AI'+(chosen?.model?' · '+chosen.model:'')}
   aria-haspopup="menu" aria-expanded={open} aria-controls="chat-model-popover"
   onPointerDown={keepFocus} onClick={()=>setOpen(v=>!v)}><Icon name="cpu"/></button>
  {open&&<div id="chat-model-popover" className="chat-model-popover" role="menu"
   aria-label="Danh sách model AI">
   <div className="chat-model-heading"><strong>Chọn Model AI</strong></div>
   {loading&&<div role="status" className="chat-model-hint">Đang tải model…</div>}
   {error&&<div role="alert" className="chat-model-error">{error}</div>}
   {!loading&&!catalog&&<button type="button" className="chat-model-retry" onPointerDown={keepFocus}
    onClick={()=>setRetry(n=>n+1)}>Thử lại</button>}
   {!loading&&catalog&&(models.length
    ?models.map(item=>{
      const selected=chosen?.provider===item.provider&&chosen?.model===item.model;
      return <button type="button" role="menuitemradio" aria-checked={selected} disabled={saving}
       className={'chat-model-option'+(selected?' is-active':'')} key={item.provider+':'+item.model}
       onPointerDown={keepFocus} onClick={()=>choose(item)}>
       <span className="chat-model-label">{item.display_name||item.model}
        {item.display_name&&item.display_name!==item.model&&<small>{item.model}</small>}
        <small className="chat-model-provider">{item.providerLabel}</small>
       </span>
       {selected&&<Icon name="check"/>}
      </button>;
     })
    :<div className="chat-model-hint">Chưa có model khả dụng. Kiểm tra model được bật trong Admin{catalog?.piEnabled===false?' hoặc bật Pi Runtime để dùng Gemini':''}.</div>)}
  </div>}
 </div>;
}
