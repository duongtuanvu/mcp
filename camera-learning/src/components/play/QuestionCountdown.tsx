import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {usePlayPause,useProximity,isPlayPaused,isTooClose} from '../../settings/playPause';
import {MOVEMENT_QUESTION_SECONDS,stepMovementClock} from '../../game/movementMath.mjs';
export function QuestionCountdown({paused,onTimeout}:{paused:boolean;onTimeout:()=>void}){
 const guard=usePlayPause(s=>s.paused),tooClose=useProximity(s=>s.tooClose),remaining=useRef(MOVEMENT_QUESTION_SECONDS*1000),fired=useRef(false),callback=useRef(onTimeout);
 const [seconds,setSeconds]=useState(MOVEMENT_QUESTION_SECONDS);
 useLayoutEffect(()=>{callback.current=onTimeout;},[onTimeout]);
 useEffect(()=>{if(paused||guard||tooClose||fired.current)return;let last=performance.now();
 const tick=()=>{const now=performance.now(),elapsed=now-last;last=now;if(document.hidden||isPlayPaused()||isTooClose()||fired.current)return;remaining.current=stepMovementClock(remaining.current,elapsed);setSeconds(Math.ceil(remaining.current/1000));if(remaining.current===0){fired.current=true;callback.current();}};
 const visibility=()=>{last=performance.now();};document.addEventListener('visibilitychange',visibility);const id=window.setInterval(tick,100);return()=>{window.clearInterval(id);document.removeEventListener('visibilitychange',visibility);};},[paused,guard,tooClose]);
 return <div className={'movement-countdown'+(seconds<=3?' movement-countdown-urgent':'')} role="timer" aria-label={'Còn '+seconds+' giây'}><span className="movement-countdown-track" aria-hidden="true"><span style={{width:(seconds/MOVEMENT_QUESTION_SECONDS*100)+'%'}}/></span><strong>{seconds}s</strong></div>;
}
