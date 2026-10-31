import {useEffect} from 'react';

/**
 * React-owned mobile keyboard/visualViewport handling.
 * Ported from V4 mobile-input.js without changing any request/submit behavior.
 */
export function useMobileViewport() {
 useEffect(() => {
  const mobile=window.matchMedia('(max-width: 559px)');
  const visual=window.visualViewport;
  const root=document.documentElement;
  const editable='input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),textarea,select';
  let frame=0;
  const sync=()=>{
   frame=0;
   const focused=document.activeElement;
   const editing=focused instanceof HTMLElement && focused.matches(editable);
   const viewHeight=visual?.height||window.innerHeight;
   const layoutHeight=Math.max(window.innerHeight,root.clientHeight);
   const shrank=!!visual && visual.scale<=1.05 && layoutHeight-viewHeight>110;
   const constrain=mobile.matches && shrank && (editing||root.classList.contains('linsumi-keyboard-visible'));
   if(!constrain){
    root.classList.remove('linsumi-keyboard-visible');
    root.style.removeProperty('--linsumi-view-height');
    root.style.removeProperty('--linsumi-view-top');
    return;
   }
   root.style.setProperty('--linsumi-view-height',Math.round(viewHeight)+'px');
   root.style.setProperty('--linsumi-view-top',Math.round(visual.offsetTop)+'px');
   root.classList.add('linsumi-keyboard-visible');
  };
  const schedule=()=>{
   if(frame)cancelAnimationFrame(frame);
   frame=requestAnimationFrame(sync);
  };
  const onSubmit=(event:Event)=>{
   if(!mobile.matches||(event.target as HTMLElement)?.id==='composer')return;
   const focused=document.activeElement;
   if(focused instanceof HTMLElement&&focused.matches(editable) &&
    (event.target as HTMLElement)?.contains(focused))focused.blur();
  };
  document.addEventListener('focusin',schedule,true);
  document.addEventListener('focusout',schedule,true);
  visual?.addEventListener('resize',schedule);
  visual?.addEventListener('scroll',schedule);
  window.addEventListener('resize',schedule);
  mobile.addEventListener?.('change',schedule);
  document.addEventListener('submit',onSubmit,true);
  schedule();
  return ()=>{
   if(frame)cancelAnimationFrame(frame);
   document.removeEventListener('focusin',schedule,true);
   document.removeEventListener('focusout',schedule,true);
   visual?.removeEventListener('resize',schedule);
   visual?.removeEventListener('scroll',schedule);
   window.removeEventListener('resize',schedule);
   mobile.removeEventListener?.('change',schedule);
   document.removeEventListener('submit',onSubmit,true);
   root.classList.remove('linsumi-keyboard-visible');
   root.style.removeProperty('--linsumi-view-height');
   root.style.removeProperty('--linsumi-view-top');
  };
 },[]);
}
