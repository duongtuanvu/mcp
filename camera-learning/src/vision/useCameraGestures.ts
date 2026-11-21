import {useCallback,useEffect,useRef,useState} from 'react';
import {FilesetResolver,PoseLandmarker,HandLandmarker} from '@mediapipe/tasks-vision';
import {createGestureEngine} from './gesture-engine.mjs';
import {createHandGestureEngine} from './hand-gesture.mjs';
import {cameraRequest,flipCamera} from './camera-facing.mjs';

export type GestureType='ANSWER_A'|'ANSWER_B'|'ANSWER_C'|'ANSWER_D'|'PUNCH'|'OPEN_CHEST';
type Status='off'|'requesting'|'loading'|'ready'|'error';
const WASM='/vision/wasm';
const POSE_MODEL='/vision/pose_landmarker_lite.task';
const HAND_MODEL='/vision/hand_landmarker.task';

export function useCameraGestures(onGesture:(type:GestureType)=>void,phase:string){
 const [status,setStatus]=useState<Status>('off');
 const [message,setMessage]=useState('Nhấn Bật camera để bắt đầu nhận diện.');
 const [cameraActive,setCameraActive]=useState(false);
 const [tracking,setTracking]=useState(false);
 const [fps,setFps]=useState(0);
 const [handCount,setHandCount]=useState<number|null>(null);
 const [lastGesture,setLastGesture]=useState('');
 const [enabled,setEnabled]=useState(false);
 const [facingMode,setFacingMode]=useState<'user'|'environment'>(()=>{
   try{return window.localStorage.getItem('monster-math-camera')==='environment'?'environment':'user'}catch{return 'user'}
 });
 const [attempt,setAttempt]=useState(0);
 const videoRef=useRef<HTMLVideoElement|null>(null);
 const callbackRef=useRef(onGesture);
 const phaseRef=useRef(phase);
 const gestureRef=useRef<ReturnType<typeof createGestureEngine>|null>(null);
 const handGestureRef=useRef<ReturnType<typeof createHandGestureEngine>|null>(null);
 useEffect(()=>{callbackRef.current=onGesture},[onGesture]);
 useEffect(()=>{
   phaseRef.current=phase;
   gestureRef.current?.reset();
   handGestureRef.current?.reset();
   setHandCount(null);
 },[phase]);
 const start=useCallback(()=>{
   setMessage('Đang xin quyền camera…');
   setStatus('requesting');
   setLastGesture('');
   setAttempt(n=>n+1);
   setEnabled(true);
 },[]);
 const switchCamera=useCallback(()=>{
   const next=flipCamera(facingMode) as 'user'|'environment';
   try{window.localStorage.setItem('monster-math-camera',next)}catch{}
   setFacingMode(next);
   setCameraActive(false);
   setTracking(false);
   setHandCount(null);
   setFps(0);
   setStatus(enabled?'requesting':'off');
   setMessage(enabled?'Đang chuyển camera trước/sau…':'Đã chọn '+(next==='user'?'camera trước':'camera sau')+'. Nhấn Bật camera để bắt đầu.');
 },[enabled,facingMode]);
 const stop=useCallback(()=>{
   setEnabled(false);
   setCameraActive(false);
   setTracking(false);
   setHandCount(null);
   setFps(0);
   setStatus('off');
   setMessage('Camera đã tắt.');
 },[]);

 useEffect(()=>{
  if(!enabled)return;
  let disposed=false,frame=0;
  let lastVideoTime=-1,lastTick=0,intervalCount=0,intervalStart=performance.now(),lastInfoTime=0;
  let pose:PoseLandmarker|undefined,hand:HandLandmarker|undefined,stream:MediaStream|undefined;
  let video:HTMLVideoElement|undefined;
  let frameErrors=0;
  const emit=({type}:{type:GestureType})=>{
    if(disposed)return;
    setLastGesture(type);
    callbackRef.current(type);
  };
  const poseEngine=createGestureEngine(emit);
  const handEngine=createHandGestureEngine(emit,{holdMs:550});
  gestureRef.current=poseEngine;
  handGestureRef.current=handEngine;

  async function setup(){
   try{
    if(!window.isSecureContext)throw Error('Camera cần truy cập qua HTTPS.');
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Trình duyệt không hỗ trợ camera.');
    setStatus('requesting');
    setMessage('Đang xin quyền camera…');
    try{
      stream=await navigator.mediaDevices.getUserMedia(cameraRequest(facingMode));
    }catch(error){
      // Desktop cameras sometimes do not expose a facingMode; only fallback for initial front selection.
      const unsupported=error instanceof DOMException && ['OverconstrainedError','NotFoundError'].includes(error.name);
      if(facingMode!=='user'||!unsupported)throw error;
      stream=await navigator.mediaDevices.getUserMedia(cameraRequest('user',true));
    }
    if(disposed){stream.getTracks().forEach(t=>t.stop());return}
    video=videoRef.current??undefined;
    if(!video)throw Error('Không tìm thấy khung camera.');
    video.srcObject=stream;
    await video.play();
    if(disposed)return;
    setCameraActive(true);
    setStatus('loading');
    setMessage((facingMode==='user'?'Camera trước':'Camera sau')+' đã mở. Đang tải AI nhận diện…');
    const resolver=await FilesetResolver.forVisionTasks(WASM);
    if(disposed)return;

    // One hand is enough for 1–4 fingers; CPU first reduces competing GPU contexts on iOS.
    hand=await HandLandmarker.createFromOptions(resolver,{
      baseOptions:{modelAssetPath:HAND_MODEL,delegate:'CPU'},
      runningMode:'VIDEO',numHands:1,
      minHandDetectionConfidence:.55,minHandPresenceConfidence:.55,minTrackingConfidence:.5
    });
    if(disposed){hand.close();return}
    setMessage('Đã tải nhận diện tay. Đang khởi động nhận diện cơ thể…');
    try{
      pose=await PoseLandmarker.createFromOptions(resolver,{
        baseOptions:{modelAssetPath:POSE_MODEL,delegate:'GPU'},runningMode:'VIDEO',numPoses:1,
        minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5
      });
    }catch{
      pose=await PoseLandmarker.createFromOptions(resolver,{
        baseOptions:{modelAssetPath:POSE_MODEL,delegate:'CPU'},runningMode:'VIDEO',numPoses:1
      });
    }
    if(disposed){pose.close();return}
    setStatus('ready');
    setMessage('AI sẵn sàng ('+(facingMode==='user'?'camera trước':'camera sau')+'): giơ 1–4 ngón, giữ 0,6 giây.');

    const loop=(time:number)=>{
      if(disposed||!hand||!pose||!video)return;
      frame=requestAnimationFrame(loop);
      if(time-lastTick<67)return; // ~15 inference frames / sec
      lastTick=time;
      if(video.readyState<2||video.videoWidth===0||video.currentTime===lastVideoTime)return;
      lastVideoTime=video.currentTime;
      try{
        const currentPhase=phaseRef.current;
        if(currentPhase==='question'){
          const result=hand.detectForVideo(video,time);
          const info=handEngine.update(result.landmarks?.[0]||[],currentPhase);
          if(time-lastInfoTime>180){setTracking(info.tracking);setHandCount(info.tracking?info.count:null);lastInfoTime=time}
        }else if(currentPhase==='attack'||currentPhase==='reward'){
          const result=pose.detectForVideo(video,time);
          const info=poseEngine.update(result.landmarks?.[0]||[],currentPhase);
          if(time-lastInfoTime>180){setTracking(info.tracking);setHandCount(null);lastInfoTime=time}
        }else{
          handEngine.update([],'idle');
          poseEngine.update([],'idle');
          if(time-lastInfoTime>180){setTracking(false);setHandCount(null);lastInfoTime=time}
        }
        frameErrors=0;
        intervalCount++;
        if(time-intervalStart>1000){
          setFps(Math.round(intervalCount*1000/(time-intervalStart)));
          intervalStart=time;intervalCount=0;
        }
      }catch(error){
        frameErrors++;
        if(frameErrors===5){
          setStatus('error');
          setMessage('AI không xử lý được khung hình: '+(error instanceof Error?error.message:'Lỗi nhận diện')+'. Nhấn Thử lại camera.');
          cancelAnimationFrame(frame);
        }
      }
    };
    frame=requestAnimationFrame(loop);
   }catch(error){
     if(disposed)return;
     setStatus('error');
     const missing=error instanceof DOMException&&['NotFoundError','OverconstrainedError'].includes(error.name);
     const reason=missing?'Không tìm thấy '+(facingMode==='user'?'camera trước':'camera sau')+' trên thiết bị.':error instanceof Error?error.message:'Không khởi động được camera hoặc AI.';
     setMessage('Không thể nhận diện: '+reason+' Nhấn Thử lại camera.');
     stream?.getTracks().forEach(t=>t.stop());
     if(video&&video.srcObject===stream)video.srcObject=null;
     setCameraActive(false);
     setTracking(false);
     setHandCount(null);
   }
  }
  void setup();
  return ()=>{
    disposed=true;
    cancelAnimationFrame(frame);
    try{pose?.close()}catch{}
    try{hand?.close()}catch{}
    stream?.getTracks().forEach(t=>t.stop());
    if(video&&video.srcObject===stream)video.srcObject=null;
  };
 },[enabled,attempt,facingMode]);

 return {videoRef,status,message,cameraActive,tracking,fps,handCount,lastGesture,start,stop,facingMode,switchCamera};
}
