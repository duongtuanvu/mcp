// One hibernatable Durable Object per PC. Only the parent Worker may reach this object.
// No timers or persistent state while idle: all connection metadata lives in WS attachments.
const response = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const TIMEOUT_MS = 5000;
export class AiConnectionHub {
  constructor(state) { this.state=state; this.pending=new Map(); }
  agent() {return this.state.getWebSockets('agent').find(ws=>ws.readyState===1)||null;}
  viewers(){return this.state.getWebSockets('viewer').filter(ws=>ws.readyState===1);}
  broadcast(message){const payload=JSON.stringify(message);for(const ws of this.viewers()){try{ws.send(payload);}catch{}}}
  notifyViewerCount(){const agent=this.agent();if(agent)try{agent.send(JSON.stringify({type:'viewer.presence',count:this.viewers().length}));}catch{}}
  async fetch(request) {
    const url=new URL(request.url), path=url.pathname;
    if(path==='/status')return response({online:Boolean(this.agent())});
    if(path==='/connect'){
      if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return response({error:'upgrade_required'},426);
      const role=request.headers.get('x-linsumi-role');
      if(role!=='agent'&&role!=='viewer')return response({error:'forbidden'},403);
      if(role==='viewer'&&this.viewers().length>=12)return response({error:'too_many_viewers'},429);
      const pair=new WebSocketPair();
      const [client,server]=Object.values(pair);
      if(role==='agent') {
        const previous=this.agent();
        if(previous){try{previous.close(4001,'new agent connection');}catch{}}
      }
      this.state.acceptWebSocket(server,[role]);
      server.serializeAttachment({role,connectedAt:Date.now(),id:crypto.randomUUID()});
      try{server.send(JSON.stringify({type:'connected',role,online:Boolean(this.agent())}));}catch{}
      if(role==='agent')this.broadcast({type:'pc.presence',online:true});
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
      this.pending.set(b.jobId,{resolve:resolveAck,ws:agent});
      try{agent.send(JSON.stringify({type:'job.available',jobId:b.jobId}));}
      catch{this.pending.delete(b.jobId);return response({error:'pc_offline'},409);}
      // Short timeout applies only during an active dispatch; idle DO can hibernate.
      const outcome=await Promise.race([
        acknowledged,
        new Promise(resolve=>setTimeout(()=>resolve('timeout'),TIMEOUT_MS)),
      ]);
      this.pending.delete(b.jobId);
      return outcome==='ack'?response({acknowledged:true}):response({error:outcome==='nack'?'pc_rejected':'delivery_unconfirmed'},409);
    }
    if(path==='/broadcast'&&request.method==='POST'){
      let event;try{event=await request.json();}catch{return response({error:'invalid_json'},400);}
      if(event&&typeof event.type==='string'&&event.type.startsWith('job.'))this.broadcast(event);
      return response({ok:true});
    }
    return response({error:'not_found'},404);
  }
  async webSocketMessage(ws,raw){
    if(ws.deserializeAttachment()?.role!=='agent'||typeof raw!=='string'||raw.length>16000)return;
    let msg;try{msg=JSON.parse(raw);}catch{return;}
    if((msg.type==='job.ack'||msg.type==='job.nack')&&typeof msg.jobId==='string'){
      const pending=this.pending.get(msg.jobId);
      if(pending&&pending.ws===ws)pending.resolve(msg.type==='job.ack'?'ack':'nack');
      return;
    }
    if(msg.type==='job.logs'&&/^[0-9a-f-]{36}$/i.test(msg.jobId||'')&&Array.isArray(msg.events)
      &&msg.events.length<=20&&this.viewers().length){
      // The authenticated agent can only broadcast bounded, sanitized preview events.
      const events=msg.events.filter(e=>e&&Number.isSafeInteger(e.seq)&&e.seq>0&&typeof e.type==='string')
        .map(e=>({
          seq:e.seq,
          type:e.type.slice(0,90),
          at:typeof e.at==='string'?e.at.slice(0,40):null,
          payload:{
            ...(typeof e.payload?.tool==='string'?{tool:e.payload.tool.slice(0,100)}:{}),
            ...(typeof e.payload?.preview==='string'?{preview:e.payload.preview.slice(0,300)}:{}),
          },
        }));
      this.broadcast({type:'job.logs',jobId:msg.jobId,events});
    }
  }
  async webSocketClose(ws){
    for(const [id,p] of this.pending)if(p.ws===ws){p.resolve('disconnect');this.pending.delete(id);}
    if(ws.deserializeAttachment()?.role==='agent')this.broadcast({type:'pc.presence',online:Boolean(this.agent())});
    this.notifyViewerCount();
  }
  async webSocketError(ws){await this.webSocketClose(ws);}
}
