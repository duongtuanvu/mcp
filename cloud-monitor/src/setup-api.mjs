import {PASSWORD_ITERATIONS} from './auth-policy.mjs';
import {UUID,randomHex,sha,changed,fixedEqual,encryptSecret,decryptSecret,attested} from './monitor-security.mjs';
const usernameRE=/^[a-z][a-z0-9_-]{4,39}$/;
const safeUrl=(url,id)=>url==='https://pc-'+id.replaceAll('-','').toLowerCase()+'.linhsumi.io.vn/mcp';
export async function routeSetupRequest({request,env,path,readBody,getSession,hashPassword,json,now,cookie}){
 const method=request.method,t=now();
 if(path==='/api/setup/enroll'&&method==='POST'){
  if(!env.MONITOR_VAULT_KEY)return json({error:'monitor_not_configured'},503);
  const b=await readBody(request);
  if(!b||Object.keys(b).sort().join(',')!=='accessKey,claimCode,displayName,mcpToken,mcpUrl'||
     !/^[a-f0-9]{32}$/.test(b.claimCode)||typeof b.accessKey!=='string'||!/^[a-f0-9]{64}$/.test(b.accessKey)||
     typeof b.displayName!=='string'||!b.displayName.trim()||b.displayName.length>64||
     typeof b.mcpToken!=='string'||!/^[A-Za-z0-9_-]{43,128}$/.test(b.mcpToken))return json({error:'invalid_enrollment'},400);
  const claim=await env.DB.prepare('SELECT id,provision_device_id,public_key_jwk,key_fingerprint FROM device_claims WHERE code_hash=? AND consumed_at IS NULL AND expires_at>=?').bind(await sha(b.claimCode),t).first();
  if(!claim)return json({error:'claim_expired_or_used'},409);
  if(!safeUrl(b.mcpUrl,claim.provision_device_id))return json({error:'invalid_mcp_url'},400);
  let key;try{key=JSON.parse(claim.public_key_jwk)}catch{return json({error:'invalid_claim'},403)}
  if(!await attested(env,claim.provision_device_id,key))return json({error:'device_not_attested'},403);
  const existing=await env.DB.prepare('SELECT id,owner_user_id FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL').bind(claim.provision_device_id).first();
  const accessHash=await sha('monitor-setup-access-v1|'+b.accessKey),nonce=crypto.randomUUID();
  let userId,deviceId,username,recoveryCode=null;
  const tokenCipher=await encryptSecret(env,existing?.id||claim.id,b.mcpToken);
  if(existing){
   const enrollment=await env.DB.prepare('SELECT access_hash,owner_user_id FROM device_setup_enrollments WHERE provision_device_id=? AND device_id=?').bind(claim.provision_device_id,existing.id).first();
   if(!enrollment||!fixedEqual(enrollment.access_hash,accessHash)||enrollment.owner_user_id!==existing.owner_user_id)return json({error:'existing_account_requires_login'},403);
   userId=existing.owner_user_id;deviceId=existing.id;
   const results=await env.DB.batch([
    env.DB.prepare('UPDATE device_claims SET consumed_at=?,consume_nonce=? WHERE id=? AND consumed_at IS NULL AND expires_at>=?').bind(t,nonce,claim.id,t),
    env.DB.prepare('UPDATE monitor_connections SET mcp_url=?,token_cipher=?,updated_at=? WHERE device_id=? AND owner_user_id=? AND EXISTS(SELECT 1 FROM device_claims WHERE id=? AND consume_nonce=?)').bind(b.mcpUrl,tokenCipher,t,deviceId,userId,claim.id,nonce)
   ]);
   if(!results.every(changed))return json({error:'enrollment_race_retry'},409);
   username=(await env.DB.prepare('SELECT username FROM users WHERE id=?').bind(userId).first())?.username;
  }else{
   userId=crypto.randomUUID();deviceId=claim.id;username='ls-'+randomHex(7);
   const salt=randomHex(16),passwordHash=await hashPassword(randomHex(32),salt),recovery=randomHex(24);
   recoveryCode=recovery;
   const results=await env.DB.batch([
    env.DB.prepare('UPDATE device_claims SET consumed_at=?,consume_nonce=? WHERE id=? AND consumed_at IS NULL AND expires_at>=?').bind(t,nonce,claim.id,t),
    env.DB.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,must_change_username,created_at,updated_at) SELECT ?,?,?,?,?,1,1,?,? FROM device_claims WHERE id=? AND consume_nonce=?').bind(userId,username,salt,passwordHash,PASSWORD_ITERATIONS,t,t,claim.id,nonce),
    env.DB.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) SELECT ?,?,?,provision_device_id,public_key_jwk,key_fingerprint,?,? FROM device_claims WHERE id=? AND consume_nonce=? AND EXISTS(SELECT 1 FROM users WHERE id=?)').bind(deviceId,userId,b.displayName.trim(),t,t,claim.id,nonce,userId),
    env.DB.prepare('INSERT INTO device_setup_enrollments(provision_device_id,device_id,owner_user_id,access_hash,created_at) SELECT provision_device_id,id,owner_user_id,?,? FROM monitor_devices WHERE id=? AND owner_user_id=?').bind(accessHash,t,deviceId,userId),
    env.DB.prepare('INSERT INTO monitor_connections(device_id,owner_user_id,mcp_url,token_cipher,updated_at) SELECT id,owner_user_id,?,?,? FROM monitor_devices WHERE id=? AND owner_user_id=?').bind(b.mcpUrl,tokenCipher,t,deviceId,userId),
    env.DB.prepare('INSERT INTO account_recovery(user_id,code_hash,rotated_at,rotation_nonce) SELECT id,?,?,? FROM users WHERE id=?').bind(await sha('linsumi-monitor-recovery-v1|'+recovery),t,crypto.randomUUID(),userId)
   ]);
   if(!results.every(changed))return json({error:'enrollment_race_retry'},409);
  }
  const ticket=randomHex(32);
  await env.DB.prepare('INSERT INTO setup_login_tickets(id_hash,owner_user_id,device_id,expires_at,created_at) VALUES(?,?,?,?,?)').bind(await sha(ticket),userId,deviceId,t+180,t).run();
  await env.DB.prepare('DELETE FROM setup_login_tickets WHERE expires_at<?').bind(t-600).run();
  return json({username,deviceId,ticket,expiresAt:t+180,...(recoveryCode?{recoveryCode}:{})},201);
 }
 if(path==='/api/setup/session'&&method==='POST'){
  const b=await readBody(request);if(!b||Object.keys(b).join(',')!=='ticket'||!/^[a-f0-9]{64}$/.test(b.ticket))return json({error:'invalid_setup_ticket'},400);
  const ticketHash=await sha(b.ticket),ticket=await env.DB.prepare('SELECT owner_user_id FROM setup_login_tickets WHERE id_hash=? AND used_nonce IS NULL AND expires_at>=?').bind(ticketHash,t).first();
  if(!ticket)return json({error:'setup_ticket_expired_or_used'},401);
   const secondFactor=await env.DB.prepare('SELECT enabled_at FROM account_totp WHERE user_id=? AND enabled_at IS NOT NULL').bind(ticket.owner_user_id).first();
   if(secondFactor)return json({error:'two_factor_login_required'},403);
  const current=await getSession(env,request);if(current&&current.id!==ticket.owner_user_id)return json({error:'another_account_signed_in'},409);
  const nonce=crypto.randomUUID(),token=randomHex(32),hash=await sha(token);
  const results=await env.DB.batch([
   env.DB.prepare('UPDATE setup_login_tickets SET used_nonce=? WHERE id_hash=? AND used_nonce IS NULL AND expires_at>=?').bind(nonce,ticketHash,t),
   env.DB.prepare("INSERT INTO sessions(id_hash,user_id,created_at,expires_at,scope) SELECT ?,u.id,?,?,CASE WHEN u.must_change_username=1 THEN 'setup' ELSE 'account' END FROM users u JOIN setup_login_tickets s ON s.owner_user_id=u.id WHERE s.id_hash=? AND s.used_nonce=? AND s.expires_at>=?").bind(hash,t,t+7*86400,ticketHash,nonce,t)
  ]);
  if(!results.every(changed))return json({error:'setup_ticket_expired_or_used'},401);
  return json({ok:true},200,{'set-cookie':cookie(token,7*86400)});
 }
 if(path==='/api/setup/credentials'&&method==='POST'){
  const user=await getSession(env,request);if(!user)return json({error:'unauthorized'},401);
  if(!user.must_change_username)return json({error:'initial_setup_only'},403);
  const b=await readBody(request),name=typeof b?.username==='string'?b.username.trim().toLowerCase():'';
  if(!usernameRE.test(name)||name===user.username||typeof b?.password!=='string'||b.password.length<18||b.password.length>128)return json({error:'invalid_new_credentials'},400);
  if(String(env.MONITOR_ADMIN_USERNAMES||'').split(',').map(n=>n.trim().toLowerCase()).includes(name))return json({error:'reserved_username'},403);
  if(await env.DB.prepare('SELECT id FROM users WHERE username=?').bind(name).first())return json({error:'username_exists'},409);
  const salt=randomHex(16),pwHash=await hashPassword(b.password,salt),nonce=crypto.randomUUID(),token=randomHex(32);
  let results;
  try{results=await env.DB.batch([
   env.DB.prepare("UPDATE users SET username=?,password_salt=?,password_hash=?,password_iterations=?,must_change_password=0,must_change_username=0,credential_nonce=?,updated_at=? WHERE id=? AND must_change_username=1 AND EXISTS(SELECT 1 FROM sessions WHERE id_hash=? AND user_id=users.id AND revoked_at IS NULL)").bind(name,salt,pwHash,PASSWORD_ITERATIONS,nonce,t,user.id,user.id_hash),
   env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND credential_nonce=?)').bind(t,user.id,user.id,nonce),
   env.DB.prepare("INSERT INTO sessions(id_hash,user_id,created_at,expires_at,scope) SELECT ?,id,?,?,'account' FROM users WHERE id=? AND credential_nonce=?").bind(await sha(token),t,t+7*86400,user.id,nonce)
  ])}catch(e){if(/UNIQUE constraint failed: users.username/i.test(String(e.message)))return json({error:'username_exists'},409);throw e}
  if(!changed(results[0])||!changed(results[2]))return json({error:'credentials_already_changed'},409);
  return json({username:name,ok:true},200,{'set-cookie':cookie(token,7*86400)});
 }
 if(path==='/api/connections'&&method==='GET'){
  const user=await getSession(env,request);if(!user)return json({error:'unauthorized'},401);
  const rows=await env.DB.prepare('SELECT d.id AS device_id,d.display_name,c.mcp_url,CASE WHEN c.token_cipher IS NULL THEN 0 ELSE 1 END AS has_token FROM monitor_devices d LEFT JOIN monitor_connections c ON c.device_id=d.id AND c.owner_user_id=d.owner_user_id WHERE d.owner_user_id=? AND d.disabled_at IS NULL ORDER BY d.created_at DESC').bind(user.id).all();
  return json({connections:rows.results||[]});
 }
 const reveal=/^\/api\/connections\/([0-9a-f-]+)\/reveal$/.exec(path);
 if(reveal&&method==='POST'){
  const user=await getSession(env,request);if(!user)return json({error:'unauthorized'},401);
  if(user.must_change_password||user.must_change_username)return json({error:'credentials_change_required'},403);
  if(!UUID.test(reveal[1]))return json({error:'invalid_device'},400);
  const row=await env.DB.prepare('SELECT c.token_cipher,c.mcp_url FROM monitor_connections c JOIN monitor_devices d ON d.id=c.device_id WHERE c.device_id=? AND c.owner_user_id=? AND d.owner_user_id=? AND d.disabled_at IS NULL').bind(reveal[1],user.id,user.id).first();
  if(!row)return json({error:'not_found'},404);
  return json({token:await decryptSecret(env,reveal[1],row.token_cipher),mcpUrl:row.mcp_url});
 }
 return null;
}
