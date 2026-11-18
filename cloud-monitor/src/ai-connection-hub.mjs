// One hibernatable Durable Object per PC. Only the parent Worker may reach this object.
// No timers or persistent state while idle: connection and screen-session metadata live in WS attachments.
import {MAX_SCREEN_SESSIONS,MAX_SCREEN_SESSIONS_PER_VIEWER,SCREEN_SESSION_TTL_MS,SCREEN_SIGNAL_LIMIT,SCREEN_SIGNAL_WINDOW_MS,relayCommand,screenCommand} from './screen-signal.mjs';
const response = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
// Allow the signed PC Agent to claim and durably persist a job before ACK.
// A 5s deadline can reject a healthy PC during temporary disk/HTTPS latency.
const TIMEOUT_MS = 10000;
const LIVE_PROGRESS_TYPES=new Set(['work.plan','work.step','thread.started','tool.started','tool.completed','tool.failed']);
const LIVE_STEP_ID=/^[a-z][a-z0-9_-]{0,31}$/;
const LIVE_ACTIVITY_CATEGORIES=new Set(['file','source','spreadsheet','browser','application','technical']);
// Viewers receive only bounded milestones, never raw model messages or command output.
function liveText(value,max){
  if(typeof value!=='string')return '';
  return value.replace(/Bearer\s+\S+/gi,'[REDACTED]')
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g,'[REDACTED]')
    .replace(/\b(?:api[_-]?key|token|secret|password|cookie|authorization)\s*[:=]\s*\S+/gi,'[REDACTED]')
    .replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
}
function livePayload(event){
  const p=event.payload&&typeof event.payload==='object'?event.payload:{};
  if(event.type==='work.plan')return {steps:(Array.isArray(p.steps)?p.steps:[]).slice(0,12)
    .filter(x=>x&&LIVE_STEP_ID.test(x.id)&&typeof x.title==='string')
    .map(x=>({id:x.id,title:liveText(x.title,110)})).filter(x=>x.title.length>=4)};
  if(event.type==='work.step')return {
    ...(LIVE_STEP_ID.test(p.id)?{id:p.id}:{}),
    ...(['started','completed'].includes(p.status)?{status:p.status}:{})
  };
  if(event.type.startsWith('tool.')){
    const activity=p.activity&&typeof p.activity==='object'?p.activity:
      {category:p.category,action:p.action,target:p.target};
    const valid=LIVE_ACTIVITY_CATEGORIES.has(activity.category);
    return {
      ...(liveText(p.toolCallId,140)?{toolCallId:liveText(p.toolCallId,140)}:{}),
      ...(liveText(p.tool,100)?{tool:liveText(p.tool,100)}:{}),
      ...(liveText(p.runtime,24)?{runtime:liveText(p.runtime,24)}:{}),
      ...(valid?{activity:{category:activity.category,action:liveText(activity.action,35),
        target:liveText(activity.target,90),sheet:liveText(activity.sheet,65)}}:{})
    };
  }
  return {};
}
function traceDelivery(phase,details={}) {
  console.info(JSON.stringify({component:'ai_job_delivery',phase,at:new Date().toISOString(),...details}));
}
export class AiConnectionHub {
  constructor(state) { this.state=state; this.pending=new Map(); this.localSessions=new Map(); this.nowMs=()=>Date.now(); }
  agentConnectedAt(ws) {const at=this.load(ws).connectedAt;return Number.isSafeInteger(at)&&at>0?at:0;}
  agent() {
    return this.state.getWebSockets('agent').filter(ws=>ws.readyState===1)
      .reduce((newest,ws)=>!newest||this.agentConnectedAt(ws)>this.agentConnectedAt(newest)?ws:newest,null);
  }
  acceptAgent(ws,connectionId) {
    // Register the replacement before closing stale sockets, so delayed closes cannot mark the PC offline.
    const old=this.state.getWebSockets('agent').filter(agent=>agent.readyState===1);
    const last=old.reduce((max,agent)=>Math.max(max,this.agentConnectedAt(agent)),0);
    const connectedAt=Math.max(Date.now(),last+1);
    this.state.acceptWebSocket(ws,['agent']);
    ws.serializeAttachment({role:'agent',connectedAt,id:connectionId});
    // close() is asynchronous: old sockets can still report OPEN. Dispatch elects the latest above.
    for(const agent of old)try{agent.close(4001,'new agent connection');}catch{}
    return old.length;
  }
  viewers(){return this.state.getWebSockets('viewer').filter(ws=>ws.readyState===1);}
  broadcast(message){const payload=JSON.stringify(message);for(const ws of this.viewers()){try{ws.send(payload);}catch{}}}
  notifyViewerCount(){const agent=this.agent();if(agent)try{agent.send(JSON.stringify({type:'viewer.presence',count:this.viewers().length}));}catch{}}
  load(ws){try{const value=ws.deserializeAttachment?.();return value&&typeof value==='object'?{...value}:{};}catch{return {};}}
  readSessions(ws){
    const attached=this.load(ws).screenSessions;
    const source=Array.isArray(attached)?attached:(this.localSessions.get(ws)||[]);
    const now=this.nowMs();
    return source.filter(item=>item&&typeof item.sessionId==='string'&&typeof item.viewerId==='string'&&item.expiresAt>now);
  }
  writeSessions(ws,sessions){
    const next={...this.load(ws),screenSessions:sessions};
    if(typeof ws.serializeAttachment==='function')ws.serializeAttachment(next);
    else this.localSessions.set(ws,sessions);
  }
  allowSignal(ws){
    const now=this.nowMs();
    const current=this.load(ws);
    const window=current.screenWindow&&now-current.screenWindow.start<SCREEN_SIGNAL_WINDOW_MS?current.screenWindow:{start:now,count:0};
    window.count+=1;
    const next={...current,screenWindow:window};
    if(typeof ws.serializeAttachment==='function')ws.serializeAttachment(next);
    return window.count<=SCREEN_SIGNAL_LIMIT;
  }
  send(ws,message){try{ws.send(JSON.stringify(message));return true;}catch{return false;}}
  sendAgent(message){const agent=this.agent();return agent?this.send(agent,message):false;}
  allSessions(){return this.viewers().flatMap(ws=>this.readSessions(ws).map(session=>({ws,session})));}
  resyncScreen(){
    for(const {session} of this.allSessions())
      this.sendAgent({type:'screen.start',sessionId:session.sessionId,viewerId:session.viewerId});
  }
  expireSessions(){
    for(const ws of this.viewers()){
      const live=this.readSessions(ws);
      const previous=Array.isArray(this.load(ws).screenSessions)?this.load(ws).screenSessions:(this.localSessions.get(ws)||[]);
      if(previous.length!==live.length){
        this.writeSessions(ws,live);
        for(const item of previous)if(!live.some(session=>session.sessionId===item.sessionId))
          this.sendAgent({type:'screen.stop',sessionId:item.sessionId,viewerId:item.viewerId});
      }
    }
  }
  async fetch(request) {
    const url=new URL(request.url), path=url.pathname;
    if(path==='/status')return response({online:Boolean(this.agent())});
    if(path==='/screen-relay'&&request.method==='POST'){
      let body;try{body=await request.json();}catch{return response({error:'invalid_json'},400);}
      const command=relayCommand(body);
      if(!command||command.kind==='drop'||(command.kind!=='start'&&command.kind!=='stop'))return response({error:'invalid_session'},400);
      this.expireSessions();
      const delivered=this.sendAgent({type:command.kind==='start'?'screen.start':'screen.stop',sessionId:command.sessionId,viewerId:command.viewerId});
      return delivered?response({ok:true}):response({error:'pc_offline'},409);
    }
    if(path==='/connect'){
      if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return response({error:'upgrade_required'},426);
      const role=request.headers.get('x-linsumi-role');
      if(role!=='agent'&&role!=='viewer')return response({error:'forbidden'},403);
      if(role==='viewer'&&this.viewers().length>=12)return response({error:'too_many_viewers'},429);
      const pair=new WebSocketPair();
      const [client,server]=Object.values(pair);
      const connectionId=crypto.randomUUID();
      if(role==='agent'){
        const retired=this.acceptAgent(server,connectionId);
        traceDelivery('socket_connected',{connectionId,retired});
      }else{
        this.state.acceptWebSocket(server,[role]);
        server.serializeAttachment({role,connectedAt:Date.now(),id:connectionId});
      }
      try{server.send(JSON.stringify({type:'connected',role,online:Boolean(this.agent()),
        ...(role==='agent'?{connectionId}:{})}));}catch{}
      if(role==='agent'){this.broadcast({type:'pc.presence',online:true});this.expireSessions();this.resyncScreen();}
      this.notifyViewerCount();
      return new Response(null,{status:101,webSocket:client});
    }
    if(path==='/dispatch'&&request.method==='POST'){
      const agent=this.agent();
      if(!agent)return response({error:'pc_offline'},409);
      let b;try{b=await request.json();}catch{return response({error:'invalid_json'},400);}
      if(typeof b.jobId!=='string'||!/^[0-9a-f-]{36}$/i.test(b.jobId))return response({error:'invalid_job'},400);
      // Duplicate caller/replay cannot insert more than one pending dispatch.
      if(this.pending.has(b.jobId))return response({error:'dispatch_in_progress'},409);
      let resolveAck;
      const acknowledged=new Promise(resolve=>{resolveAck=resolve;});
      const connectionId=this.load(agent).id||null;
      const socketCount=this.state.getWebSockets('agent').filter(ws=>ws.readyState===1).length;
      const startedAt=this.nowMs();
      const pending={resolve:resolveAck,ws:agent,receivedAt:null};
      this.pending.set(b.jobId,pending);
      try{
        agent.send(JSON.stringify({type:'job.available',jobId:b.jobId,connectionId}));
        traceDelivery('dispatch_sent',{jobId:b.jobId,connectionId,socketCount});
      }catch{
        this.pending.delete(b.jobId);
        traceDelivery('dispatch_send_failed',{jobId:b.jobId,connectionId,socketCount});
        return response({error:'pc_offline'},409);
      }
      // Receipt is diagnostic only: it cannot accept a job or satisfy the ACK.
      const outcome=await Promise.race([
        acknowledged,
        new Promise(resolve=>setTimeout(()=>resolve('timeout'),TIMEOUT_MS)),
      ]);
      this.pending.delete(b.jobId);
      const deliveryTrace={
        connectionId,socketCount,
        frameReceived:pending.receivedAt!==null,
        frameReceivedAfterMs:pending.receivedAt===null?null:Math.max(0,pending.receivedAt-startedAt),
        elapsedMs:Math.max(0,this.nowMs()-startedAt),result:outcome,
      };
      traceDelivery('dispatch_finished',{jobId:b.jobId,...deliveryTrace});
      return outcome==='ack'?response({acknowledged:true}):
        response({error:outcome==='nack'?'pc_rejected':'delivery_unconfirmed',deliveryTrace},409);
    }
    if(path==='/cancel'&&request.method==='POST'){
      let body;try{body=await request.json();}catch{return response({error:'invalid_json'},400);}
      if(typeof body?.jobId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.jobId))return response({error:'invalid_job'},400);
      // Parent Worker -> device Durable Object, forwarded only to the authenticated agent socket.
      const delivered=this.sendAgent({type:'job.cancel',jobId:body.jobId});
      return response({ok:true,delivered});
    }
    if(path==='/broadcast'&&request.method==='POST'){
      let event;try{event=await request.json();}catch{return response({error:'invalid_json'},400);}
      if(event&&typeof event.type==='string'&&event.type.startsWith('job.'))this.broadcast(event);
      return response({ok:true});
    }
    return response({error:'not_found'},404);
  }
  viewerScreen(ws,command){
    if(!this.allowSignal(ws))return;
    this.expireSessions();
    const owned=this.readSessions(ws);
    if(command.kind==='keepalive'||command.kind==='start'){
      const existing=owned.find(session=>session.sessionId===command.sessionId&&session.viewerId===command.viewerId);
      if(existing){
        existing.expiresAt=this.nowMs()+SCREEN_SESSION_TTL_MS;
        this.writeSessions(ws,owned);
        if(command.kind==='start')this.sendAgent({type:'screen.start',sessionId:command.sessionId,viewerId:command.viewerId});
        return;
      }
      if(command.kind!=='start')return;
      if(owned.length>=MAX_SCREEN_SESSIONS_PER_VIEWER||this.allSessions().length>=MAX_SCREEN_SESSIONS){
        this.send(ws,{type:'screen.error',sessionId:command.sessionId,viewerId:command.viewerId,code:'too_many_viewers'});
        return;
      }
      const session={sessionId:command.sessionId,viewerId:command.viewerId,expiresAt:this.nowMs()+SCREEN_SESSION_TTL_MS};
      this.writeSessions(ws,[...owned,session]);
      const delivered=this.sendAgent({type:'screen.start',sessionId:command.sessionId,viewerId:command.viewerId});
      this.send(ws,{type:'screen.viewer.joined',sessionId:command.sessionId,viewerId:command.viewerId});
      if(!delivered)this.send(ws,{type:'screen.error',sessionId:command.sessionId,viewerId:command.viewerId,code:'pc_offline'});
      return;
    }
    if(command.kind!=='stop')return;
    const next=owned.filter(session=>!(session.sessionId===command.sessionId&&session.viewerId===command.viewerId));
    if(next.length===owned.length)return;
    this.writeSessions(ws,next);
    this.sendAgent({type:'screen.stop',sessionId:command.sessionId,viewerId:command.viewerId});
    this.send(ws,{type:'screen.viewer.left',sessionId:command.sessionId,viewerId:command.viewerId});
  }
  forwardScreenStatus(command){
    const match=this.allSessions().find(item=>item.session.sessionId===command.sessionId&&item.session.viewerId===command.viewerId);
    if(!match)return;
    if(command.kind==='ready')this.send(match.ws,{type:'screen.ready',sessionId:command.sessionId,viewerId:command.viewerId,state:command.state});
    else this.send(match.ws,{type:'screen.error',sessionId:command.sessionId,viewerId:command.viewerId,code:command.code});
  }
  async webSocketMessage(ws,raw){
    if(typeof raw!=='string'||raw.length>16000)return;
    let msg;try{msg=JSON.parse(raw);}catch{return;}
    const role=this.load(ws).role;
    if(role==='viewer'){
      const command=screenCommand(msg,'viewer');
      if(command&&command.kind!=='drop')this.viewerScreen(ws,command);
      return;
    }
    if(role!=='agent')return;
    // Application-level keepalive: no extra HTTP polling and no job side effects.
    if(msg.type==='agent.ping'){this.send(ws,{type:'agent.pong'});return;}
    if(msg.type==='job.received'&&/^[0-9a-f-]{36}$/i.test(msg.jobId||'')){
      const pending=this.pending.get(msg.jobId);
      if(pending&&pending.ws===ws){
        pending.receivedAt??=this.nowMs();
        traceDelivery('frame_received',{jobId:msg.jobId,connectionId:this.load(ws).id||null});
      }
      return;
    }
    const screen=screenCommand(msg,'agent');
    if(screen?.kind==='ready'||screen?.kind==='error'){this.forwardScreenStatus(screen);return;}
    if((msg.type==='job.ack'||msg.type==='job.nack')&&typeof msg.jobId==='string'){
      const pending=this.pending.get(msg.jobId);
      if(pending&&pending.ws===ws){
        traceDelivery('ack_received',{jobId:msg.jobId,connectionId:this.load(ws).id||null,
          accepted:msg.type==='job.ack',frameReceived:pending.receivedAt!==null});
        pending.resolve(msg.type==='job.ack'?'ack':'nack');
      }
      return;
    }
    if(msg.type==='job.logs'&&/^[0-9a-f-]{36}$/i.test(msg.jobId||'')&&Array.isArray(msg.events)
      &&msg.events.length<=20&&this.viewers().length){
      if(ws!==this.agent())return; // Ignore an old Agent while its socket is closing.
      const events=msg.events
        .filter(e=>e&&Number.isSafeInteger(e.seq)&&e.seq>0&&LIVE_PROGRESS_TYPES.has(e.type))
        .map(e=>({seq:e.seq,type:e.type,at:typeof e.at==='string'?e.at.slice(0,40):null,
          payload:livePayload(e)}));
      if(events.length)this.broadcast({type:'job.logs',jobId:msg.jobId,events});
    }
  }
  releaseViewer(ws){
    const attached=this.load(ws).screenSessions;
    const sessions=(Array.isArray(attached)?attached:(this.localSessions.get(ws)||[])).filter(item=>item&&typeof item.sessionId==='string'&&typeof item.viewerId==='string');
    this.writeSessions(ws,[]);
    this.localSessions.delete(ws);
    for(const session of sessions)this.sendAgent({type:'screen.stop',sessionId:session.sessionId,viewerId:session.viewerId});
  }
  async webSocketClose(ws){
    for(const [id,p] of this.pending)if(p.ws===ws){p.resolve('disconnect');this.pending.delete(id);}
    const role=this.load(ws).role;
    if(role==='viewer')this.releaseViewer(ws);
    if(role==='agent'){
      const replacement=this.agent();
      this.broadcast({type:'pc.presence',online:Boolean(replacement)});
      if(!replacement){
        for(const {ws:viewer,session} of this.allSessions())
          this.send(viewer,{type:'screen.error',sessionId:session.sessionId,viewerId:session.viewerId,code:'pc_offline'});
      }else this.resyncScreen();
    }
    this.notifyViewerCount();
  }
  async webSocketError(ws){await this.webSocketClose(ws);}
}

