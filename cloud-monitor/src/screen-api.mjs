import {UUID,randomHex,verifyDeviceRequest} from './monitor-security.mjs';
import {hubCall} from './ai-websocket-api.mjs';
const hub=(env,id)=>env.SCREEN_HUB.get(env.SCREEN_HUB.idFromName(id));
async function relayScreen(env,deviceId,message){
  if(!env.AI_CONNECTION_HUB)return;
  await hubCall(env,deviceId,'/screen-relay',message).catch(()=>{});
}
export async function routeScreenRequest({request,env,path,readBody,getSession,json,now}){
 if(!path.startsWith('/api/screen/'))return null;
  if(env.LINSUMI_ENABLE_SCREEN_LIVE!=='1')return json({error:'screen_temporarily_disabled'},503);
 if(!env.SCREEN_HUB)return json({error:'screen_not_configured'},503);
 if(path==='/api/screen/lease'&&request.method==='POST'){
  const b=await readBody(request);
  if(!b||Object.keys(b).sort().join(',')!=='eventTime,provisionDeviceId,requestId,signature')return json({error:'invalid_device_request'},400);
  const d=await verifyDeviceRequest(env,b,'screen-lease',now());if(!d)return json({error:'invalid_device_proof'},403);
  const token=randomHex(32);
  const grant=await hub(env,d.id).fetch(new Request('https://hub/grant',{method:'POST',body:JSON.stringify({token,identity:d.provisionDeviceId+':'+d.credential_generation})}));
  if(!grant.ok)return json({error:'screen_temporarily_unavailable'},503);
  const lease=await grant.json();return json({deviceId:d.id,token,expiresAt:lease.expiresAt},201);
 }
 const agent=/^\/api\/screen\/agent\/(demand|frame|status)$/.exec(path);
 if(agent){
  const id=new URL(request.url).searchParams.get('deviceId');if(!UUID.test(id))return json({error:'invalid_device'},400);
  if((agent[1]==='demand'&&request.method!=='GET')||(agent[1]!=='demand'&&request.method!=='POST'))return json({error:'method_not_allowed'},405);
  const headers=new Headers();for(const name of ['authorization','content-type','content-length','x-frame-sequence'])if(request.headers.has(name))headers.set(name,request.headers.get(name));
  const forwarded=new Request('https://hub/agent/'+agent[1],{method:request.method,headers,...(request.method==='POST'?{body:request.body,duplex:'half'}:{})});
  return hub(env,id).fetch(forwarded);
 }
 const viewer=/^\/api\/screen\/([0-9a-f-]+)\/(status|frame|play|stop)$/.exec(path);
 if(viewer){
  const post=viewer[2]==='play'||viewer[2]==='stop';if(request.method!==(post?'POST':'GET'))return json({error:'method_not_allowed'},405);
  const user=await getSession(env,request);if(!user)return json({error:'unauthorized'},401);
  if(user.must_change_password||user.must_change_username)return json({error:'credentials_change_required'},403);
  if(!UUID.test(viewer[1]))return json({error:'invalid_device'},400);
  const d=await env.DB.prepare('SELECT provision_device_id,credential_generation FROM monitor_devices WHERE id=? AND owner_user_id=? AND disabled_at IS NULL').bind(viewer[1],user.id).first();
  if(!d)return json({error:'not_found'},404);
  const headers={'x-monitor-identity':d.provision_device_id+':'+d.credential_generation};
  if(request.headers.has('x-monitor-viewer'))headers['x-monitor-viewer']=request.headers.get('x-monitor-viewer');
  const body=post?await readBody(request):null;
  if(post&&(!body||Object.keys(body).join(',')!=='viewerId'||!UUID.test(body.viewerId)))return json({error:'invalid_viewer'},400);
  const response=await hub(env,viewer[1]).fetch(new Request('https://hub/viewer/'+viewer[2],{method:request.method,headers,...(post?{body:JSON.stringify(body)}:{})}));
  if(post&&response.ok)await relayScreen(env,viewer[1],{type:viewer[2]==='play'?'screen.start':'screen.stop',sessionId:body.viewerId,viewerId:body.viewerId});
  return response;
 }
 return json({error:'not_found'},404);
}
