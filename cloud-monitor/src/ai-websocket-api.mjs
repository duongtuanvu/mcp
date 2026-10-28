// Cloudflare WS gateway: authenticated agent ticket + owner-scoped browser viewer.
import { verifyAiAgentBody, verifySessionToken } from './ai-agent-protocol.mjs';
import { randomHex, sha, UUID } from './monitor-security.mjs';
const js=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
export function deviceHub(env, deviceId) {
  if(!env.AI_CONNECTION_HUB)throw Error('AI_WS_GATEWAY_UNCONFIGURED');
  return env.AI_CONNECTION_HUB.get(env.AI_CONNECTION_HUB.idFromName(deviceId));
}
export async function hubCall(env,deviceId,path,body=null) {
  const hub=deviceHub(env,deviceId);
  return hub.fetch('https://hub.internal'+path,body===null?undefined:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
}
export async function hubOnline(env,deviceId){
  if(!env.AI_CONNECTION_HUB)return false;
  const r=await hubCall(env,deviceId,'/status');
  if(!r.ok)return false;
  return Boolean((await r.json()).online);
}
export async function hubNotify(env,deviceId,event){
  if(!env.AI_CONNECTION_HUB)return;
  await hubCall(env,deviceId,'/broadcast',event);
}
export async function routeAiWebsocketRequest({request,env,path,getSession,json,now}) {
  const url=new URL(request.url),t=now();
  if(path==='/api/ai/agent/ws-ticket' && request.method==='POST'){
    let b;try{b=await request.json();}catch{return json({error:'invalid_json'},400);}
    const proof=await verifyAiAgentBody(env,b,'ws-ticket',t);
    if(!proof)return json({error:'device_auth_failed'},403);
    const sess=await verifySessionToken(env,b,t);
    if(!sess||sess.device_id!==proof.device.id)return json({error:'invalid_session'},403);
    if(!env.AI_CONNECTION_HUB)return json({error:'gateway_unconfigured'},503);
    const ticket=randomHex(32);
    await env.DB.prepare('INSERT INTO ai_ws_tickets(token_hash,device_id,expires_at) VALUES(?,?,?)')
      .bind(await sha(ticket),proof.device.id,t+30).run();
    return json({ticket,expiresAt:t+30},201);
  }
  if(path==='/api/ai/ws/agent'&&request.method==='GET'){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'upgrade_required'},426);
    const ticket=url.searchParams.get('ticket');
    if(!ticket||!/^[0-9a-f]{64}$/.test(ticket))return json({error:'invalid_ticket'},403);
    const row=await env.DB.prepare(
      'DELETE FROM ai_ws_tickets WHERE token_hash=? AND expires_at>=? RETURNING device_id'
    ).bind(await sha(ticket),t).first();
    if(!row)return json({error:'invalid_ticket'},403);
    const device=await env.DB.prepare('SELECT id FROM monitor_devices WHERE id=? AND disabled_at IS NULL').bind(row.device_id).first();
    if(!device)return json({error:'device_disabled'},403);
    const hub=deviceHub(env,device.id);
    const h=new Headers(request.headers);
    h.set('x-linsumi-role','agent');
    return hub.fetch(new Request('https://hub.internal/connect',{method:'GET',headers:h}));
  }
  if(path==='/api/ai/ws/viewer'&&request.method==='GET'){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'upgrade_required'},426);
    if(request.headers.get('Origin')!==url.origin)return json({error:'invalid_origin'},403);
    const user=await getSession(env,request);
    if(!user)return json({error:'unauthorized'},401);
    const deviceId=url.searchParams.get('deviceId');
    if(!UUID.test(deviceId||''))return json({error:'invalid_device'},400);
    const device=await env.DB.prepare(
      'SELECT id FROM monitor_devices WHERE id=? AND owner_user_id=? AND disabled_at IS NULL'
    ).bind(deviceId,user.id).first();
    if(!device)return json({error:'device_not_owned'},403);
    const h=new Headers(request.headers);
    h.set('x-linsumi-role','viewer');
    return deviceHub(env,deviceId).fetch(new Request('https://hub.internal/connect',{headers:h}));
  }
  return null;
}
