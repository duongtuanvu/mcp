// Screen control messages carried on the existing per-PC AI WebSocket.
// Phase 1 allows only start/stop/status. SDP and ICE are rejected here.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SCREEN_SESSION_TTL_MS=90_000;
export const MAX_SCREEN_SESSIONS=4;
export const MAX_SCREEN_SESSIONS_PER_VIEWER=2;
export const SCREEN_SIGNAL_LIMIT=8;
export const SCREEN_SIGNAL_WINDOW_MS=10_000;
const ERROR_CODES=new Set(['paused','locked','unavailable','consent_required','pc_offline','screen_unavailable','invalid_session','rate_limited','too_many_viewers']);
const keysOf=value=>Object.keys(value).sort().join(',');

export function screenCommand(message,role){
  if(!message||typeof message.type!=='string'||!message.type.startsWith('screen.'))return null;
  const idOk=UUID.test(message.sessionId||'')&&UUID.test(message.viewerId||'');
  if(role==='viewer'){
    if(message.type==='screen.keepalive'&&keysOf(message)==='sessionId,type,viewerId'&&idOk)return {kind:'keepalive',sessionId:message.sessionId,viewerId:message.viewerId};
    if((message.type==='screen.start'||message.type==='screen.stop')&&keysOf(message)==='sessionId,type,viewerId'&&idOk)
      return {kind:message.type==='screen.start'?'start':'stop',sessionId:message.sessionId,viewerId:message.viewerId};
    return {kind:'drop'};
  }
  if(role==='agent'){
    if(message.type==='screen.ready'&&keysOf(message)==='sessionId,state,type,viewerId'&&idOk&&(message.state==='ready'||message.state==='sharing'))
      return {kind:'ready',sessionId:message.sessionId,viewerId:message.viewerId,state:message.state};
    if(message.type==='screen.error'&&keysOf(message)==='code,sessionId,type,viewerId'&&idOk&&ERROR_CODES.has(message.code))
      return {kind:'error',sessionId:message.sessionId,viewerId:message.viewerId,code:message.code};
    return {kind:'drop'};
  }
  return {kind:'drop'};
}

export function relayCommand(message){
  return screenCommand(message,'viewer');
}
