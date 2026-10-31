import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto,randomBytes} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import worker from '../src/worker.mjs';
import {totp,routeTwoFactorRequest} from '../src/two-factor-api.mjs';
const origin='https://monitor.linhsumi.io.vn';
const pass='a-really-strong-2fa-test-password-2026';
const bootstrap='test-bootstrap-key-12345678901234567890';

function localEnv(){
  const sqlite=new DatabaseSync(':memory:');
  for(const file of [
    'schema.sql','migration-device-ownership.sql','migration-device-proof.sql',
    'migration-account-recovery.sql','migration-authenticator-2fa.sql'
  ])sqlite.exec(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
  const DB={sqlite,prepare(sql){
    const st=sqlite.prepare(sql);
    return {bind:(...args)=>({
      first:async()=>st.get(...args)||null,
      all:async()=>({results:st.all(...args)}),
      run:async()=>({meta:{changes:Number(st.run(...args).changes)}})
    })};
  },async batch(statements){
    sqlite.exec('BEGIN');
    try{
      const result=[];
      for(const s of statements)result.push(await s.run());
      sqlite.exec('COMMIT');return result;
    }catch(error){sqlite.exec('ROLLBACK');throw error;}
  }};
  return {DB,MONITOR_BOOTSTRAP_KEY:bootstrap,MONITOR_VAULT_KEY:randomBytes(32).toString('base64url')};
}
const post=(env,path,data,cookie,headers={})=>worker.fetch(new Request(origin+path,{
  method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{}),...headers},
  body:JSON.stringify(data)
}),env);
const get=(env,path,cookie)=>worker.fetch(new Request(origin+path,{headers:cookie?{cookie}:{}}),env);
const cookieOf=res=>res.headers.get('set-cookie')?.split(';')[0]||'';


test('authenticated one-click TOTP enrollment still needs six-digit verification',async()=>{
 const env=localEnv(),username='totpmodal1';
 let response=await post(env,'/api/bootstrap',{username,password:pass},null,{'x-monitor-bootstrap-key':bootstrap});
 assert.equal(response.status,201,'bootstrap creates the test account');
 // Start from an already-onboarded account rather than testing password
 // recovery: this regression isolates only the new 2FA enrollment contract.
 await env.DB.prepare('UPDATE users SET must_change_password=0 WHERE username=?').bind(username).run();
 response=await post(env,'/api/login',{username,password:pass});
 assert.equal(response.status,200);
 const cookie=cookieOf(response);assert.ok(cookie);

 response=await post(env,'/api/2fa/start',{});
 assert.equal(response.status,401,'anonymous users must not obtain a TOTP secret');
 response=await post(env,'/api/2fa/start',{},cookie,{origin:'https://attacker.example'});
 assert.equal(response.status,403,'cross-origin requests must not obtain a TOTP secret');

 response=await post(env,'/api/2fa/start',{},cookie);
 if(response.status!==200){
  // Isolate Worker plumbing from the TOTP route for actionable diagnostics.
  const user=await env.DB.prepare('SELECT id,username,must_change_password,must_change_username FROM users WHERE username=?').bind(username).first();
  try{
   await routeTwoFactorRequest({
    request:new Request(origin+'/api/2fa/start',{method:'POST',headers:{origin, cookie, 'content-type':'application/json'},body:'{}'}),
    env,path:'/api/2fa/start',readBody:async()=>({}),getSession:async()=>user,
    hashPassword:async()=>null,json:(obj,status=200)=>new Response(JSON.stringify(obj),{status}),
    now:()=>Math.floor(Date.now()/1000),rateLimit:async()=>true,issueSession:async()=>null
   });
  }catch(error){assert.fail('TOTP route raised '+error?.name+': '+error?.message+'\n'+error?.stack);}
 }
 assert.equal(response.status,200,'an authenticated click starts enrollment without a password');
 const setup=await response.json();
 assert.match(setup.secret,/^[A-Z2-7]{32}$/);
 assert.match(setup.uri,/^otpauth:\/\/totp\//);
 assert.equal(setup.expiresIn,600,'pending secret must expire after 10 minutes');

 let status=await (await get(env,'/api/2fa/status',cookie)).json();
 assert.equal(status.enabled,false,'enrollment alone is not 2FA activation');
 assert.equal(status.pending,true);

 response=await post(env,'/api/2fa/confirm',{code:'invalid'},cookie);
 assert.equal(response.status,401,'must verify the six-digit authenticator code');
 status=await (await get(env,'/api/2fa/status',cookie)).json();
 assert.equal(status.enabled,false);

 const code=await totp(setup.secret,Math.floor(Date.now()/30000));
 response=await post(env,'/api/2fa/confirm',{code},cookie);
 assert.equal(response.status,200,'correct six-digit code activates 2FA');
 const confirmed=await response.json();
 assert.equal(confirmed.enabled,true);
 assert.equal(confirmed.backupCodes.length,8);
 status=await (await get(env,'/api/2fa/status',cookie)).json();
 assert.equal(status.enabled,true);
 assert.equal(status.backupRemaining,8);
 response=await post(env,'/api/2fa/start',{},cookie);
 assert.equal(response.status,409,'enabled accounts cannot overwrite their TOTP secret');
 response=await post(env,'/api/login',{username,password:pass});
 assert.equal(response.status,200);
 const login=await response.json();
 assert.equal(login.requiresTwoFactor,true,'password alone cannot create a session after enrollment');
 assert.equal(cookieOf(response),'');
});
