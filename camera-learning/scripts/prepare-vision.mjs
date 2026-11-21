import fs from 'node:fs/promises';
import path from 'node:path';
const target=path.join(process.cwd(),'public','vision');
await fs.mkdir(target,{recursive:true});
await fs.cp(path.join(process.cwd(),'node_modules','@mediapipe','tasks-vision','wasm'),path.join(target,'wasm'),{recursive:true,force:true});

const models=[
  {
    file:'pose_landmarker_lite.task',
    url:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
  },
  {
    file:'hand_landmarker.task',
    url:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
  }
];
for(const {file,url} of models){
  const destination=path.join(target,file);
  let valid=false;
  try{valid=(await fs.stat(destination)).size>100_000}catch{}
  if(!valid){
    const response=await fetch(url,{signal:AbortSignal.timeout(90000)});
    if(!response.ok)throw Error(file+' download failed: '+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length<100_000)throw Error(file+' is unexpectedly small');
    await fs.writeFile(destination,bytes);
  }
  console.log('Verified AI model:',file);
}
console.log('MediaPipe Pose + Hand models and WASM are local static assets');
