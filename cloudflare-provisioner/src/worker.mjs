// Runs ONLY during device provisioning; no MCP tool traffic passes this Worker.

// Public, no-admin-approval device registration. The installer owns an ECDSA
// P-256 private key; D1 binds its public key to ONE device_id and ONE Tunnel.
// This deliberately authorizes all devices. D1 quotas bound the risk that
// unauthenticated callers exhaust Tunnel/DNS resources.
const REGISTER_MAX_DEVICES=50;
const REGISTER_MAX_IP_DAY=3;
const CHALLENGE_MAX_IP_HOUR=30;
const CHALLENGE_TTL_S=180;
const keyShape=k=>k&&typeof k==='object'&&!Array.isArray(k)&&Object.keys(k).sort().join(',')==='crv,kty,x,y'
  &&k.kty==='EC'&&k.crv==='P-256'
  &&typeof k.x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k.x)
  &&typeof k.y==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k.y);
const keyFingerprint=async publicKey=>hashText(JSON.stringify([publicKey.x,publicKey.y]));
const ipBucket=async (request,env)=>hashText((env.DOMAIN||'')+'|'+(request.headers.get('CF-Connecting-IP')||'unknown'));
const clock=()=>Math.floor(Date.now()/1000);
const validPort=port=>Number.isInteger(port)&&port>=1024&&port<=49151;
function decode64url(text){
  if(typeof text!=='string'||!/^[A-Za-z0-9_-]+$/.test(text)||text.length>300)return null;
  const raw=atob(text.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-text.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function verifySignature(publicKey,signature,message){
  try{
    const bytes=decode64url(signature);
    if(!bytes||bytes.length!==64)return false;
    const key=await crypto.subtle.importKey('jwk',{...publicKey,ext:true}, {name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    return await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes,enc.encode(message));
  }catch{return false;}
}
function challengeMessage(deviceId,port,challengeId,nonce){
  return ['mcp-v2-register-v1',deviceId,String(port),challengeId,nonce].join('\n')+'\n';
}
async function createChallenge(env,request,body){
  const {deviceId,publicKey}=body||{};
  if(!idRe.test(deviceId)||!keyShape(publicKey))
    return respond({error:'invalid_registration'},400);
  const now=clock(),bucket=await ipBucket(request,env);
  const id=crypto.randomUUID();
  const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  const nonceHash=await hashText(nonce),fingerprint=await keyFingerprint(publicKey);
  // Already-bound devices may legitimately re-run Setup many times. Unknown identities
  // have a strict challenge limit; existing identities need a higher retry budget.
  const existing=await env.DB.prepare('SELECT * FROM device_registrations WHERE device_id=?').bind(deviceId).first();
  const perHour=existing?.key_hash===fingerprint?500:CHALLENGE_MAX_IP_HOUR;
  // One atomic SQL statement; prevents concurrent callers from bypassing per-IP hourly bound.
  const added=await env.DB.prepare(
    'INSERT INTO registration_challenges(challenge_id,device_id,key_hash,nonce_hash,ip_bucket,created_at,expires_at) '+
    'SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM registration_challenges WHERE ip_bucket=? AND created_at>?) < ?'
  ).bind(id,deviceId,fingerprint,nonceHash,bucket,now,now+CHALLENGE_TTL_S,bucket,now-3600,perHour).run();
  if(!added.meta?.changes)return respond({error:'challenge_rate_limited',retryable:true},429);
  return respond({challengeId:id,nonce,expiresAt:now+CHALLENGE_TTL_S});
}
async function registerDevice(env,request,body){
  const {deviceId,publicKey,gatewayPort,challengeId,nonce,signature}=body||{};
  if(!idRe.test(deviceId)||!keyShape(publicKey)||!validPort(gatewayPort)||
     typeof challengeId!=='string'||!/^[0-9a-f-]{36}$/i.test(challengeId)||
     typeof nonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(nonce)||
     typeof signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(signature))
    return respond({error:'invalid_registration'},400);
  if(!await verifySignature(publicKey,signature,challengeMessage(deviceId,gatewayPort,challengeId,nonce)))
    return respond({error:'invalid_proof'},403);
  const now=clock(),fingerprint=await keyFingerprint(publicKey);
  const bucket=await ipBucket(request,env);
  const consumed=await env.DB.prepare(
    'UPDATE registration_challenges SET consumed_at=? WHERE challenge_id=? AND device_id=? '+
    'AND key_hash=? AND nonce_hash=? AND consumed_at=0 AND expires_at>=?'
  ).bind(now,challengeId,deviceId,fingerprint,await hashText(nonce),now).run();
  if(!consumed.meta?.changes)return respond({error:'challenge_expired_or_used'},403);
  const day=new Date().toISOString().slice(0,10);
  // Atomic conditional insert + UNIQUE(device_id). Bounded to <=50 devices
  // overall and <=3 newly registered devices per IP/day.
  await env.DB.prepare(
    "INSERT OR IGNORE INTO device_registrations "+
    "(device_id,public_key,key_hash,ip_bucket,registered_day,gateway_port,phase,lease_until,created_at) "+
    "SELECT ?,?,?,?,?,?,'new',0,CURRENT_TIMESTAMP WHERE "+
    "(SELECT COUNT(*) FROM device_registrations) < ? AND "+
    "(SELECT COUNT(*) FROM device_registrations WHERE ip_bucket=? AND registered_day=?) < ?"
  ).bind(deviceId,JSON.stringify(publicKey),fingerprint,bucket,day,gatewayPort,
    REGISTER_MAX_DEVICES,bucket,day,REGISTER_MAX_IP_DAY).run();
  const device=await env.DB.prepare('SELECT * FROM device_registrations WHERE device_id=?').bind(deviceId).first();
  if(!device)return respond({error:'device_quota_reached'},429);
  if(device.key_hash!==fingerprint)return respond({error:'device_identity_mismatch'},403);
  if(device.gateway_port!==gatewayPort)return respond({error:'registered_port_mismatch'},409);
  const lease=await env.DB.prepare(
    "UPDATE device_registrations SET phase='building',lease_until=? WHERE device_id=? "+
    "AND (phase!='building' OR lease_until<?)"
  ).bind(now+180,deviceId,now).run();
  if(!lease.meta?.changes)return respond({error:'already_provisioning',retryable:true},409);
  const host=makeHostname(deviceId,env.DOMAIN);
  let tunnelId=device.tunnel_id;
  try{
    if(!tunnelId){
      const name='mcp-'+deviceId.replaceAll('-','').toLowerCase();
      const found=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel?name='+encodeURIComponent(name)+'&is_deleted=false');
      if(!Array.isArray(found))throw Error('Unexpected tunnel list');
      const matches=found.filter(t=>t.name===name);
      if(matches.length>1)throw Error('Duplicate tunnel names');
      if(matches.length){
        if(matches[0].config_src!=='cloudflare'||typeof matches[0].id!=='string')throw Error('Unexpected tunnel configuration');
        tunnelId=matches[0].id;
      }else{
        const created=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel','POST',{name,config_src:'cloudflare'});
        if(typeof created?.id!=='string')throw Error('Tunnel not created');
        tunnelId=created.id;
      }
      await env.DB.prepare('UPDATE device_registrations SET tunnel_id=?,hostname=? WHERE device_id=? AND tunnel_id IS NULL')
        .bind(tunnelId,host,deviceId).run();
    }
    await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel/'+tunnelId+'/configurations','PUT',{
      config:{ingress:[{hostname:host,service:'http://127.0.0.1:'+gatewayPort},{service:'http_status:404'}]}
    });
    const existing=await cloudflare(env,'/zones/'+env.CF_ZONE_ID+'/dns_records?type=CNAME&name='+encodeURIComponent(host));
    const target=tunnelId+'.cfargotunnel.com';
    if(Array.isArray(existing)&&existing.length){
      if(existing.length!==1||existing[0].content?.toLowerCase()!==target.toLowerCase())throw Error('Subdomain collision');
    }else{
      await cloudflare(env,'/zones/'+env.CF_ZONE_ID+'/dns_records','POST',{
        type:'CNAME',name:host,content:target,proxied:true
      });
    }
    const tunnelToken=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel/'+tunnelId+'/token');
    if(typeof tunnelToken!=='string'||tunnelToken.length<50)throw Error('Tunnel token missing');
    await env.DB.prepare("UPDATE device_registrations SET phase='ready',lease_until=0 WHERE device_id=?")
      .bind(deviceId).run();
    return respond({deviceId,hostname:host,mcpUrl:'https://'+host+'/mcp',
      tunnelId,tunnelToken,gatewayPort,reused:Boolean(device.tunnel_id)});
  }catch(error){
    await env.DB.prepare("UPDATE device_registrations SET phase='error',lease_until=0 WHERE device_id=?")
      .bind(deviceId).run().catch(()=>{});
    console.error('[register]',{deviceId,phase:tunnelId?'configure':'create',error:String(error.message).slice(0,100)});
    return respond({error:'registration_failed',retryable:true},502);
  }
}

// Required: DB (D1), CF_API_TOKEN, CF_ACCOUNT_ID, CF_ZONE_ID, PROVISION_ADMIN_KEY.
const enc=new TextEncoder();
const idRe=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const noStore={'cache-control':'no-store','content-type':'application/json','x-content-type-options':'nosniff'};
const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:noStore});
export async function hashText(value){
  const digest=await crypto.subtle.digest('SHA-256',enc.encode(value));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export function makeHostname(id,domain){
  if(!idRe.test(id)||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain))throw Error('Invalid device or domain');
  return 'pc-'+id.replaceAll('-','').toLowerCase()+'.'+domain.toLowerCase();
}
const randomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
async function cloudflare(env,endpoint,method='GET',body){
  const res=await fetch('https://api.cloudflare.com/client/v4'+endpoint,{
    method,headers:{authorization:'Bearer '+env.CF_API_TOKEN,'content-type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const doc=await res.json().catch(()=>null);
  if(!res.ok||!doc||doc.success===false)throw Error('Cloudflare API error HTTP '+res.status);
  return doc.result;
}
async function createActivation(env,request){
  const supplied=(request.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!env.PROVISION_ADMIN_KEY||supplied.length<32||
    await hashText(supplied)!==await hashText(env.PROVISION_ADMIN_KEY))return respond({error:'unauthorized'},401);
  const code=randomCode();
  await env.DB.prepare('INSERT INTO activation_codes(code_hash,created_at) VALUES(?,CURRENT_TIMESTAMP)')
    .bind(await hashText(code)).run();
  return respond({activationCode:code});
}
async function provision(env,body){
  const {activationCode,deviceId,deviceKey,gatewayPort}=body||{};
  // Old clients without a port remain on the legacy default; new V2 always sends gatewayPort.
  const port=gatewayPort===undefined?31876:gatewayPort;
  if(typeof activationCode!=='string'||!/^[0-9a-f]{64}$/i.test(activationCode)||
     !idRe.test(deviceId)||typeof deviceKey!=='string'||!/^[0-9a-f]{64}$/i.test(deviceKey)||
     !Number.isInteger(port)||port<1024||port>49151)
     return respond({error:'invalid_registration'},400);
  const codeHash=await hashText(activationCode.toLowerCase());
  const keyHash=await hashText(deviceKey.toLowerCase());
  await env.DB.prepare('UPDATE activation_codes SET device_id=?,device_key_hash=?,claimed_at=CURRENT_TIMESTAMP WHERE code_hash=? AND device_id IS NULL')
    .bind(deviceId,keyHash,codeHash).run();
  const registration=await env.DB.prepare('SELECT * FROM activation_codes WHERE code_hash=?').bind(codeHash).first();
  if(!registration||registration.device_id!==deviceId||registration.device_key_hash!==keyHash)
    return respond({error:'activation_invalid_or_claimed'},403);
  const now=Math.floor(Date.now()/1000);
  const lease=await env.DB.prepare("UPDATE activation_codes SET phase='building',lease_until=? WHERE code_hash=? AND (phase!='building' OR lease_until<?)")
    .bind(now+180,codeHash,now).run();
  if(!lease.meta?.changes)return respond({error:'already_provisioning',retryable:true},409);
  const host=makeHostname(deviceId,env.DOMAIN);
  let tunnelId=registration.tunnel_id;
  try{
    if(!tunnelId){
      // Crash-safe retry: Cloudflare may have created the Tunnel just before
      // the D1 update failed. Reuse an exact named Tunnel rather than creating another.
      const name='mcp-'+deviceId.replaceAll('-','').toLowerCase();
      const found=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel?name='+encodeURIComponent(name)+'&is_deleted=false');
      if(!Array.isArray(found))throw Error('Unexpected tunnel list');
      const matches=found.filter(t=>t.name===name);
      if(matches.length>1)throw Error('Duplicate tunnel names require manual review');
      if(matches.length){
        if(matches[0].config_src!=='cloudflare'||typeof matches[0].id!=='string')
          throw Error('Unexpected existing tunnel configuration');
        tunnelId=matches[0].id;
      }else{
        const tunnel=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel','POST',{
          name,config_src:'cloudflare'
        });
        if(typeof tunnel?.id!=='string')throw Error('Tunnel not created');
        tunnelId=tunnel.id;
      }
      await env.DB.prepare('UPDATE activation_codes SET tunnel_id=?,hostname=? WHERE code_hash=? AND tunnel_id IS NULL')
        .bind(tunnelId,host,codeHash).run();
    }
    await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel/'+tunnelId+'/configurations','PUT',{
      config:{ingress:[{hostname:host,service:'http://127.0.0.1:'+port},{service:'http_status:404'}]}
    });
    const existing=await cloudflare(env,'/zones/'+env.CF_ZONE_ID+'/dns_records?type=CNAME&name='+encodeURIComponent(host));
    const target=tunnelId+'.cfargotunnel.com';
    if(Array.isArray(existing)&&existing.length){
      if(existing.length!==1||existing[0].content?.toLowerCase()!==target.toLowerCase())
        throw Error('Subdomain collision');
    }else{
      await cloudflare(env,'/zones/'+env.CF_ZONE_ID+'/dns_records','POST',{
        type:'CNAME',name:host,content:target,proxied:true
      });
    }
    const tunnelToken=await cloudflare(env,'/accounts/'+env.CF_ACCOUNT_ID+'/cfd_tunnel/'+tunnelId+'/token');
    if(typeof tunnelToken!=='string'||tunnelToken.length<50)throw Error('Tunnel token missing');
    await env.DB.prepare("UPDATE activation_codes SET phase='ready',lease_until=0 WHERE code_hash=?")
      .bind(codeHash).run();
    return respond({deviceId,hostname:host,mcpUrl:'https://'+host+'/mcp',tunnelId,tunnelToken,gatewayPort:port});
  }catch(e){
    await env.DB.prepare("UPDATE activation_codes SET phase='error',lease_until=0 WHERE code_hash=?").bind(codeHash).run().catch(()=>{});
    console.error('[provision]',{deviceId,stage:tunnelId?'configure':'create',error:String(e.message).slice(0,100)});
    return respond({error:'provision_failed',retryable:true},502);
  }
}
export default {
  async fetch(request,env){
    try{
      if(!env.DB||!env.CF_API_TOKEN||!env.CF_ACCOUNT_ID||!env.CF_ZONE_ID||!env.DOMAIN)
        return respond({error:'not_configured'},503);
      const route=new URL(request.url).pathname;
      if(request.method==='POST'&&route==='/admin/activation')
        return createActivation(env,request);
      if(request.method==='POST'&&(route==='/api/challenge'||route==='/api/register')){
        const body=await request.text();
        if(enc.encode(body).byteLength>4096)return respond({error:'too_large'},413);
        const payload=JSON.parse(body);
        return route==='/api/challenge'?createChallenge(env,request,payload):registerDevice(env,request,payload);
      }
      if(request.method==='POST'&&route==='/api/provision'){
        const body=await request.text();
        if(enc.encode(body).byteLength>4096)return respond({error:'too_large'},413);
        return provision(env,JSON.parse(body));
      }
      return respond({error:'not_found'},404);
    }catch(e){
      console.error('[provisioner]',String(e.message||e).slice(0,100));
      return respond({error:'invalid_request'},400);
    }
  }
};
