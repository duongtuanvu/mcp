import fs from 'node:fs/promises';
import path from 'node:path';
const target=path.join(process.cwd(),'public','vision');
await fs.mkdir(target,{recursive:true});
await fs.cp(path.join(process.cwd(),'node_modules','@mediapipe','tasks-vision','wasm'),path.join(target,'wasm'),{recursive:true,force:true});
const model=path.join(target,'pose_landmarker_lite.task');
let valid=false;
try{valid=(await fs.stat(model)).size>100_000}catch{}
if(!valid){
  const url='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
  const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('Download failed: '+response.status);
  const data=new Uint8Array(await response.arrayBuffer());
  if(data.length<100_000)throw Error('Model file too small');
  await fs.writeFile(model,data);
}
console.log('MediaPipe vision model + WASM are local static assets');
