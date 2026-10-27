// On-demand viewer sessions only. Frames remain in RAM, never in durable storage.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export class ScreenHub {
 constructor(){this.lease=null;this.identity=null;this.frame=null;this.frameAt=0;this.lastSeen=0;this.status='offline';this.sequence=-1;this.viewers=new Map();this.stopped=new Map()}
 now(){return Math.floor(Date.now()/1000)}
 clearFrame(){this.frame=null;this.frameAt=0;if(this.status==='sharing')this.status='ready'}
 prune(t=this.now()){
  for(const [id,until] of this.viewers)if(until<=t)this.viewers.delete(id);
  for(const [id,until] of this.stopped)if(until<=t)this.stopped.delete(id);
  if(!this.viewers.size)this.clearFrame();
 }
 setIdentity(identity){if(identity!==this.identity){this.clearFrame();this.lease=null;this.viewers.clear();this.stopped.clear();this.status='offline';this.identity=identity}}
 async fetch(request){
  const url=new URL(request.url),t=this.now(),path=url.pathname;
  this.prune(t);
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
  if(path==='/grant'&&request.method==='POST'){
   const b=await request.json();this.setIdentity(b.identity);this.lease={token:b.token,expiresAt:t+45};this.lastSeen=t;this.sequence=-1;if(this.status==='offline')this.status='ready';
   return json({expiresAt:t+45});
  }
  if(path.startsWith('/viewer/')){
   this.setIdentity(request.headers.get('x-monitor-identity'));
   if(path==='/viewer/play'||path==='/viewer/stop'){
    if(request.method!=='POST')return json({error:'method_not_allowed'},405);
    const b=await request.json();if(!b||Object.keys(b).join(',')!=='viewerId'||!UUID.test(b.viewerId))return json({error:'invalid_viewer'},400);
    if(path==='/viewer/stop'){
     this.viewers.delete(b.viewerId);this.stopped.set(b.viewerId,t+60);while(this.stopped.size>256)this.stopped.delete(this.stopped.keys().next().value);this.prune();
     return json({stopped:true,viewing:this.viewers.size>0});
    }
    if(this.stopped.has(b.viewerId))return json({error:'viewer_stopped'},409);
    if(!this.viewers.has(b.viewerId)&&this.viewers.size>=16)return json({error:'too_many_viewers'},429);
    this.viewers.set(b.viewerId,t+10);return json({viewerId:b.viewerId,expiresAt:t+10},201);
   }
   const viewer=request.headers.get('x-monitor-viewer'),watching=UUID.test(viewer||'')&&this.viewers.has(viewer);
   if(watching)this.viewers.set(viewer,t+10);
   const online=this.lastSeen>=t-8&&this.lease?.expiresAt>=t;
   if(path==='/viewer/status')return json({state:!watching?'stopped':this.status==='paused'?'paused':online?this.status:'offline',lastSeenAt:this.lastSeen||null,frameAt:watching?this.frameAt||null:null});
   if(path==='/viewer/frame'){
    if(!watching||!online||this.status!=='sharing'||!this.frame||this.frameAt<t-5)return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
    return new Response(this.frame.slice(0),{headers:{'content-type':'image/jpeg','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-at':String(this.frameAt)}});
   }
   return json({error:'not_found'},404);
  }
  const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!this.lease||this.lease.expiresAt<t||token!==this.lease.token)return json({error:'screen_lease_expired'},401);
  if(path==='/agent/demand'&&request.method==='GET'){this.lastSeen=t;return json({viewing:this.viewers.size>0,intervalMs:1000})}
  if(path==='/agent/status'&&request.method==='POST'){
   const b=await request.json();if(!['ready','paused','locked','unavailable'].includes(b.state))return json({error:'invalid_state'},400);
   this.status=b.state;this.lastSeen=t;this.clearFrame();return json({ok:true,viewing:this.viewers.size>0});
  }
  if(path==='/agent/frame'&&request.method==='POST'){
   const seq=Number(request.headers.get('x-frame-sequence'));
   if(!Number.isSafeInteger(seq)||seq<=this.sequence)return json({error:'stale_frame'},409);
   if(Number(request.headers.get('content-length')||0)>384*1024)return json({error:'frame_too_large'},413);
   const reader=request.body?.getReader();if(!reader)return json({error:'empty_frame'},400);
   const chunks=[];let size=0;while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>384*1024){await reader.cancel();return json({error:'frame_too_large'},413)}chunks.push(part.value)}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   if(size<32||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[size-2]!==255||bytes[size-1]!==217)return json({error:'invalid_jpeg'},400);
   if(!this.lease||this.lease.expiresAt<this.now()||token!==this.lease.token)return json({error:'screen_lease_expired'},401);
   this.prune();if(!this.viewers.size){this.clearFrame();return json({accepted:false,viewing:false})}
   this.sequence=seq;this.frame=bytes.buffer;this.frameAt=this.now();this.lastSeen=this.frameAt;this.status='sharing';return json({accepted:true,viewing:true});
  }
  return json({error:'not_found'},404);
 }
}
