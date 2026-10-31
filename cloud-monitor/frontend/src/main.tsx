import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import shell from '../shell.html?raw';

// React view adapter: render the original static V4 markup as React elements.
// Runtime business logic is migrated in stages, never rewritten in one unsafe pass.
function fromDom(node: Node, key: number): React.ReactNode {
 if(node.nodeType===Node.TEXT_NODE)return node.textContent;
 if(node.nodeType!==Node.ELEMENT_NODE)return null;
 const el=node as Element, tag=el.tagName.toLowerCase(),props:Record<string,unknown>={key};
 const names:Record<string,string>={class:'className',for:'htmlFor',autocomplete:'autoComplete',
  maxlength:'maxLength',minlength:'minLength',tabindex:'tabIndex',inputmode:'inputMode',
  readonly:'readOnly',colspan:'colSpan',rowspan:'rowSpan','stroke-width':'strokeWidth',
  'stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin'};
 const boolean=new Set(['hidden','disabled','required','multiple','open','readOnly','autoFocus']);
 for(const a of Array.from(el.attributes)){
  if(a.name.startsWith('on'))continue;
  const name=names[a.name]||a.name;
  if(name==='value')props.defaultValue=a.value;
  else if(name==='checked')props.defaultChecked=true;
  else if(name==='style'){
   const pairs=a.value.split(';').map(p=>p.trim()).filter(Boolean).map(p=>{const at=p.indexOf(':');return at<0?[]:[p.slice(0,at).trim().replace(/-([a-z])/g,(_m,c:string)=>c.toUpperCase()),p.slice(at+1).trim()]}).filter(p=>p.length===2);
   props.style=Object.fromEntries(pairs);
  }else props[name]=boolean.has(name)?true:a.value;
 }
 const empty=new Set(['input','img','br','hr','meta','link','source']);
 const children=empty.has(tag)?[]:Array.from(el.childNodes,(child,i)=>fromDom(child,i));
 return React.createElement(tag,props,...children);
}
const parsed=new DOMParser().parseFromString('<body>'+shell+'</body>','text/html');
function LegacyView(){
 const content=useMemo(()=>Array.from(parsed.body.childNodes,(child,i)=>fromDom(child,i)),[]);
 return <>{content}</>;
}
type Tab='desktop'|'chat'|'logs'|'settings';
const tabs:Array<{id:Tab;label:string;icon:string;disabled?:boolean}>=[
 {id:'desktop',label:'Live Desktop',icon:'monitor',disabled:true},
 {id:'chat',label:'Chat',icon:'message-circle'},
 {id:'logs',label:'Log',icon:'file'},
 {id:'settings',label:'Settings',icon:'settings'}
];
function Icon({name,extra=''}:{name:string;extra?:string}){
 return <svg className={'icon '+extra} aria-hidden="true"><use href={'#i-'+name}/></svg>;
}
// Stateful React replacement for V4's vanilla mobile-bubble navigation.
function MobileMenu(){
 const [host,setHost]=useState<HTMLElement|null>(null),[open,setOpen]=useState(false);
 const [typing,setTyping]=useState(false),[active,setActive]=useState<Tab>('chat');
 useEffect(()=>{
  const app=document.getElementById('linsumi-app'),input=document.getElementById('chat-text');
  setHost(app);
  const bottom=app?.querySelector('.bottom-bar');
  const sync=()=>{const value=bottom?.querySelector<HTMLButtonElement>('.bottom-tab.active')?.dataset.tab;
   if(tabs.some(tab=>tab.id===value))setActive(value as Tab)};
  const observer=new MutationObserver(sync);
  bottom?.querySelectorAll('.bottom-tab').forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['class']}));
  sync();
  const focus=()=>{setOpen(false);setTyping(true)},blur=()=>setTyping(false);
  const resize=()=>{if(innerWidth>=560)setOpen(false)};
  input?.addEventListener('focus',focus);input?.addEventListener('blur',blur);window.addEventListener('resize',resize);
  return ()=>{observer.disconnect();input?.removeEventListener('focus',focus);
   input?.removeEventListener('blur',blur);window.removeEventListener('resize',resize)};
 },[]);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!(e.target as Element|null)?.closest?.('#mobile-quick-nav'))setOpen(false)};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[open]);
 if(!host)return null;
 return createPortal(<div className={'mobile-quick-nav'+(open?' is-open':'')+(typing?' is-typing':'')} id="mobile-quick-nav">
  <div className="mobile-quick-panel" id="mobile-quick-panel" role="menu" aria-label="Điều hướng LinSumi" hidden={!open}>
   {tabs.map(item=><button key={item.id} type="button" role="menuitem" data-mobile-target={item.id}
    className={'mobile-quick-item'+(active===item.id?' is-selected':'')} disabled={item.disabled}
    aria-disabled={item.disabled||undefined} aria-current={active===item.id?'page':undefined}
    aria-label={item.disabled?'Live Desktop tạm ẩn':undefined}
    onClick={()=>{if(item.disabled)return;setOpen(false);
     host.querySelector<HTMLButtonElement>('.bottom-tab[data-tab="'+item.id+'"]')?.click()}}>
    <Icon name={item.icon}/><span>{item.label}{item.disabled&&<small>Tạm ẩn trong V4</small>}</span>
   </button>)}
  </div>
  <button id="mobile-quick-toggle" className="mobile-quick-toggle" type="button"
   aria-label={open?'Đóng menu':'Mở menu'} aria-haspopup="menu" aria-controls="mobile-quick-panel" aria-expanded={open}
   onClick={()=>setOpen(x=>!x)}>
    <Icon name="message-circle" extra="mobile-quick-launch"/><Icon name="x" extra="mobile-quick-close"/>
  </button>
 </div>,host);
}
function App(){
 useEffect(()=>{
  // Must attach controller only after React has committed the matching DOM.
  const controller='/ui-v4-live.mjs';
  void import(/* @vite-ignore */controller).catch(e=>console.error('LinSuMi V4 controller failed',e));
  const keyboard=document.createElement('script');keyboard.src='/ui-v4-mobile-input.js';
  keyboard.defer=true;document.head.appendChild(keyboard);
  return ()=>keyboard.remove();
 },[]);
 return <><LegacyView/><MobileMenu/></>;
}
try{
 const theme=localStorage.getItem('linsumi-ui-theme');
 if(theme==='light'||theme==='dark'||theme==='neon'){
  document.body.dataset.theme=theme;
  document.documentElement.style.colorScheme=theme==='light'?'light':'dark';
 }
}catch{}
const root=document.getElementById('root');
if(!root)throw Error('React mount missing');
createRoot(root).render(<App/>);
