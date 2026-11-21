import {useCallback,useEffect,useRef,useState} from 'react';
import type {Profile,Question,QuestionBank} from '../types';
import {dispatchGameCommand,mountGame} from '../game/MonsterScene';
import {chooseQuestions,validateBank,calculateRewards,SUBJECTS,LEVELS} from '../game/rules.mjs';
import {useCameraGestures,type GestureType} from '../vision/useCameraGestures';
type Phase='loading'|'question'|'attack'|'animating'|'reward'|'opening'|'complete';
interface GameState {phase:Phase;index:number;questions:Question[];firstTryCorrect:number;misses:number;missedCurrent:boolean;coins:number;feedback:string;selected:number|null}
export interface SessionResult {playId:string;correct:number;asked:number;mistakes:number;coins:number;durationMs:number;stars:number}
const initial:GameState={phase:'loading',index:0,questions:[],firstTryCorrect:0,misses:0,missedCurrent:false,coins:0,feedback:'',selected:null};
const GESTURE_TO_OPTION:Record<string,number>={ANSWER_A:0,ANSWER_B:1,ANSWER_C:2,ANSWER_D:3};
export function GameScreen({profile,onExit,onDone}:{profile:Profile;onExit:()=>void;onDone:(result:SessionResult)=>void}){
 const [state,setState]=useState<GameState>(initial);
 const [tvMode,setTvMode]=useState(false);
 const [loadError,setLoadError]=useState('');
 const stageRef=useRef<HTMLDivElement>(null);
 const viewportRef=useRef<HTMLElement>(null);
 const mountedRef=useRef(false);
 const stateRef=useRef(state);stateRef.current=state;
 const timersRef=useRef<ReturnType<typeof setTimeout>[]>([]);
 const startAt=useRef(Date.now());
 const playId=useRef(crypto.randomUUID());
 const handled=useRef(false);
 const timer=(fn:()=>void,delay:number)=>{timersRef.current.push(setTimeout(fn,delay))};
 useEffect(()=>{
  if(!stageRef.current)return;
  const destroy=mountGame(stageRef.current);
  mountedRef.current=true;
  return ()=>{mountedRef.current=false;destroy()};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();
  const run=async()=>{
   try{
    const path='/banks/grade-'+profile.grade+'-'+profile.difficulty+'-subject-'+profile.subject+'.json';
    const response=await fetch(path,{signal:controller.signal,cache:'force-cache'});
    if(!response.ok)throw Error('Không tải được câu hỏi. Hãy thử lại khi có mạng.');
    const bank=await response.json() as QuestionBank;
    const questions=chooseQuestions(validateBank(bank,profile.grade,profile.difficulty,profile.subject),5);
    if(!controller.signal.aborted){setState({...initial,questions,phase:'question'});dispatchGameCommand('READY')}
   }catch(error){if(!controller.signal.aborted)setLoadError(error instanceof Error?error.message:'Không tải được câu hỏi')}
  };
  void run();
  return ()=>controller.abort();
 },[profile.grade,profile.difficulty,profile.subject]);
 useEffect(()=>()=>{timersRef.current.forEach(clearTimeout)},[]);
 const answer=useCallback((choice:number)=>{
  const s=stateRef.current;
  if(s.phase!=='question'||!s.questions[s.index])return;
  const question=s.questions[s.index];
  if(choice!==question.correct){
    dispatchGameCommand('WRONG');
    setState(prev=>prev.phase==='question'?{...prev,misses:prev.misses+1,missedCurrent:true,selected:choice,feedback:'Chưa đúng! '+question.explanation+' Hãy thử lại nhé.'}:prev);
    return;
  }
  dispatchGameCommand('CORRECT');
  setState(prev=>prev.phase==='question'?{...prev,phase:'attack',selected:choice,firstTryCorrect:prev.firstTryCorrect+(prev.missedCurrent?0:1),coins:prev.coins+(prev.missedCurrent?10:20),feedback:'Chính xác! '+question.explanation+' Bây giờ tung đòn!'}:prev);
 },[]);
 const attack=useCallback(()=>{
  const s=stateRef.current;if(s.phase!=='attack')return;
  dispatchGameCommand('ATTACK');
  setState(prev=>prev.phase==='attack'?{...prev,phase:'animating',feedback:'Tuyệt vời! Đòn đánh trúng quái vật!'}:prev);
  timer(()=>{
   setState(prev=>{
     if(prev.phase!=='animating')return prev;
     if(prev.index===prev.questions.length-1)return {...prev,phase:'reward',feedback:'Quái vật đã bị đánh bại! Giơ cả hai tay để mở rương!'};
     return {...prev,phase:'question',index:prev.index+1,missedCurrent:false,selected:null,feedback:''};
   })
  },1150);
 },[]);
 const openChest=useCallback(()=>{
  const s=stateRef.current;if(s.phase!=='reward')return;
  dispatchGameCommand('CHEST');
  setState(prev=>prev.phase==='reward'?{...prev,phase:'opening',feedback:'Rương kho báu đang mở…'}:prev);
  timer(()=>{
   if(handled.current)return;
   handled.current=true;
   const current=stateRef.current;const rewards=calculateRewards(current.firstTryCorrect,current.questions.length,current.misses);
   setState(prev=>({...prev,phase:'complete'}));
   onDone({playId:playId.current,correct:current.firstTryCorrect,asked:current.questions.length,mistakes:current.misses,coins:rewards.coins,durationMs:Date.now()-startAt.current,stars:rewards.stars});
  },1550);
 },[onDone]);
 const handleGesture=useCallback((type:GestureType)=>{
  if(type in GESTURE_TO_OPTION)answer(GESTURE_TO_OPTION[type]);
  else if(type==='PUNCH')attack();
  else if(type==='OPEN_CHEST')openChest();
 },[answer,attack,openChest]);
 const camera=useCameraGestures(handleGesture,state.phase);
 const q=state.questions[state.index];
 const subject=SUBJECTS.find((s:{id:number})=>s.id===profile.subject);
 const difficulty=LEVELS.find((l:{id:string})=>l.id===profile.difficulty);
 const progress=state.questions.length?(state.index/state.questions.length)*100:0;
 const toggleTvMode=async()=>{
   if(tvMode){
     if(document.fullscreenElement){
       try{await document.exitFullscreen()}catch{ /* fallback to CSS */ }
     }
     setTvMode(false);
     return;
   }
   setTvMode(true);
   // A normal fullscreen request works on supported browsers. iPhone Safari
   // currently restricts fullscreen of arbitrary game / HTML containers.
   // On iPhone, the CSS game-only layout is used instead.
   if(document.fullscreenEnabled && viewportRef.current?.requestFullscreen){
     try{await viewportRef.current.requestFullscreen()}catch{ /* CSS fallback */ }
   }
 };
 useEffect(()=>{
   const onFullscreenChange=()=>{
     // Exiting native fullscreen with Escape / swipe must restore controls.
     if(!document.fullscreenElement)setTvMode(false);
   };
   document.addEventListener('fullscreenchange',onFullscreenChange);
   return ()=>document.removeEventListener('fullscreenchange',onFullscreenChange);
 },[]);
 useEffect(()=>{
   document.body.classList.toggle('monster-tv-active',tvMode);
   return ()=>document.body.classList.remove('monster-tv-active');
 },[tvMode]);
 return <main className={'game-page'+(tvMode?' tv-mode':'')}>
  <div className="game-toolbar">
    <div className="game-brand"><button className="btn-plain" onClick={onExit} aria-label="Thoát trận đấu">←</button><span className="mark">M</span><strong>MONSTER MATH</strong><span className="muted mobile-hide">/ {profile.name}</span></div>
    <div className="toolbar-right">
      <span className="camera-pill" role="status"><span className={'signal '+(camera.cameraActive?'online':'')}/> {camera.status==='ready'?'AI sẵn sàng · '+camera.fps+' FPS':camera.cameraActive?'Camera đã bật · AI đang tải':camera.status==='requesting'?'Đang xin quyền camera':camera.status==='error'?'Lỗi nhận diện':'Camera chưa bật'}</span>
    </div>
  </div>
  <section ref={viewportRef} className="game-viewport" aria-label="Màn hình trò chơi">
   <button type="button" className="game-fullscreen-button" onClick={()=>void toggleTvMode()}
     aria-label={tvMode?'Thoát toàn màn hình':'Toàn màn hình game và câu hỏi'}
     title={tvMode?'Thu nhỏ':'Toàn màn hình'}>{tvMode?'⤢':'⛶'}</button>
   <div className="phaser-stage" ref={stageRef}/>
   <div className="game-hud">
     <span className="hud-chip">✦ {subject?.name} · Lớp {profile.grade}</span>
     <span className="hud-chip gold">◈ {state.coins} xu</span>
     <span className="hud-chip">Ải {Math.min(state.index+1,5)}/5</span>
   </div>
   <div className="game-progress"><div style={{width:progress+'%'}}/></div>
   {q&&state.phase!=='loading'&&state.phase!=='complete'&&<div className="question-card">
     <div className="question-top"><span>{difficulty?.icon} {difficulty?.name}</span><span>{state.phase==='question'?'CHỌN ĐÁP ÁN':state.phase==='attack'?'TỚI LƯỢT TẤN CÔNG':state.phase==='reward'?'NHẬN PHẦN THƯỞNG':'ĐANG XỬ LÝ'}</span></div>
     {state.phase==='question'?<><h2>{q.text}</h2><div className="answer-grid">
       {q.options.map((option,index)=><button key={index} className={'answer '+(state.selected===index?'answer-wrong':'')} onClick={()=>answer(index)}><span className="answer-letter">{'ABCD'[index]}</span><span className="answer-text">{option}</span></button>)}
     </div></>:<div className="action-prompt">
       <div className="action-emoji">{state.phase==='attack'?'🥊':state.phase==='reward'?'🎁':state.phase==='opening'?'✨':'⚡'}</div>
       <h2>{state.phase==='attack'?'Đấm nhẹ ra phía trước để tấn công!':state.phase==='reward'?'Giơ hai tay để mở rương!':state.feedback}</h2>
       {state.phase==='attack'&&<button className="btn btn-gold" onClick={attack}>⚡ TUNG CHƯỞNG (chạm)</button>}
       {state.phase==='reward'&&<button className="btn btn-gold" onClick={openChest}>🎁 MỞ RƯƠNG (chạm)</button>}
     </div>}
     {state.feedback&&state.phase==='question'&&<div className="question-hint" role="status">💡 {state.feedback}</div>}
   </div>}
   {state.phase==='loading'&&<div className="game-loading"><div className="loader"/>Đang chuẩn bị phiêu lưu…</div>}
   {loadError&&<div className="game-loading"><h2>Không tải được câu hỏi</h2><p>{loadError}</p><button className="btn" onClick={onExit}>Quay lại</button></div>}
  </section>
  <div className="tv-rotate-guide" role="status">
    <span className="tv-rotate-emoji" aria-hidden="true">📱</span>
    <h2>Xoay ngang iPhone để chiếu TV</h2>
    <p>Hãy tắt Khóa hướng dọc trong Trung tâm điều khiển, sau đó xoay ngang iPhone. Camera vẫn hoạt động.</p>
    <button type="button" className="btn btn-soft" onClick={()=>void toggleTvMode()}>← Quay lại điều khiển</button>
  </div>
  <div className="game-controls camera-console">
    <div className="camera-monitor" aria-label="Camera xem trước để kiểm tra cử chỉ">
      <video ref={camera.videoRef} className={'camera-preview-video'+(camera.facingMode==='user'?' mirrored':'')} autoPlay muted playsInline aria-label={'Hình ảnh '+(camera.facingMode==='user'?'camera trước':'camera sau')}/>
      {!camera.cameraActive&&<span className="camera-preview-placeholder">📷<small>Camera</small></span>}
      {camera.cameraActive&&<span className="camera-preview-live">● LIVE</span>}
    </div>
    <div className="control-copy">
      <strong>📸 {camera.facingMode==='user'?'Camera trước':'Camera sau'}: {camera.cameraActive?'ĐÃ BẬT':camera.status==='requesting'?'ĐANG CHUYỂN / XIN QUYỀN':'ĐANG TẮT'}</strong>
      <span aria-live="polite">{camera.status==='ready'&&state.phase==='question'
        ?camera.tracking
          ?camera.handCount===null?'Đã thấy tay · Giơ 1–4 ngón để chọn đáp án.'
          :camera.handCount===0?'Đã thấy tay · Hãy duỗi 1–4 ngón.'
          :'Đã thấy '+camera.handCount+' ngón → đáp án '+('ABCD'[camera.handCount-1]||'?')+' (giữ 0,6 giây)'
          :'Đưa một bàn tay rõ nét vào khung camera, các ngón hướng lên.'
        :camera.status==='ready'&&state.phase==='attack'?'Giơ cánh tay rồi đấm nhẹ để tấn công.'
        :camera.status==='ready'&&state.phase==='reward'?'Giơ cả hai cánh tay để mở rương.'
        :camera.message}</span>
      {camera.lastGesture&&<span className="gesture-last">Nhận gần nhất: {camera.lastGesture.replace('ANSWER_','Đáp án ')}</span>}
    </div>
    <div className="control-actions">
      <button type="button" className="btn btn-tv-enter" onClick={()=>void toggleTvMode()} aria-label="Chiếu game và câu hỏi toàn màn hình lên TV">📺 Chế độ TV</button>
      <button type="button" role="switch" aria-checked={camera.facingMode==='environment'} aria-label="Chuyển camera trước hoặc sau" className="camera-facing-toggle" onClick={camera.switchCamera}>
        <span className={camera.facingMode==='user'?'active':''}>Trước</span>
        <span className="camera-toggle-icon" aria-hidden="true">⇄</span>
        <span className={camera.facingMode==='environment'?'active':''}>Sau</span>
      </button>
      {camera.status==='off'||camera.status==='error'
        ?<button className="btn btn-primary" onClick={camera.start}>{camera.status==='error'?'↻ Thử lại camera':'● Bật camera'}</button>
        :<button className="btn btn-soft" onClick={camera.stop}>■ Tắt camera</button>}
      <button className="btn btn-soft" onClick={()=>{if(window.confirm('Thoát trận đấu? Tiến độ trận này chưa được lưu.'))onExit()}}>Kết thúc</button>
    </div>
  </div>
  <p className="game-note">1 ngón = A · 2 ngón = B · 3 ngón = C · 4 ngón = D. Bật camera, chọn Chế độ TV và xoay ngang iPhone khi Screen Mirroring.</p>
 </main>;
}
