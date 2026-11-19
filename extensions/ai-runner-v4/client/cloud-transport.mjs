// An actual import probe is required: merely having a manifest is not Pi readiness.
let piRuntimeProbe;
async function canLoadPiRuntime(){
  const [major,minor]=process.versions.node.split('.').map(Number);
  if(major<22||(major===22&&minor<19))return false;
  piRuntimeProbe??=import('@earendil-works/pi-coding-agent')
    .then(m=>typeof m.createAgentSession==='function'&&typeof m.ModelRuntime?.create==='function')
    .catch(()=>false);
  return piRuntimeProbe;
}
import { signAgentRequest } from './agent-sign.mjs';
const traceDelivery=(phase,details={})=>{
  console.info(JSON.stringify({component:'pc_job_delivery',phase,at:new Date().toISOString(),...details}));
};
const LIVE_PROGRESS_TYPES=new Set(['work.plan','work.step','thread.started','tool.started','tool.completed','tool.failed']);
const liveField=(value,max)=>typeof value==='string'?value.slice(0,max):undefined;
const safeErrorCode=error=>{
  const value=error?.code||error?.message;
  return typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value)?value:'UNCLASSIFIED';
};

export class CloudJobTransport {
  constructor({ monitorBaseUrl, identity, fetchFn = fetch, maxRequestsPerMinute = 0 }) {
    this.base = monitorBaseUrl.replace(/\/$/, '');
    this.identity = identity;
    this.fetch = fetchFn;
    this.sessionToken = null;
    this.sessionId = null;
    this.liveSocket=null;
    this.liveViewerCount=0;
    this.wsLastEvent=null;
    this.expiresAt = 0;
    // Optional per-process staging safeguard. Disabled in normal production.
    this.maxRequestsPerMinute = Number.isSafeInteger(maxRequestsPerMinute) && maxRequestsPerMinute > 0
      ? maxRequestsPerMinute : 0;
    this.windowStartedAt = Date.now();
    this.windowCount = 0;
    this.byEndpoint = new Map();
  }

  requestStats() {
    return {
      startedAt: new Date(this.windowStartedAt).toISOString(),
      count: this.windowCount,
      limit: this.maxRequestsPerMinute || null,
      byEndpoint: Object.fromEntries(this.byEndpoint),
      websocketConnected: this.liveSocket?.readyState === 1,
      wsLastEvent: this.wsLastEvent,
    };
  }

  async post(path, body) {
    const now = Date.now();
    if (now - this.windowStartedAt >= 60_000) {
      this.windowStartedAt = now;
      this.windowCount = 0;
      this.byEndpoint.clear();
    }
    if (this.maxRequestsPerMinute && this.windowCount >= this.maxRequestsPerMinute) {
      const error = new Error('CLOUD_REQUEST_BUDGET_EXCEEDED');
      error.code = 'CLOUD_REQUEST_BUDGET_EXCEEDED';
      throw error;
    }
    this.windowCount++;
    const endpoint = path.replace(/\/jobs\/[0-9a-f-]{36}\//gi, '/jobs/:jobId/');
    this.byEndpoint.set(endpoint, (this.byEndpoint.get(endpoint) || 0) + 1);
    const res = await this.fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error || `HTTP_${res.status}`);
      err.status = res.status;
      err.code = json.error;
      throw err;
    }
    return json;
  }

  async ensureSession() {
    if (this.sessionToken && Date.now() < this.expiresAt - 60_000) return;
    this.sessionToken = null;
    const signed = signAgentRequest(this.identity.privateKeyPem, 'session', this.identity.deviceId);
    const out = await this.post('/api/ai/agent/session', {
      ...signed,
      sessionToken: undefined,
    });
    this.sessionToken = out.sessionToken;
    this.sessionId = out.sessionId;
    this.expiresAt = Number(out.expiresAt) * 1000;
  }

  sendControl(message) {
    const ws=this.liveSocket;
    if(!ws||ws.readyState!==WebSocket.OPEN)return false;
    const frame=JSON.stringify(message);
    if(frame.length>4000)return false;
    try{ws.send(frame);return true;}catch{return false;}
  }

  sendLiveEvents(jobId,events) {
    const ws=this.liveSocket;
    if(!ws||ws.readyState!==WebSocket.OPEN||this.liveViewerCount<=0||!events?.length)return false;
    // Stream only bounded progress metadata. Full SDK tokens and command results
    // are persisted privately and must not overflow the live viewer frame.
    const selected=events.filter(e=>e&&LIVE_PROGRESS_TYPES.has(e.type)).map(e=>{
      const p=e.payload||{};
      const activity=p.activity&&typeof p.activity==='object'?p.activity:
        {category:p.category,action:p.action,target:p.target};
      const payload=e.type==='work.plan'?{
        steps:(Array.isArray(p.steps)?p.steps:[]).slice(0,12)
          .map(x=>({id:liveField(x?.id,32),title:liveField(x?.title,110)}))
      }:e.type==='work.step'?{id:liveField(p.id,32),status:liveField(p.status,20)}
      :e.type.startsWith('tool.')?{
        toolCallId:liveField(p.toolCallId,140),tool:liveField(p.tool,100),
        runtime:liveField(p.runtime,24),activity:{
          category:liveField(activity.category,30),action:liveField(activity.action,35),
          target:liveField(activity.target,90),sheet:liveField(activity.sheet,65)
        }
      }:{};
      return {seq:e.seq,type:e.type,at:e.at,payload};
    });
    let sent=false;
    for(let i=0;i<selected.length;i+=10){
      const frame=JSON.stringify({type:'job.logs',jobId,events:selected.slice(i,i+10)});
      if(frame.length>15000)continue;
      try{ws.send(frame);sent=true;}catch{return sent;}
    }
    return sent;
  }

  async openJobSocket({ onJob, onCancel = () => {}, onSignal = () => {}, onConnected = () => {}, onScreen = () => {} }) {
    // No HTTP claim-polling: a signed one-use ticket upgrades to one persistent WS.
    if(typeof WebSocket!=='function')throw Error('WEBSOCKET_RUNTIME_REQUIRED_NODE_22');
    await this.ensureSession();
    const ticket=await this.withSession(async()=>{
      const signed=signAgentRequest(this.identity.privateKeyPem,'ws-ticket',this.identity.deviceId);
      return this.post('/api/ai/agent/ws-ticket',{...signed,sessionToken:this.sessionToken});
    });
    const url=new URL(this.base+'/api/ai/ws/agent');
    url.protocol=url.protocol==='https:'?'wss:':'ws:';
    url.searchParams.set('ticket',ticket.ticket);
    const ws=new WebSocket(url.href);
    return new Promise((resolve,reject)=>{
      let opened=false;
      let keepalive=null;
      const timeout=setTimeout(()=>{if(!opened){this.wsLastEvent={kind:'connect_timeout',at:new Date().toISOString()};ws.close();reject(Error('WEBSOCKET_CONNECT_TIMEOUT'));}},12000);
      ws.addEventListener('open',()=>{
        opened=true;clearTimeout(timeout);this.liveSocket=ws;this.liveViewerCount=0;
        this.wsLastEvent=null;
        traceDelivery('socket_open');
        // Keep the long-lived socket active through proxies/NAT; no HTTP polling.
        keepalive=setInterval(()=>{
          if(ws.readyState===WebSocket.OPEN){try{ws.send(JSON.stringify({type:'agent.ping'}));}catch{ws.close();}}
        },25000);
        keepalive.unref?.();
        onConnected();
      });
      ws.addEventListener('message',event=>{
        let message;try{message=JSON.parse(String(event.data));}catch{return;}
        if(message.type==='connected'){
          traceDelivery('socket_registered',{connectionId:message.connectionId||null});
          onSignal(message);return;
        }
        if(message.type==='agent.pong')return;
        if(message.type==='viewer.presence'){
          this.liveViewerCount=Math.max(0,Number(message.count)||0);
          return;
        }
        if(message.type==='screen.start'||message.type==='screen.stop'){
          void Promise.resolve(onScreen(message)).catch(()=>{});
          return;
        }
        if(message.type==='job.cancel'&&/^[0-9a-f-]{36}$/i.test(message.jobId||'')){
          void Promise.resolve().then(()=>onCancel(message.jobId)).catch(error=>{
            console.error(JSON.stringify({cancelError:error?.code||error?.message||'CANCEL_FAILED',jobId:message.jobId}));
          });
          return;
        }
        if(message.type!=='job.available'||typeof message.jobId!=='string')return;
        const jobId=message.jobId,connectionId=message.connectionId||null,startedAt=Date.now();
        traceDelivery('frame_received',{jobId,connectionId});
        if(ws.readyState===WebSocket.OPEN){
          try{
            ws.send(JSON.stringify({type:'job.received',jobId}));
            traceDelivery('receipt_sent',{jobId,connectionId});
          }catch{
            traceDelivery('receipt_send_failed',{jobId,connectionId});
          }
        }
        void Promise.resolve().then(()=>onJob(jobId)).then(accepted=>{
          traceDelivery('local_accept_finished',{jobId,connectionId,accepted:Boolean(accepted),
            elapsedMs:Date.now()-startedAt});
          if(ws.readyState===WebSocket.OPEN){
            ws.send(JSON.stringify({type:accepted?'job.ack':'job.nack',jobId}));
            traceDelivery('ack_sent',{jobId,connectionId,accepted:Boolean(accepted)});
          }else traceDelivery('ack_socket_closed',{jobId,connectionId});
        }).catch(error=>{
          traceDelivery('local_accept_failed',{jobId,connectionId,code:safeErrorCode(error),
            elapsedMs:Date.now()-startedAt});
          if(ws.readyState===WebSocket.OPEN){
            try{ws.send(JSON.stringify({type:'job.nack',jobId}));}catch{}
          }
        });
      });
      ws.addEventListener('error',()=>{
        this.wsLastEvent={kind:opened?'connection_error':'connect_error',at:new Date().toISOString()};
        if(!opened){clearTimeout(timeout);reject(Error('WEBSOCKET_CONNECT_FAILED'));}
      });
      ws.addEventListener('close',event=>{
        if(this.liveSocket===ws){this.liveSocket=null;this.liveViewerCount=0;}
        if(keepalive)clearInterval(keepalive);
        this.wsLastEvent={kind:opened?'disconnected':'handshake_failed',code:Number(event.code)||null,at:new Date().toISOString()};
        clearTimeout(timeout);
        if(opened)resolve();
        else reject(Error('WEBSOCKET_DISCONNECTED'));
      });
    });
  }

  async claimJob(jobId = null) {
    const startedAt=Date.now();
    traceDelivery('claim_enter',{jobId});
    try{
      await this.ensureSession();
      traceDelivery('claim_session_ready',{jobId,elapsedMs:Date.now()-startedAt});
      return await this.withSession(async () => {
        const signed=signAgentRequest(this.identity.privateKeyPem,'claim',this.identity.deviceId,jobId||'');
        const probeStartedAt=Date.now();
        const piRuntimeV1=await canLoadPiRuntime();
        traceDelivery('claim_pi_probe_finished',{jobId,piRuntimeV1,
          probeMs:Date.now()-probeStartedAt,elapsedMs:Date.now()-startedAt});
        traceDelivery('claim_http_start',{jobId,elapsedMs:Date.now()-startedAt});
        const result=await this.post('/api/ai/agent/claim',{
          ...signed,sessionToken:this.sessionToken,attachmentsV1:true,
          remoteToolsPolicyV1:true,modelPolicyV1:true,byokCredentialV1:true,piRuntimeV1,
        });
        traceDelivery('claim_http_finished',{jobId,hasJob:Boolean(result?.job),
          elapsedMs:Date.now()-startedAt});
        return result;
      });
    }catch(error){
      traceDelivery('claim_failed',{jobId,code:safeErrorCode(error),
        elapsedMs:Date.now()-startedAt});
      throw error;
    }
  }

  // Returned credential remains in the executing job's memory. Never log it.
  async getByokCredential(jobId,leaseGeneration){
    if(!/^[0-9a-f-]{36}$/i.test(jobId)||!Number.isSafeInteger(leaseGeneration)||leaseGeneration<=0)
      throw Error('BYOK_CREDENTIAL_REQUEST_INVALID');
    await this.ensureSession();
    return this.withSession(async()=>{
      const signed=signAgentRequest(this.identity.privateKeyPem,'byok-key',this.identity.deviceId,jobId);
      const value=await this.post('/api/ai/agent/jobs/'+jobId+'/byok-key',{
        ...signed,sessionToken:this.sessionToken,leaseGeneration
      });
      if(typeof value.apiKey!=='string'||!value.apiKey)
        throw Error('BYOK_CREDENTIAL_UNAVAILABLE');
      return value.apiKey;
    });
  }

  // Signed, authenticated, private attachment fetch. Never open a public R2 URL.
  async downloadAttachment(jobId, attachment) {
    if(!/^[0-9a-f-]{36}$/i.test(jobId)||!/^[0-9a-f-]{36}$/i.test(attachment.id))
      throw Error('INVALID_ATTACHMENT_ID');
    return this.withSession(async()=>{
      await this.ensureSession();
      const signed=signAgentRequest(this.identity.privateKeyPem,'download-attachment',
        this.identity.deviceId,jobId);
      const response=await this.fetch(
        this.base+'/api/ai/agent/jobs/'+jobId+'/attachments/'+attachment.id,{
          method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({...signed,sessionToken:this.sessionToken}),
          signal:AbortSignal.timeout(30000)
        });
      if(!response.ok){
        const data=await response.json().catch(()=>({}));
        const error=new Error(data.error||'ATTACHMENT_HTTP_'+response.status);
        error.status=response.status;error.code=data.error;throw error;
      }
      const length=Number(response.headers.get('x-upload-bytes'));
      if(!Number.isSafeInteger(length)||length<=0||length>8388608||length!==attachment.size)
       throw Error('ATTACHMENT_LENGTH_MISMATCH');
      if(response.headers.get('x-upload-sha256')!==attachment.sha256)
       throw Error('ATTACHMENT_HASH_MISMATCH');
      const bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.length!==length)throw Error('ATTACHMENT_LENGTH_MISMATCH');
      const {createHash}=await import('node:crypto');
      if(createHash('sha256').update(bytes).digest('hex')!==attachment.sha256)
       throw Error('ATTACHMENT_HASH_MISMATCH');
      return bytes;
    });
  }

  // Output file is kept off WS and sent only to the existing private R2-backed
  // Worker with an ECDSA proof binding job, device, filename and SHA-256.
  async uploadArtifact(jobId,file,leaseGeneration,{provisional=false}={}){
    if(!/^[0-9a-f-]{36}$/i.test(jobId)||!/^[a-f0-9]{64}$/.test(file.sha256))
      throw Error('ARTIFACT_METADATA_INVALID');
    return this.withSession(async()=>{
      await this.ensureSession();
      const meta={name:file.name,size:file.size,sha256:file.sha256,leaseGeneration,...(provisional?{provisional:true}:{})};
      const signed=signAgentRequest(this.identity.privateKeyPem,'upload-artifact',this.identity.deviceId,jobId,meta);
      const response=await this.fetch(this.base+'/api/ai/agent/jobs/'+jobId+'/artifacts',{
        method:'POST',
        headers:{'content-type':'application/octet-stream',
          'x-linsumi-artifact':encodeURIComponent(JSON.stringify({...signed,sessionToken:this.sessionToken,meta}))},
        body:file.bytes,signal:AbortSignal.timeout(90000)
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok){
        const error=new Error(data.error||'ARTIFACT_HTTP_'+response.status);
        error.status=response.status;error.code=data.error;throw error;
      }
      return data;
    });
  }

  async agentPost(jobId, operation, payload) {
    await this.ensureSession();
    return this.withSession(async () => {
      const signed = signAgentRequest(this.identity.privateKeyPem, operation, this.identity.deviceId, jobId);
      return this.post(`/api/ai/agent/jobs/${jobId}/${operation}`, {
        ...signed,
        sessionToken: this.sessionToken,
        ...payload,
      });
    });
  }

  async updateCheck({ channel, currentVersion, currentPackVersion = '0.0.0' }) {
    await this.ensureSession();
    return this.withSession(async () => {
      const payload = { channel, currentVersion, currentPackVersion };
      const signed = signAgentRequest(this.identity.privateKeyPem, 'update-check', this.identity.deviceId, '', payload);
      return this.post('/api/ai/agent/update/check', {
        ...signed,
        sessionToken: this.sessionToken,
        channel,
        currentVersion,
        currentPackVersion,
      });
    });
  }

  async updateOutcome({releaseId,status,currentVersion,lastErrorCode=null}){
    await this.ensureSession();
    return this.withSession(async()=>{
      const payload={releaseId,status,currentVersion,lastErrorCode};
      const signed=signAgentRequest(this.identity.privateKeyPem,'update-outcome',this.identity.deviceId,'',payload);
      return this.post('/api/ai/agent/update/outcome',{
        ...signed,sessionToken:this.sessionToken,...payload
      });
    });
  }

  async reportHealth(report) {
    await this.ensureSession();
    return this.withSession(async () => {
      const signed = signAgentRequest(this.identity.privateKeyPem, 'health', this.identity.deviceId, '', { report });
      return this.post('/api/ai/agent/health', {
        ...signed,
        sessionToken: this.sessionToken,
        report,
      });
    });
  }

  async withSession(send) {
    try { return await send(); } catch (error) {
      // The rejected request was not executed; a fresh proof and session make one retry safe.
      if (![401, 403].includes(error.status) || error.code !== 'invalid_session') throw error;
      this.sessionToken = null;
      this.expiresAt = 0;
      await this.ensureSession();
      return send();
    }
  }
}