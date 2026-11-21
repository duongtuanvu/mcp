/** Browser camera constraints. Rear/front requested explicitly to avoid silently selecting the wrong lens. */
export function flipCamera(current){return current==='environment'?'user':'environment'}
export function cameraRequest(mode,fallback=false){
  if(!['user','environment'].includes(mode))throw Error('Unsupported camera facing mode');
  return {
    audio:false,
    video:{
      ...(fallback?{}:{facingMode:{exact:mode}}),
      width:{ideal:640},height:{ideal:480},frameRate:{ideal:20,max:24}
    }
  };
}
