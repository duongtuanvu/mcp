import {PASSWORD_ITERATIONS} from './auth-policy.mjs';
// Account recovery with one-time 192-bit codes; no email/password reset link required.
// Store only a domain-separated SHA-256 digest, rotate after successful use.
const encoder=new TextEncoder();
const hex=buffer=>[...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const randomCode=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
const userRe=/^[a-z][a-z0-9_-]{4,39}$/;
const codeRe=/^[a-f0-9]{48}$/;
const codeHash=code=>digest('linsumi-monitor-recovery-v1|'+code);
const affected=r=>Number(r?.meta?.changes||0);
const passwordOK=p=>typeof p==='string'&&p.length>=18&&p.length<=128;

export async function routeRecoveryRequest({request,env,path,readBody,getSession,hashPassword,json,now,rateLimit}){
  if(request.method!=='POST')return null;

  if(path==='/api/recovery/reset'){
    const b=await readBody(request),username=typeof b?.username==='string'?b.username.toLowerCase():'';
    if(!userRe.test(username)||!codeRe.test(b?.recoveryCode)||!passwordOK(b?.newPassword))
      return json({error:'invalid_recovery_request'},400);
    if(!await rateLimit(env,request,'recovery:'+username))return json({error:'too_many_attempts'},429);
    const user=await env.DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
    if(!user)return json({error:'invalid_recovery_code'},401);
    const oldHash=await codeHash(b.recoveryCode),newCode=randomCode();
    const newHash=await codeHash(newCode),nonce=crypto.randomUUID(),t=now();
    const salt=hex(crypto.getRandomValues(new Uint8Array(16))),iterations=PASSWORD_ITERATIONS;
    const pwHash=await hashPassword(b.newPassword,salt,iterations);
    const results=await env.DB.batch([
      env.DB.prepare(
        'UPDATE account_recovery SET code_hash=?,rotated_at=?,rotation_nonce=? WHERE user_id=? AND code_hash=?'
      ).bind(newHash,t,nonce,user.id,oldHash),
      env.DB.prepare(
        'UPDATE users SET password_salt=?,password_hash=?,password_iterations=?,must_change_password=0,updated_at=? WHERE id=? '+
        'AND EXISTS(SELECT 1 FROM account_recovery WHERE user_id=? AND code_hash=? AND rotation_nonce=?)'
      ).bind(salt,pwHash,iterations,t,user.id,user.id,newHash,nonce),
      env.DB.prepare(
        'UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL '+
        'AND EXISTS(SELECT 1 FROM account_recovery WHERE user_id=? AND code_hash=? AND rotation_nonce=?)'
      ).bind(t,user.id,user.id,newHash,nonce)
    ]);
    if(affected(results[0])!==1||affected(results[1])!==1)
      return json({error:'invalid_recovery_code'},401);
    return json({ok:true,reauthenticate:true,recoveryCode:newCode},200,{'set-cookie':'ls_monitor=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0'});
  }

  if(path==='/api/recovery/rotate'){
    const user=await getSession(env,request);
    if(!user)return json({error:'unauthorized'},401);
    if(user.must_change_password)return json({error:'password_change_required'},403);
    const b=await readBody(request);
    if(typeof b?.password!=='string')return json({error:'invalid_credentials'},401);
    if(!await rateLimit(env,request,'recovery-rotate:'+user.username))
      return json({error:'too_many_attempts'},429);
    const saved=await env.DB.prepare('SELECT password_salt,password_hash,password_iterations FROM users WHERE id=?')
      .bind(user.id).first();
    if(!saved)return json({error:'unauthorized'},401);
    const submitted=await hashPassword(b.password,saved.password_salt,saved.password_iterations);
    // Use constant-length hashes; do not expose the saved hash to the client.
    if(submitted!==saved.password_hash)return json({error:'invalid_credentials'},401);
    const code=randomCode(),hash=await codeHash(code),nonce=crypto.randomUUID(),t=now();
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO account_recovery(user_id,code_hash,rotated_at,rotation_nonce) VALUES(?,?,?,?) '+
        'ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,rotated_at=excluded.rotated_at,rotation_nonce=excluded.rotation_nonce'
      ).bind(user.id,hash,t,nonce),
      env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL')
        .bind(t,user.id)
    ]);
    return json({ok:true,recoveryCode:code,reauthenticate:true},200,
      {'set-cookie':'ls_monitor=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0'});
  }
  return null;
}
