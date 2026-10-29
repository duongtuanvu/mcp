// Authenticator-app TOTP (RFC 6238): SHA-1, 6 digits, 30-second steps.
// Seeds are encrypted with the Monitor AES-GCM vault key. Never log secrets.
import {fixedEqual,sha,changed,randomHex} from './monitor-security.mjs';
const enc=new TextEncoder();
const dec=new TextDecoder();
const SIX=/^\d{6}$/;
const BACKUP=/^[a-f0-9]{20}$/;
const TOTP_WINDOW=1;
const STEP_SECONDS=30;
const CHALLENGE_SECONDS=300;
const MAX_CHALLENGE_ATTEMPTS=5;
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));
const base32bytes='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const asBase32=bytes=>{
  let bits=0,value=0,out='';
  for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=base32bytes[(value>>>(bits-=5))&31];}}
  if(bits>0)out+=base32bytes[(value<<(5-bits))&31];
  return out;
};
const fromBase32=value=>{
  let bits=0,buffer=0,out=[];
  for(const ch of value){const index=base32bytes.indexOf(ch);if(index<0)throw Error('invalid_secret');buffer=(buffer<<5)|index;bits+=5;if(bits>=8){out.push((buffer>>>(bits-=8))&255);}}
  return new Uint8Array(out);
};
async function key(env){
  const raw=env.MONITOR_VAULT_KEY?.trim();
  if(typeof raw!=='string'||!/^[A-Za-z0-9_-]+$/.test(raw))throw Error('vault_not_configured');
  const bytes=unb64(raw);
  if(bytes.length!==32)throw Error('vault_not_configured');
  return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}
async function seal(env,userId,secret){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('linsumi-totp-v1|'+userId)},await key(env),enc.encode(secret));
  return 'v1.'+b64url(iv)+'.'+b64url(new Uint8Array(cipher));
}
async function open(env,userId,cipher){
  const parts=String(cipher||'').split('.');
  if(parts.length!==3||parts[0]!=='v1')throw Error('invalid_totp_cipher');
  return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(parts[1]),additionalData:enc.encode('linsumi-totp-v1|'+userId)},await key(env),unb64(parts[2])));
}
export async function totp(secret,counter){
  const bytes=fromBase32(secret),data=new Uint8Array(8),view=new DataView(data.buffer);
  view.setUint32(0,Math.floor(counter/0x100000000));view.setUint32(4,counter>>>0);
  const k=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-1'},false,['sign']);
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',k,data));
  const offset=mac.at(-1)&15;
  const number=(((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3])>>>0;
  return String(number%1000000).padStart(6,'0');
}
export async function checkTotp(secret,code,timestamp,lastStep=-1){
  if(typeof code!=='string'||!SIX.test(code))return null;
  const step=Math.floor(timestamp/STEP_SECONDS);
  for(let i=-TOTP_WINDOW;i<=TOTP_WINDOW;i++){
    const current=step+i;
    if(current>lastStep&&current>=0&&fixedEqual(await totp(secret,current),code))return current;
  }
  return null;
}
const backupHash=(userId,code)=>sha('linsumi-totp-backup-v1|'+userId+'|'+code);
const okUser=u=>u&&!u.must_change_username&&!u.must_change_password;
const invalid=json=>json({error:'invalid_two_factor_code'},401);
async function passwordMatches(env,user,password,hashPassword){
  if(typeof password!=='string')return false;
  const row=await env.DB.prepare('SELECT password_salt,password_hash,password_iterations FROM users WHERE id=?').bind(user.id).first();
  if(!row)return false;
  return fixedEqual(await hashPassword(password,row.password_salt,row.password_iterations),row.password_hash);
}
async function proof(env,userId,row,code,now){
  if(SIX.test(String(code||''))){
    const secret=await open(env,userId,row.secret_cipher);
    const step=await checkTotp(secret,code,now,row.last_step);
    return step===null?null:{type:'totp',step};
  }
  if(BACKUP.test(String(code||'').toLowerCase())){
    const digest=await backupHash(userId,String(code).toLowerCase());
    const exists=await env.DB.prepare('SELECT code_hash FROM totp_backup_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL').bind(userId,digest).first();
    if(exists)return {type:'backup',digest};
  }
  return null;
}
async function consumeProof(env,userId,proof,t){
  if(proof.type==='totp'){
    return changed(await env.DB.prepare('UPDATE account_totp SET last_step=? WHERE user_id=? AND secret_cipher IS NOT NULL AND last_step<?').bind(proof.step,userId,proof.step).run());
  }
  return changed(await env.DB.prepare('UPDATE totp_backup_codes SET used_at=? WHERE user_id=? AND code_hash=? AND used_at IS NULL').bind(t,userId,proof.digest).run());
}
export async function routeTwoFactorRequest({request,env,path,readBody,getSession,hashPassword,json,now,rateLimit,issueSession}){
  const method=request.method,t=now();
  if(path==='/api/2fa/login'&&method==='POST'){
    const b=await readBody(request),token=b?.challenge;
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return json({error:'invalid_two_factor_challenge'},401);
    const digest=await sha('linsumi-totp-challenge-v1|'+token);
    const challenge=await env.DB.prepare('SELECT user_id,attempts,expires_at FROM totp_login_challenges WHERE id_hash=? AND consumed_at IS NULL AND expires_at>?').bind(digest,t).first();
    if(!challenge||challenge.attempts>=MAX_CHALLENGE_ATTEMPTS)return json({error:'invalid_two_factor_challenge'},401);
    if(!await rateLimit(env,request,'2fa:'+challenge.user_id))return json({error:'too_many_attempts'},429);
    const row=await env.DB.prepare('SELECT secret_cipher,last_step FROM account_totp WHERE user_id=? AND secret_cipher IS NOT NULL').bind(challenge.user_id).first();
    const found=row&&await proof(env,challenge.user_id,row,b?.code,t);
    if(!found){
      await env.DB.prepare('UPDATE totp_login_challenges SET attempts=attempts+1 WHERE id_hash=? AND consumed_at IS NULL').bind(digest).run();
      return invalid(json);
    }
    // A one-time challenge and a one-time TOTP step/backup code are both consumed.
    if(!await consumeProof(env,challenge.user_id,found,t))return invalid(json);
    const consumed=await env.DB.prepare('UPDATE totp_login_challenges SET consumed_at=? WHERE id_hash=? AND consumed_at IS NULL AND expires_at>? AND attempts<?').bind(t,digest,t,MAX_CHALLENGE_ATTEMPTS).run();
    if(!changed(consumed))return json({error:'invalid_two_factor_challenge'},401);
    const user=await env.DB.prepare('SELECT id,username,must_change_password,must_change_username FROM users WHERE id=?').bind(challenge.user_id).first();
    return user?issueSession(env,user):json({error:'invalid_two_factor_challenge'},401);
  }
  if(!path.startsWith('/api/2fa/'))return null;
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  if(!okUser(user))return json({error:'credentials_change_required'},403);
  if(path==='/api/2fa/status'&&method==='GET'){
    const row=await env.DB.prepare('SELECT enabled_at,pending_expires_at FROM account_totp WHERE user_id=?').bind(user.id).first();
    const remaining=await env.DB.prepare('SELECT COUNT(*) AS count FROM totp_backup_codes WHERE user_id=? AND used_at IS NULL').bind(user.id).first();
    return json({enabled:Boolean(row?.enabled_at),pending:Boolean(row?.pending_expires_at>t&&!row?.enabled_at),backupRemaining:Number(remaining?.count||0)});
  }
  if(path==='/api/2fa/start'&&method==='POST'){
    const b=await readBody(request);
    if(!await rateLimit(env,request,'2fa-start:'+user.id))return json({error:'too_many_attempts'},429);
    if(!await passwordMatches(env,user,b?.password,hashPassword))return json({error:'invalid_credentials'},401);
    const existing=await env.DB.prepare('SELECT enabled_at FROM account_totp WHERE user_id=?').bind(user.id).first();
    if(existing?.enabled_at)return json({error:'two_factor_already_enabled'},409);
    const secret=asBase32(crypto.getRandomValues(new Uint8Array(20)));
    const cipher=await seal(env,user.id,secret);
    const saved=await env.DB.prepare('INSERT INTO account_totp(user_id,pending_cipher,pending_expires_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET pending_cipher=excluded.pending_cipher,pending_expires_at=excluded.pending_expires_at WHERE account_totp.enabled_at IS NULL').bind(user.id,cipher,t+600).run();
    if(!changed(saved))return json({error:'two_factor_already_enabled'},409);
    const uri='otpauth://totp/'+encodeURIComponent('LinSuMi:'+user.username)+'?secret='+secret+'&issuer=LinSuMi&algorithm=SHA1&digits=6&period=30';
    return json({secret,uri,expiresIn:600});
  }
  if(path==='/api/2fa/confirm'&&method==='POST'){
    const b=await readBody(request);
    if(!await rateLimit(env,request,'2fa-confirm:'+user.id))return json({error:'too_many_attempts'},429);
    const row=await env.DB.prepare('SELECT pending_cipher,pending_expires_at,enabled_at FROM account_totp WHERE user_id=?').bind(user.id).first();
    if(!row||row.enabled_at||!row.pending_cipher||row.pending_expires_at<t)return json({error:'two_factor_setup_expired'},409);
    const secret=await open(env,user.id,row.pending_cipher);
    const step=await checkTotp(secret,b?.code,t);
    if(step===null)return invalid(json);
    const saved=await env.DB.prepare('UPDATE account_totp SET secret_cipher=pending_cipher,pending_cipher=NULL,pending_expires_at=NULL,enabled_at=?,last_step=? WHERE user_id=? AND enabled_at IS NULL AND pending_expires_at>=?').bind(t,step,user.id,t).run();
    if(!changed(saved))return json({error:'two_factor_setup_expired'},409);
    const backupCodes=Array.from({length:8},()=>randomHex(10));
    const statements=[];
    for(const code of backupCodes)statements.push(env.DB.prepare('INSERT INTO totp_backup_codes(user_id,code_hash) VALUES(?,?)').bind(user.id,await backupHash(user.id,code)));
    statements.push(env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND id_hash<>? AND revoked_at IS NULL').bind(t,user.id,user.id_hash));
    await env.DB.batch(statements);
    return json({ok:true,enabled:true,backupCodes});
  }
  if(path==='/api/2fa/disable'&&method==='POST'){
    const b=await readBody(request);
    if(!await rateLimit(env,request,'2fa-disable:'+user.id))return json({error:'too_many_attempts'},429);
    if(!await passwordMatches(env,user,b?.password,hashPassword))return json({error:'invalid_credentials'},401);
    const row=await env.DB.prepare('SELECT secret_cipher,last_step FROM account_totp WHERE user_id=? AND enabled_at IS NOT NULL').bind(user.id).first();
    if(!row)return json({error:'two_factor_not_enabled'},409);
    const found=await proof(env,user.id,row,b?.code,t);
    if(!found||!await consumeProof(env,user.id,found,t))return invalid(json);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM totp_backup_codes WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM account_totp WHERE user_id=?').bind(user.id),
      env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND id_hash<>? AND revoked_at IS NULL').bind(t,user.id,user.id_hash),
    ]);
    return json({ok:true,enabled:false});
  }
  return null;
}
export async function startTwoFactorLogin(env,user,json,now){
  const token=randomHex(32),digest=await sha('linsumi-totp-challenge-v1|'+token),t=now();
  await env.DB.prepare('INSERT INTO totp_login_challenges(id_hash,user_id,expires_at) VALUES(?,?,?)').bind(digest,user.id,t+CHALLENGE_SECONDS).run();
  return json({requiresTwoFactor:true,challenge:token,expiresIn:CHALLENGE_SECONDS});
}
