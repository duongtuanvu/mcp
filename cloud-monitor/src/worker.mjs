// LinSuMi Cloud Monitor — isolated account/session backend, no MCP execution endpoints.
import { routeDeviceRequest } from './device-api.mjs';
import { routeActivityRequest,pruneExpiredActivity } from './activity-api.mjs';
import { routeRecoveryRequest } from './recovery-api.mjs';
import {readonlyRegistry} from './readonly-registry.mjs';
import {routeSetupRequest} from './setup-api.mjs';
import {routeScreenRequest} from './screen-api.mjs';
import {routeAiJobsRequest} from './ai-jobs-api.mjs';
import {routeAiModelRequest} from './ai-models-api.mjs';
import {routeByokRequest} from './ai-byok-api.mjs';
import {routeAdminDashboard} from './admin-dashboard-api.mjs';
import {routeAiCreditRequest} from './ai-credit-api.mjs';
import {routeWorkflowRequest} from './workflow-api.mjs';
import {routeUploads,pruneUploads} from './ai-upload-api.mjs';
import {routeArtifacts,pruneArtifacts} from './ai-artifacts-api.mjs';
import {routeChatHistoryRequest} from './chat-history-api.mjs';
import {routeTwoFactorRequest,startTwoFactorLogin} from './two-factor-api.mjs';
import {pruneExpiredAiJobBacklog} from './ai-job-retention.mjs';
import {routeAiWebsocketRequest} from './ai-websocket-api.mjs';
export {AiConnectionHub} from './ai-connection-hub.mjs';
import {routeReleaseRequest,authorizeReleaseAdmin,isMonitorAdminUser} from './release-api.mjs';
import {routeReleaseAsset} from './release-asset-api.mjs';
export {ScreenHub} from './screen-hub.mjs';
const encoder = new TextEncoder();
import {PASSWORD_ITERATIONS as ITERATIONS,passwordMeetsPolicy} from './auth-policy.mjs';
const MAX_ATTEMPTS = 8;
const SESSION_TTL = 7 * 24 * 60 * 60;
const headers = { 'cache-control':'no-store', 'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer', 'content-security-policy':"default-src 'none'; frame-ancestors 'none'", 'x-frame-options':'DENY' };
const now = () => Math.floor(Date.now()/1000);
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const userPattern = /^[a-z][a-z0-9_-]{4,39}$/;
const equal = (a,b) => { if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d |= a.charCodeAt(i)^b.charCodeAt(i);return d===0; };
const corsOrigin = (req) => new URL(req.url).origin;
function json(obj,status=200,extra={}) { return new Response(JSON.stringify(obj),{status,headers:{...headers,'content-type':'application/json; charset=utf-8',...extra}}); }
function cookie(token,age) {return `ls_monitor=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${age}`;}
function parseCookie(req) {return req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('ls_monitor='))?.slice(11) || null;}
function sameOrigin(req) {const origin=req.headers.get('origin');return origin===null || origin===corsOrigin(req);}
async function passwordHash(password,salt,iterations=ITERATIONS) {
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Uint8Array.from(salt.match(/../g).map(x=>parseInt(x,16))),iterations},key,256));
}
async function body(req) {if(Number(req.headers.get('content-length')||0)>4096)throw Error('too_large');const text=await req.text();if(text.length>4096)throw Error('too_large');return JSON.parse(text);}
async function limit(env,request,username) {
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  const bucket=await sha(`${ip}|${username}`),window_start=Math.floor(now()/900)*900;
  const r=await env.DB.prepare('INSERT INTO login_attempts (bucket,window_start,attempts) VALUES (?,?,1) ON CONFLICT(bucket,window_start) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket,window_start).first();
  return r.attempts<=MAX_ATTEMPTS;
}
async function session(env,req) {
  const token=parseCookie(req);
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  return env.DB.prepare('SELECT u.id,u.username,u.role,u.must_change_password,u.must_change_username,s.id_hash,s.scope FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id_hash=? AND s.expires_at>? AND s.revoked_at IS NULL').bind(await sha(token),now()).first();
}
async function createSession(env,user) {
  const token=random(32);
  await env.DB.prepare('INSERT INTO sessions(id_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)').bind(await sha(token),user.id,now(),now()+SESSION_TTL).run();
  return json({username:user.username,mustChangePassword:Boolean(user.must_change_password),mustChangeUsername:Boolean(user.must_change_username),role:user.role||'member'},200,{'set-cookie':cookie(token,SESSION_TTL)});
}
async function authorizeBootstrap(env,req){
  const expected=env.MONITOR_BOOTSTRAP_KEY;
  return Boolean(expected&&expected.length>=32&&equal(req.headers.get('x-monitor-bootstrap-key'),expected));
}
export default {async fetch(request,env){
  try {
    if(env.PROVISION_DB)env={...env,PROVISION_DB:readonlyRegistry(env.PROVISION_DB)};
    const path=new URL(request.url).pathname;
    // Public stable download: redirect to the verified latest R2 object.
    // No auth, DB dependency, or large-file buffering in this Worker.
    if(path==='/download'){
      if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:{allow:'GET, HEAD','cache-control':'no-store'}});
      return new Response(null,{status:302,headers:{location:'https://download.linhsumi.io.vn/LinSuMi-Setup.exe','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});
    }
    const releaseAsset=await routeReleaseAsset(request,env,path);
    if(releaseAsset)return releaseAsset;
    if(path==='/api/health'&&request.method==='GET')return json({service:'linsumi-monitor',ready:Boolean(env.DB)});
    if(!env.DB)return json({error:'database_unconfigured'},503);
    const adminReleasePost=request.method==='POST'&&path.startsWith('/api/admin/releases')&&authorizeReleaseAdmin(env,request);
    if(['POST','PUT','PATCH','DELETE'].includes(request.method)&&!sameOrigin(request)&&!adminReleasePost)return json({error:'invalid_origin'},403);
    // Signed device clients have no browser cookie. Authenticated browser writes require an
    // exact Origin even when the caller comes from another subdomain of the same site.
    if(['POST','PUT','PATCH','DELETE'].includes(request.method)&&parseCookie(request)&&request.headers.get('origin')!==corsOrigin(request))
      return json({error:'invalid_origin'},403);
    if(parseCookie(request)){
      const current=await session(env,request);
      // Keep the existing one-time setup path (username + password together).
      if(current?.must_change_username
        && !['/api/me','/api/setup/credentials','/api/setup/session','/api/connections','/api/logout'].includes(path))
        return json({error:'credentials_change_required'},403);
      // A password-reset-required account is never authorized for normal/privileged
      // API routes, even when its D1 role is admin. Apply before every router.
      // Bootstrap setup sessions with must_change_username keep their existing flow.
      if(current?.must_change_password && !current.must_change_username
        && !((request.method==='GET'&&path==='/api/me')
          ||(request.method==='POST'&&(path==='/api/password'||path==='/api/logout'))))
        return json({error:'password_change_required'},403);
    }
    const setupResponse=await routeSetupRequest({request,env,path,readBody:body,getSession:session,hashPassword:passwordHash,json,now,cookie});
    if(setupResponse)return setupResponse;
    const screenResponse=await routeScreenRequest({request,env,path,readBody:body,getSession:session,json,now});
    if(screenResponse)return screenResponse;
    if(path==='/api/bootstrap'&&request.method==='POST'){
      if(!await authorizeBootstrap(env,request))return json({error:'unauthorized'},401);
      const b=await body(request);const username=String(b.username||'').toLowerCase(),password=b.password;
      if(!userPattern.test(username)||!passwordMeetsPolicy(password))return json({error:'invalid_credentials'},400);
      const existing=await env.DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
      if(existing)return json({error:'username_exists'},409);
      const id=crypto.randomUUID(),salt=random(16),hash=await passwordHash(password,salt),timestamp=now();
      await env.DB.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?)').bind(id,username,salt,hash,ITERATIONS,timestamp,timestamp).run();
      return json({userId:id,username},201);
    }
    if(path==='/api/login'&&request.method==='POST'){
      const b=await body(request),username=String(b.username||'').toLowerCase(),password=b.password;
      if(!userPattern.test(username)||typeof password!=='string')return json({error:'invalid_credentials'},401);
      if(!await limit(env,request,username))return json({error:'too_many_attempts'},429);
      const user=await env.DB.prepare('SELECT * FROM users WHERE username=?').bind(username).first();
      if(user&&user.password_iterations>ITERATIONS)return json({error:'password_recovery_required'},401);
      const hash=await passwordHash(password,user?.password_salt||'a'.repeat(32),user?.password_iterations||ITERATIONS);
      if(!user||!equal(hash,user.password_hash))return json({error:'invalid_credentials'},401);
      const secondFactor=await env.DB.prepare('SELECT enabled_at FROM account_totp WHERE user_id=? AND enabled_at IS NOT NULL').bind(user.id).first();
      return secondFactor?startTwoFactorLogin(env,user,json,now):createSession(env,user);
    }
    const twoFactorResponse=await routeTwoFactorRequest({request,env,path,readBody:body,getSession:session,hashPassword:passwordHash,json,now,rateLimit:limit,issueSession:createSession});
    if(twoFactorResponse)return twoFactorResponse;
    if(path==='/api/me'&&request.method==='GET'){
      const user=await session(env,request);return user?json({username:user.username,mustChangePassword:Boolean(user.must_change_password),mustChangeUsername:Boolean(user.must_change_username),role:user.role||'member',isAdmin:user.role==='admin'}):json({error:'unauthorized'},401);
    }
    if(path==='/api/password'&&request.method==='POST'){
      const user=await session(env,request);if(!user)return json({error:'unauthorized'},401);
      if(user.must_change_username)return json({error:'credentials_change_required'},403);
      const b=await body(request);if(!passwordMeetsPolicy(b.newPassword)||b.newPassword===b.oldPassword)return json({error:'invalid_new_password'},400);
      const old=await env.DB.prepare('SELECT password_salt,password_hash,password_iterations FROM users WHERE id=?').bind(user.id).first();
      if(!old||typeof b.oldPassword!=='string'||!equal(await passwordHash(b.oldPassword,old.password_salt,old.password_iterations),old.password_hash))return json({error:'invalid_credentials'},401);
      const salt=random(16),hash=await passwordHash(b.newPassword,salt);
      await env.DB.batch([env.DB.prepare('UPDATE users SET password_salt=?,password_hash=?,password_iterations=?,must_change_password=0,updated_at=? WHERE id=?').bind(salt,hash,ITERATIONS,now(),user.id),env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=?').bind(now(),user.id)]);
      return json({ok:true,reauthenticate:true},200,{'set-cookie':cookie('',0)});
    }
    if(path==='/api/logout'&&request.method==='POST'){
      const user=await session(env,request);if(user)await env.DB.prepare('UPDATE sessions SET revoked_at=? WHERE id_hash=?').bind(now(),user.id_hash).run();
      return json({ok:true},200,{'set-cookie':cookie('',0)});
    }
    const recoveryResponse = await routeRecoveryRequest({request,env,path,readBody:body,getSession:session,hashPassword:passwordHash,json,now,rateLimit:limit});
    if (recoveryResponse) return recoveryResponse;
    const deviceResponse = await routeDeviceRequest({request, env, path, readBody: body, getSession: session, hashPassword: passwordHash, json, now});
    if (deviceResponse) return deviceResponse;
    const activityResponse = await routeActivityRequest({request,env,path,readBody:body,getSession:session,json,now});
    if (activityResponse) return activityResponse;
    const websocketResponse = await routeAiWebsocketRequest({request,env,path,getSession:session,json,now});
    if(websocketResponse)return websocketResponse;
    const historyResponse = await routeChatHistoryRequest({request,env,path,readBody:body,getSession:session,json,now});
    if(historyResponse)return historyResponse;
    const uploadResponse=await routeUploads({request,env,path,getSession:session,now});
    if(uploadResponse)return uploadResponse;
    const artifactResponse=await routeArtifacts({request,env,path,getSession:session,now});
    if(artifactResponse)return artifactResponse;
    const creditResponse=await routeAiCreditRequest({request,env,path,getSession:session,json});
    if(creditResponse)return creditResponse;
    const dashboardResponse=await routeAdminDashboard({request,env,path,getSession:session,json,now});
    if(dashboardResponse)return dashboardResponse;
    const byokResponse=await routeByokRequest({request,env,path,getSession:session,json});
    if(byokResponse)return byokResponse;
    const modelResponse=await routeAiModelRequest({request,env,path,getSession:session,json});
    if(modelResponse)return modelResponse;
    const workflowResponse=await routeWorkflowRequest({request,env,path,getSession:session,json,now});
    if(workflowResponse)return workflowResponse;
    const aiResponse = await routeAiJobsRequest({request,env,path,readBody:body,getSession:session,json,now});
    if (aiResponse) return aiResponse;
    const releaseResponse = await routeReleaseRequest({request,env,path,readBody:body,getSession:session,json,now});
    if (releaseResponse) return releaseResponse;
    return json({error:'not_found'},404);
  } catch(e){ if(e instanceof SyntaxError)return json({error:'invalid_json'},400);if(e.message==='too_large')return json({error:'too_large'},413);console.error('Cloud Monitor request failed',e?.name||'error');if(env.LINSUMI_TEST_TRACE_ERROR==='1')console.error(e?.stack||e);return json({error:'internal_error'},500); }
},
async scheduled(event,env){
  // Hourly artifact deletion: bytes are immediately inaccessible at 72 hours
  // and are removed from R2 on the next hourly run. Other cleanups stay daily.
  if(event.cron==='0 * * * *'){
   try{await pruneArtifacts(env,now())}catch(e){console.error('Artifact retention cleanup failed',e?.name||'error')}
   try{await pruneExpiredAiJobBacklog(env,now())}catch(e){console.error('AI job content retention cleanup failed',e?.name||'error')}
   return;
  }
  try{await pruneExpiredActivity(env,now());await pruneUploads(env,now());}catch(e){console.error('Monitor retention cleanup failed',e?.name||'error')}
  try{await pruneExpiredAiJobBacklog(env,now())}catch(e){console.error('AI job content retention cleanup failed',e?.name||'error')}
 },
};
export {passwordHash};
