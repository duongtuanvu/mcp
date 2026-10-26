// Signed metadata ingestion and owner-scoped read models. No remote action endpoints.
import {verifyClaimProof} from './device-api.mjs';
import {activityMessage,activityLiveMessage,validLiveMetadata,CLIENT_KINDS} from './activity-protocol.mjs';
const ID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RETAIN_SECONDS=7*86400, CLOCK_SKEW_SECONDS=300, MAX_PER_MINUTE=120;
export const ONLINE_SECONDS=45;
const encoder=new TextEncoder();
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const changes=x=>Number(x?.meta?.changes||0);
function validBody(b){
  if([2,3].includes(b?.protocolVersion))return validLiveMetadata(b)&&typeof b.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(b.signature);
  return b&&typeof b==='object'&&!Array.isArray(b)&&
    Object.keys(b).sort().join(',')==='durationMs,eventId,eventTime,outcome,provisionDeviceId,signature,toolName'&&
    ID_RE.test(b.provisionDeviceId)&&ID_RE.test(b.eventId)&&Number.isSafeInteger(b.eventTime)&&
    typeof b.toolName==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(b.toolName)&&['ok','error'].includes(b.outcome)&&
    Number.isSafeInteger(b.durationMs)&&b.durationMs>=0&&b.durationMs<=300000&&
    typeof b.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(b.signature);
}
async function updateLive(env,b,device,t){
  // Each write is idempotent. A late start must never overwrite a completed call.
  // Guard the current provisioning identity again, including after a reinstall.
  if(b.eventType==='heartbeat'){
    if(b.activeCallIds.length){
      const placeholders=b.activeCallIds.map(()=>'?').join(',');
      await env.DB.prepare('UPDATE device_activity_calls SET last_seen_at=MAX(last_seen_at,?) '+
        'WHERE device_id=? AND provision_device_id=? AND outcome=\'running\' AND call_id IN ('+placeholders+') '+
        'AND EXISTS(SELECT 1 FROM monitor_devices WHERE id=? AND provision_device_id=? AND disabled_at IS NULL)')
        .bind(t,device.id,b.provisionDeviceId,...b.activeCallIds,device.id,b.provisionDeviceId).run();
    }
  }else{
    const started=b.eventType==='started'?b.eventTime:b.eventTime-Math.floor(b.durationMs/1000);
    await env.DB.prepare(
      'INSERT INTO device_activity_calls (device_id,call_id,owner_user_id,provision_device_id,client_kind,session_tag,tool_name,started_at,last_seen_at,outcome,duration_ms,finished_at,action_context) '+
      'SELECT id,?,owner_user_id,?,?,?,?,?,?,?,?,?,? FROM monitor_devices WHERE id=? AND provision_device_id=? AND disabled_at IS NULL '+
      'ON CONFLICT(device_id,call_id) DO UPDATE SET '+
      'started_at=MIN(device_activity_calls.started_at,excluded.started_at),'+
      'last_seen_at=MAX(device_activity_calls.last_seen_at,excluded.last_seen_at),'+
      'outcome=CASE WHEN device_activity_calls.outcome=\'running\' THEN excluded.outcome ELSE device_activity_calls.outcome END,'+
      'duration_ms=CASE WHEN device_activity_calls.outcome=\'running\' THEN excluded.duration_ms ELSE device_activity_calls.duration_ms END,'+
      'finished_at=COALESCE(device_activity_calls.finished_at,excluded.finished_at),'+
      "action_context=CASE WHEN device_activity_calls.outcome='running' THEN COALESCE(excluded.action_context,device_activity_calls.action_context) ELSE device_activity_calls.action_context END"
    ).bind(b.callId,b.provisionDeviceId,b.clientKind,b.sessionTag,b.toolName,started,t,b.outcome,b.durationMs,
      b.eventType==='completed'?b.eventTime:null,b.context?JSON.stringify(b.context):null,device.id,b.provisionDeviceId).run();
  }
  await env.DB.prepare('INSERT INTO device_monitor_presence(device_id,owner_user_id,provision_device_id,received_at) '+
    'SELECT id,owner_user_id,provision_device_id,? FROM monitor_devices WHERE id=? AND provision_device_id=? AND disabled_at IS NULL '+
    'ON CONFLICT(device_id) DO UPDATE SET owner_user_id=excluded.owner_user_id,provision_device_id=excluded.provision_device_id,received_at=MAX(device_monitor_presence.received_at,excluded.received_at)')
    .bind(t,device.id,b.provisionDeviceId).run();
  await env.DB.prepare('UPDATE monitor_devices SET online_at=MAX(COALESCE(online_at,0),?) WHERE id=? AND provision_device_id=? AND disabled_at IS NULL')
    .bind(t,device.id,b.provisionDeviceId).run();
}
export async function routeActivityRequest({request,env,path,readBody,getSession,json,now}){
  const method=request.method,url=new URL(request.url);
  if(path==='/api/activity/events'&&method==='POST'){
    if(!env.PROVISION_DB)return json({error:'registry_unavailable'},503);
    const b=await readBody(request),t=now();
    if(!validBody(b))return json({error:'invalid_event_metadata'},400);
    if(Math.abs(t-b.eventTime)>CLOCK_SKEW_SECONDS)return json({error:'event_clock_skew'},400);
    const device=await env.DB.prepare('SELECT id,owner_user_id,public_key_jwk,key_fingerprint FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL').bind(b.provisionDeviceId).first();
    if(!device)return json({error:'device_not_linked'},403);
    let pinned;try{pinned=JSON.parse(device.public_key_jwk)}catch{return json({error:'invalid_pinned_key'},403)}
    const registration=await env.PROVISION_DB.prepare('SELECT public_key,key_hash,phase FROM device_registrations WHERE device_id=?').bind(b.provisionDeviceId).first();
    let registered;try{registered=JSON.parse(registration?.public_key||'null')}catch{}
    if(!registered||registration.phase!=='ready'||!pinned||pinned.kty!=='EC'||pinned.crv!=='P-256'||
       pinned.x!==registered.x||pinned.y!==registered.y||device.key_fingerprint!==await sha(pinned.x+'.'+pinned.y)||
       registration.key_hash!==await sha(JSON.stringify([pinned.x,pinned.y])))return json({error:'device_attestation_failed'},403);
    const live=[2,3].includes(b.protocolVersion),heartbeat=live&&b.eventType==='heartbeat';
    if(!await verifyClaimProof(pinned,b.signature,live?activityLiveMessage(b):activityMessage(b)))return json({error:'invalid_device_signature'},403);
    const descriptive=b.protocolVersion===3;
    const columns=live?',protocol_version,event_type,call_id,client_kind,session_tag'+(descriptive?',action_context':''):'';
    const extra=live?',?,?,?,?,?'+(descriptive?',?':''):'';
    const args=[b.eventId,device.owner_user_id,b.eventTime,t,heartbeat?'gateway_heartbeat':b.toolName,
      heartbeat||b.outcome==='running'?'ok':b.outcome,heartbeat?0:b.durationMs];
    if(live)args.push(b.protocolVersion,b.eventType,b.callId||null,b.clientKind||null,b.sessionTag||null);
    if(descriptive)args.push(b.context?JSON.stringify(b.context):null);
    args.push(device.id,b.provisionDeviceId,device.owner_user_id,t-60,MAX_PER_MINUTE);
    const result=await env.DB.prepare('INSERT OR IGNORE INTO device_activity_events '+
      '(device_id,event_id,owner_user_id,event_time,received_at,tool_name,outcome,duration_ms'+columns+') '+
      'SELECT id,?,?,?,?,?,?,?'+extra+' FROM monitor_devices '+
      'WHERE id=? AND provision_device_id=? AND owner_user_id=? AND disabled_at IS NULL '+
      'AND (SELECT COUNT(*) FROM device_activity_events WHERE device_id=monitor_devices.id AND received_at>=?)<?').bind(...args).run();
    if(changes(result)!==1){
      const current=await env.DB.prepare('SELECT COUNT(*) AS n FROM device_activity_events WHERE device_id=? AND received_at>=?').bind(device.id,t-60).first();
      return Number(current?.n||0)>=MAX_PER_MINUTE?json({error:'event_rate_limited'},429):json({error:'duplicate_or_revoked_event'},409);
    }
    if(live){await updateLive(env,b,device,t);await env.DB.prepare('DELETE FROM device_activity_calls WHERE last_seen_at<?').bind(t-RETAIN_SECONDS).run();}
    // v1 installations without the new migration remain able to publish v1 events.
    await env.DB.prepare('DELETE FROM device_activity_events WHERE received_at<?').bind(t-RETAIN_SECONDS).run();
    return json({accepted:true},201);
  }
  if((path==='/api/activity/events'||path==='/api/activity/live')&&method==='GET'){
    const user=await getSession(env,request);
    if(!user)return json({error:'unauthorized'},401);
    if(user.must_change_password)return json({error:'password_change_required'},403);
    const t=now();
    if(path==='/api/activity/live'){
      const devices=await env.DB.prepare('SELECT d.id,d.display_name,p.received_at AS last_seen_at FROM monitor_devices d '+
        'LEFT JOIN device_monitor_presence p ON p.device_id=d.id AND p.owner_user_id=d.owner_user_id AND p.provision_device_id=d.provision_device_id '+
        'WHERE d.owner_user_id=? AND d.disabled_at IS NULL ORDER BY d.created_at DESC').bind(user.id).all();
      const calls=await env.DB.prepare('SELECT c.call_id,c.device_id,d.display_name,c.client_kind,c.session_tag,c.tool_name,c.started_at,c.last_seen_at,c.outcome,c.action_context '+
        'FROM device_activity_calls c JOIN monitor_devices d ON d.id=c.device_id '+
        'WHERE c.owner_user_id=? AND d.owner_user_id=? AND d.disabled_at IS NULL AND c.provision_device_id=d.provision_device_id '+
        'AND c.outcome=\'running\' AND c.last_seen_at>=? ORDER BY c.started_at DESC LIMIT 100').bind(user.id,user.id,t-300).all();
      return json({serverTime:t,onlineSeconds:ONLINE_SECONDS,devices:(devices.results||[]).map(d=>({...d,online:d.last_seen_at!==null&&d.last_seen_at>=t-ONLINE_SECONDS})),
        calls:(calls.results||[]).map(c=>({...c,state:c.last_seen_at>=t-ONLINE_SECONDS?'running':'stale'}))});
    }
    const rawLimit=url.searchParams.get('limit');
    if(rawLimit!==null&&!/^[1-9][0-9]{0,2}$/.test(rawLimit))return json({error:'invalid_limit'},400);
    const limit=Math.min(Number(rawLimit||30),50),deviceId=url.searchParams.get('deviceId'),clientKind=url.searchParams.get('clientKind');
    if(deviceId!==null&&!ID_RE.test(deviceId))return json({error:'invalid_device_id'},400);
    if(clientKind!==null&&!CLIENT_KINDS.includes(clientKind))return json({error:'invalid_client_kind'},400);
    const query='SELECT e.event_id,e.device_id,d.display_name,e.event_time,e.tool_name,e.outcome,e.duration_ms,e.event_type,e.call_id,e.client_kind,e.session_tag,e.action_context '+
      'FROM device_activity_events e JOIN monitor_devices d ON e.device_id=d.id '+
      'WHERE e.owner_user_id=? AND d.owner_user_id=? AND d.disabled_at IS NULL AND e.received_at>=? '+
      'AND e.event_type<>\'heartbeat\' '+(deviceId?'AND e.device_id=? ':'')+(clientKind?'AND e.client_kind=? ':'')+
      'ORDER BY e.received_at DESC,e.event_time DESC,CASE e.event_type WHEN \'completed\' THEN 1 ELSE 0 END DESC,e.event_id DESC LIMIT ?';
    const args=[user.id,user.id,t-RETAIN_SECONDS];if(deviceId)args.push(deviceId);if(clientKind)args.push(clientKind);args.push(limit);
    const rows=await env.DB.prepare(query).bind(...args).all();
    return json({events:rows.results||[],retentionDays:7});
  }
  return null;
}
export async function pruneExpiredActivity(env,t){
  if(!env.DB)return 0;
  const result=await env.DB.prepare('DELETE FROM device_activity_events WHERE received_at<?').bind(t-RETAIN_SECONDS).run();
  await env.DB.prepare('DELETE FROM device_activity_calls WHERE last_seen_at<?').bind(t-RETAIN_SECONDS).run();
  return changes(result);
}
