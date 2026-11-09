import React from 'react';
import './workflows.css';
export default function WorkflowMention({logged}){
 const [items,setItems]=React.useState([]),[query,setQuery]=React.useState(null),[index,setIndex]=React.useState(0);
 const load=React.useCallback(()=>{
  if(!logged)return;
  fetch('/api/ai/workflows',{credentials:'same-origin',cache:'no-store'})
   .then(r=>r.ok?r.json():null).then(v=>{if(v)setItems((v.workflows||[]).filter(x=>x.enabled))}).catch(()=>{});
 },[logged]);
 React.useEffect(()=>{
  if(!logged){setItems([]);setQuery(null);return}
  load();window.addEventListener('linsumi-workflows-changed',load);
  return()=>window.removeEventListener('linsumi-workflows-changed',load);
 },[logged,load]);
 const matches=query===null?[]:items.filter(x=>('@'+x.slug).startsWith(query.toLowerCase())
  || x.name.toLowerCase().includes(query.slice(1).toLowerCase())).slice(0,7);
 const selected=React.useRef(null);
 selected.current={matches,index};
 React.useEffect(()=>{
  if(!logged)return;
  const input=document.getElementById('chat-text');
  if(!input)return;
  const changed=()=>{
   const match=/^@[a-z0-9-]{0,40}$/i.exec(input.value.trim());
   setQuery(match?input.value.trim():null);
   setIndex(0);
  };
  const keydown=e=>{
   const state=selected.current;
   if(!state?.matches.length||!/^[\s\S]*$/.test(input.value))return;
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();e.stopImmediatePropagation();
    setIndex(i=>(i+(e.key==='ArrowDown'?1:-1)+state.matches.length)%state.matches.length);
   }
   if(e.key==='Enter'&&!e.shiftKey){
    e.preventDefault();e.stopImmediatePropagation();
    choose(state.matches[Math.min(state.index,state.matches.length-1)]);
   }
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();setQuery(null)}
  };
  function choose(item){
   input.value='@'+item.slug+' ';
   input.dispatchEvent(new Event('input',{bubbles:true}));
   setQuery(null);
   input.focus();
  }
  input.addEventListener('input',changed);
  input.addEventListener('keydown',keydown,true);
  return()=>{input.removeEventListener('input',changed);input.removeEventListener('keydown',keydown,true)};
 },[logged]);
 const choose=item=>{
  const input=document.getElementById('chat-text');if(!input)return;
  input.value='@'+item.slug+' ';
  input.dispatchEvent(new Event('input',{bubbles:true}));
  setQuery(null);input.focus();
 };
 return matches.length>0?<div id="workflow-mention-popup" className="workflow-mention-popup"
  role="listbox" aria-label="Chọn Workflow">
  {matches.map((w,i)=><button type="button" role="option" aria-selected={i===index}
   className={i===index?'is-selected':''} key={w.id}
   onPointerDown={e=>e.preventDefault()} onClick={()=>choose(w)}>
   <span><strong>@{w.slug}</strong><small>{w.name}</small></span>
  </button>)}
 </div>:null;
}
