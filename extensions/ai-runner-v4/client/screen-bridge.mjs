// Forwards one screen command from the PC Agent WebSocket to the local Screen Agent.
import {readControlFile} from '../../../cloud-monitor/client/screen-control.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODES=new Set(['paused','locked','unavailable','consent_required','pc_offline','screen_unavailable','invalid_session','too_many_viewers']);

export async function forwardScreenCommand({root,message,fetchFn=fetch}){
  if(!message||(message.type!=='screen.start'&&message.type!=='screen.stop')||!UUID.test(message.sessionId||'')||!UUID.test(message.viewerId||''))
    throw Object.assign(Error('invalid_session'),{code:'invalid_session'});
  let control;
  try{control=await readControlFile(root);}catch(error){
    if(error.code==='ENOENT'||error.code==='screen_unavailable')throw Object.assign(Error('screen_unavailable'),{code:'screen_unavailable'});
    throw Object.assign(Error('screen_unavailable'),{code:'screen_unavailable'});
  }
  let response;
  try{
    response=await fetchFn('http://127.0.0.1:'+control.port+'/control',{
      method:'POST',
      headers:{authorization:'Bearer '+control.token,'content-type':'application/json'},
      body:JSON.stringify({type:message.type,sessionId:message.sessionId,viewerId:message.viewerId}),
      signal:AbortSignal.timeout(4000),
    });
  }catch{throw Object.assign(Error('screen_unavailable'),{code:'screen_unavailable'});}
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true){
    const code=CODES.has(data.code)?data.code:'screen_unavailable';
    throw Object.assign(Error(code),{code});
  }
  return {ok:true,state:data.state==='sharing'||data.state==='ready'?data.state:'ready'};
}
