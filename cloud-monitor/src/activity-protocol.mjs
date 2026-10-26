// Public, deterministic signing protocols. Never include arguments, results or screen data.
export const activityMessage = ({provisionDeviceId,eventId,eventTime,toolName,outcome,durationMs}) =>
  ['linsumi-monitor-activity-v1',provisionDeviceId,eventId,String(eventTime),toolName,outcome,String(durationMs)].join('\n')+'\n';
export const CLIENT_KINDS=['chatgpt','claude','codex','cursor','other','unknown'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
import {validActionContext} from '../public/action-context.mjs';
const common=['protocolVersion','provisionDeviceId','eventId','eventTime','eventType'];
export function validLiveMetadata(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||![2,3].includes(b.protocolVersion)||
     !uuid.test(b.provisionDeviceId)||!uuid.test(b.eventId)||!Number.isSafeInteger(b.eventTime))return false;
  const fields=b.eventType==='heartbeat'?[...common,'activeCallIds']:
    [...common,'callId','clientKind','sessionTag','toolName','outcome','durationMs'];
  if(b.protocolVersion===3&&b.eventType!=='heartbeat'){fields.push('context');if(!validActionContext(b.context))return false;}
  if(Object.keys(b).filter(k=>k!=='signature').sort().join(',')!==fields.sort().join(','))return false;
  if(b.eventType==='heartbeat')return Array.isArray(b.activeCallIds)&&b.activeCallIds.length<=64&&
    b.activeCallIds.every(x=>typeof x==='string'&&uuid.test(x))&&new Set(b.activeCallIds).size===b.activeCallIds.length;
  return ['started','completed'].includes(b.eventType)&&uuid.test(b.callId)&&
    CLIENT_KINDS.includes(b.clientKind)&&typeof b.sessionTag==='string'&&/^[a-f0-9]{16}$/.test(b.sessionTag)&&
    typeof b.toolName==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(b.toolName)&&
    Number.isSafeInteger(b.durationMs)&&b.durationMs>=0&&b.durationMs<=300000&&
    (b.eventType==='started'?b.outcome==='running'&&b.durationMs===0:['ok','error'].includes(b.outcome));
}
export function activityLiveMessage(b){
  const fields=[b.protocolVersion===3?'linsumi-monitor-activity-v3':'linsumi-monitor-activity-v2',b.provisionDeviceId,b.eventId,b.eventTime,b.eventType];
  if(b.eventType==='heartbeat')fields.push(b.activeCallIds);
  else fields.push(b.callId,b.clientKind,b.sessionTag,b.toolName,b.outcome,b.durationMs);
  if(b.protocolVersion===3&&b.eventType!=='heartbeat')fields.push([b.context.application,b.context.operation,b.context.target,b.context.verified]);
  return JSON.stringify(fields)+'\n';
}
