// Latest frame only, held in RAM. Never persist screenshots to D1/DO storage.
export class ScreenHub {
 constructor(){this.lease=null;this.identity=null;this.frame=null;this.frameAt=0;this.lastSeen=0;this.demandUntil=0;this.status='offline';this.sequence=-1}
 now(){return Math.floor(Date.now()/1000)}
 async fetch(request){
  const url=new URL(request.url),t=this.now(),path=url.pathname;
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
  if(path==='/grant'&&request.method==='POST'){
   const b=await request.json();
   if(this.identity!==b.identity){this.frame=null;this.frameAt=0;this.demandUntil=0;this.status='ready'}
   this.identity=b.identity;this.lease={token:b.token,expiresAt:t+45};this.lastSeen=t;this.sequence=-1;
   return json({expiresAt:t+45});
  }
  if(path.startsWith('/viewer/')){
   const identity=request.headers.get('x-monitor-identity');
   if(identity!==this.identity){this.frame=null;this.frameAt=0;this.lease=null;this.identity=identity;this.status='offline'}
   this.demandUntil=t+10;
   const online=this.lastSeen>=t-8&&this.lease?.expiresAt>=t;
   if(path==='/viewer/status')return json({state:this.status==='paused'?'paused':online?this.status:'offline',lastSeenAt:this.lastSeen||null,frameAt:this.frameAt||null});
   if(path==='/viewer/frame'){
    if(!online||this.status!=='sharing'||!this.frame||this.frameAt<t-5)return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
    return new Response(this.frame.slice(0),{headers:{'content-type':'image/jpeg','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-at':String(this.frameAt)}});
   }
   return json({error:'not_found'},404);
  }
  const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!this.lease||this.lease.expiresAt<t||token!==this.lease.token)return json({error:'screen_lease_expired'},401);
  if(path==='/agent/demand'&&request.method==='GET'){this.lastSeen=t;return json({viewing:this.demandUntil>=t,intervalMs:1000})}
  if(path==='/agent/status'&&request.method==='POST'){
   const b=await request.json();if(!['ready','paused','locked','unavailable'].includes(b.state))return json({error:'invalid_state'},400);
   this.status=b.state;this.lastSeen=t;this.frame=null;this.frameAt=0;return json({ok:true,viewing:this.demandUntil>=t});
  }
  if(path==='/agent/frame'&&request.method==='POST'){
   const seq=Number(request.headers.get('x-frame-sequence'));
   if(!Number.isSafeInteger(seq)||seq<=this.sequence)return json({error:'stale_frame'},409);
   if(Number(request.headers.get('content-length')||0)>384*1024)return json({error:'frame_too_large'},413);
   const reader=request.body?.getReader();if(!reader)return json({error:'empty_frame'},400);
   const chunks=[];let size=0;
   while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>384*1024){await reader.cancel();return json({error:'frame_too_large'},413)}chunks.push(part.value)}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   if(size<32||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[size-2]!==255||bytes[size-1]!==217)return json({error:'invalid_jpeg'},400);
   if(this.demandUntil<t){this.frame=null;return json({accepted:false,viewing:false})}
   this.sequence=seq;this.frame=bytes.buffer;this.frameAt=t;this.lastSeen=t;this.status='sharing';
   return json({accepted:true,viewing:true});
  }
  return json({error:'not_found'},404);
 }
}
