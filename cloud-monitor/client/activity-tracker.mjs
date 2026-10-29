// Gateway lifecycle tracker. All network work is detached from MCP request results.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readActivityConsent} from './activity-consent.mjs';
import {createActivityReporter,normalizeToolName} from './activity-reporter.mjs';
import {actionContext} from '../public/action-context.mjs';
import {CLIENT_KINDS} from '../src/activity-protocol.mjs';
export function classifyClientName(value){
  if(typeof value!=='string'||!value.trim())return 'unknown';
  const name=value.slice(0,120).toLowerCase();
  if(/codex/.test(name))return 'codex';if(/chatgpt/.test(name))return 'chatgpt';
  if(/claude/.test(name))return 'claude';if(/cursor/.test(name))return 'cursor';
  return 'other';
}
export function createActivityTracker({root,readConsent=readActivityConsent,reporterFactory=createActivityReporter,heartbeatMs=15000}={}){
  const salt=randomBytes(32),active=new Map();let timer=null,ticking=false,reporter=null,reporterUrl=null,closed=false;
  const consent=async()=>{if(!root)return {enabled:false};try{return await readConsent(root)}catch{return {enabled:false}}};
  function getReporter(url){if(url!==reporterUrl){reporter=reporterFactory({root,monitorUrl:url,enabled:true});reporterUrl=url}return reporter}
  function begin({toolName,clientKind='unknown',sessionId,args}={}){
    const tool=normalizeToolName(toolName);if(closed||!tool||active.size>=64)return null;
    const state={callId:randomUUID(),toolName:tool,context:actionContext(tool,args),clientKind:CLIENT_KINDS.includes(clientKind)?clientKind:'unknown',
      sessionTag:createHash('sha256').update(salt).update(String(sessionId||randomUUID())).digest('hex').slice(0,16),initial:null};
    active.set(state.callId,state);
    state.start=consent().then(async c=>{
      state.initial=c;
      if(!closed&&c.enabled&&c.live)await getReporter(c.url).emitLive({eventType:'started',callId:state.callId,toolName:tool,
        clientKind:state.clientKind,sessionTag:state.sessionTag,outcome:'running',durationMs:0,...(c.descriptive?{protocolVersion:3,context:state.context}:{})});
    }).catch(()=>{});
    return state;
  }
  async function finish(state,ok,durationMs,verification){
    if(!state)return false;active.delete(state.callId);
    await state.start;if(closed||!state.initial?.enabled)return false;
    const current=await consent(),initial=state.initial;
    if(!current.enabled||current.url!==initial.url)return false;
    const data={toolName:state.toolName,ok:ok===true,durationMs:Math.min(300000,Math.max(0,Math.round(durationMs||0)))};
    try{
      if(!initial.live)return getReporter(current.url).emit(data);
      if(!current.live)return false;
      return getReporter(current.url).emitLive({eventType:'completed',callId:state.callId,toolName:state.toolName,
        clientKind:state.clientKind,sessionTag:state.sessionTag,outcome:data.ok?'ok':'error',durationMs:data.durationMs,...(initial.descriptive&&current.descriptive?{protocolVersion:3,context:{...state.context,verified:verification===true}}:{})});
    }catch{return false}
  }
  async function heartbeat(){
    if(closed||ticking)return false;ticking=true;
    try{
      const c=await consent();if(!c.enabled||!c.live||closed)return false;
      const activeCallIds=[...active.values()].filter(s=>s.initial?.enabled&&s.initial.live&&s.initial.url===c.url).map(s=>s.callId);
      if(!activeCallIds.length)return false; // Avoid idle cloud traffic.
       return await getReporter(c.url).emitLive({eventType:'heartbeat',activeCallIds});
    }catch{return false}finally{ticking=false}
  }
  function start(){if(closed||timer)return;timer=setInterval(()=>void heartbeat(),heartbeatMs);timer.unref?.();void heartbeat()}
  function stop(){closed=true;if(timer)clearInterval(timer);timer=null;active.clear()}
  return {begin,finish,heartbeat,start,stop};
}
