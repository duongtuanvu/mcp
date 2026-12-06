import {useEffect,useState,type ReactNode} from 'react';
import type {Profile,Question} from '../types';
import {loadBank,selectedTopics} from '../game/focus.mjs';
import {bankKey} from '../game/rules.mjs';
import {useProgressionStore} from '../progression/progressionStore';
import {Button,Card} from '../ui';
import './focus.css';
export function FocusModeGate({profile,enabled=true,onBack,children}:{profile:Profile;enabled?:boolean;onBack:()=>void;children:(pool:Question[])=>ReactNode}){
 const [topics]=useState(()=>enabled?selectedTopics(useProgressionStore.getState().data,profile.grade,0) as string[]:[]);
 const [pool,setPool]=useState<Question[]|null>(()=>topics.length?null:[]);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!topics.length)return;
  let alive=true;const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  loadBank(profile.grade,profile.difficulty,0,ctrl.signal).then((bank:Question[])=>{
   if(!alive)return;
   const focused=bank.filter(q=>q.topic&&topics.includes(q.topic)),recent=new Set(useProgressionStore.getState().data.recentIds[bankKey(profile.grade,profile.difficulty,0)]||[]);
   const fresh=focused.filter(q=>!recent.has(q.id as number));setPool(fresh.length>=5?fresh:focused);
  }).catch(e=>{if(alive)setError(ctrl.signal.aborted?'BANK_FOCUS_TIMEOUT: Không tải được bài đang học.':e instanceof Error?e.message:'BANK_FOCUS_LOAD_FAILED');}).finally(()=>clearTimeout(timer));
  return()=>{alive=false;clearTimeout(timer);ctrl.abort();};
 },[profile.grade,profile.difficulty,topics]);
 if(pool!==null)return <>{children(pool)}</>;
 return <Card className="focus-load-card"><h2>{error?'Chưa tải được bài đang học':'Đang chuẩn bị bài học…'}</h2>{error&&<><p role="alert">{error}</p><Button onClick={()=>setPool([])}>Chơi ôn tổng hợp</Button></>}<Button variant="secondary" onClick={onBack}>Về thành phố</Button></Card>;
}
