import {useCallback,useEffect,useRef,useState} from 'react';
import {FilesetResolver,PoseLandmarker} from '@mediapipe/tasks-vision';
import {createGestureEngine} from './gesture-engine.mjs';
export type GestureType='ANSWER_A'|'ANSWER_B'|'ANSWER_C'|'ANSWER_D'|'PUNCH'|'OPEN_CHEST';
type Status='off'|'requesting'|'loading'|'ready'|'error';
const WASM='/vision/wasm';
const MODEL='/vision/pose_landmarker_lite.task';
export function useCameraGestures(onGesture:(type:GestureType)=>void,phase:string){
 const [status,setStatus]=useState<Status>('off');
 const [message,setMessage]=useState('Nhấn bật camera để điều khiển bằng cơ thể');
 const [quality,setQuality]=useState(0);
 const [tracking,setTracking]=useState(false);
 const [fps,setFps]=useState(0);
 const [enabled,setEnabled]=useState(false);
 const [attempt,setAttempt]=useState(0);
 const [mirror,setMirror]=useState(true);
 const videoRef=useRef<HTMLVideoElement|null>(null);
 const callbackRef=useRef(onGesture);
 const phaseRef=useRef(phase);
 const epoch=useRef(0);
 const engineRef=useRef<ReturnType<typeof createGestureEngine>|null>(null);
 useEffect(()=>{callbackRef.current=onGesture},[onGesture]);
 useEffect(()=>{phaseRef.current=phase;engineRef.current?.reset()},[phase]);
 const start=useCallback(()=>{setAttempt(n=>n+1);setEnabled(true)},[]);
 const stop=useCallback(()=>{setEnabled(false)},[]);
 useEffect(()=>{
  if(!enabled){setStatus('off');setTracking(false);return}
  let disposed=false,frame=0,lastVideoTime=-1,lastTick=0,intervalCount=0,intervalStart=performance.now();
  let landmarker:PoseLandmarker|undefined,stream:MediaStream|undefined;
  const myEpoch=++epoch.current;
  const engine=createGestureEngine(({type}:{type:GestureType})=>callbackRef.current(type));
  engineRef.current=engine;
  async function setup(){
   try{
    if(!window.isSecureContext)throw Error('Camera cần HTTPS hoặc localhost');
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Trình duyệt không hỗ trợ camera');
    setStatus('requesting');setMessage('Đang xin quyền camera…');
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:20,max:30}}});
    if(disposed)return;
    const video=videoRef.current;if(!video)throw Error('Không tìm thấy camera preview');
    video.srcObject=stream;await video.play();
    setStatus('loading');setMessage('Đang tải AI nhận diện (chỉ chạy trên điện thoại)…');
    const resolver=await FilesetResolver.forVisionTasks(WASM);
    if(disposed)return;
    try{
      landmarker=await PoseLandmarker.createFromOptions(resolver,{baseOptions:{modelAssetPath:MODEL,delegate:'GPU'},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5});
    }catch{
      landmarker=await PoseLandmarker.createFromOptions(resolver,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numPoses:1});
    }
    if(disposed)return;
    setStatus('ready');setMessage('Camera hoạt động. Đứng lùi ra để thấy vai và hai tay.');
    const loop=(time:number)=>{
      if(disposed||myEpoch!==epoch.current||!landmarker)return;
      frame=requestAnimationFrame(loop);
      if(time-lastTick<50)return;
      lastTick=time;
      if(video.readyState<2||video.videoWidth===0||video.currentTime===lastVideoTime)return;
      lastVideoTime=video.currentTime;
      try{
       const result=landmarker.detectForVideo(video,time);
       const info=engine.update(result.landmarks?.[0]||[],phaseRef.current);
       intervalCount++;
       if(time-intervalStart>800){
         setFps(Math.round(intervalCount*1000/(time-intervalStart)));setQuality(info.quality);setTracking(info.tracking);
         intervalStart=time;intervalCount=0;
       }
      }catch{ /* a bad frame must never end the game loop */ }
    };
    frame=requestAnimationFrame(loop);
   }catch(error){if(!disposed){setStatus('error');setMessage(error instanceof Error?error.message:'Không mở được camera')}}
  }
  void setup();
  return ()=>{disposed=true;cancelAnimationFrame(frame);landmarker?.close();stream?.getTracks().forEach(t=>t.stop());if(videoRef.current)videoRef.current.srcObject=null};
 },[enabled,attempt]);
 return {videoRef,status,message,quality,tracking,fps,start,stop,mirror,setMirror};
}
