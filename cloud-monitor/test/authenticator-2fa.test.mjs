import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto,randomBytes} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import worker from '../src/worker.mjs';
import {totp,checkTotp} from '../src/two-factor-api.mjs';
const origin='https://monitor.linhsumi.io.vn';
const pass='A-really-strong-2fa-test-password-2026!';
const next='Another-strong-2fa-test-password-2026!';
const bootstrap='test-bootstrap-key-12345678901234567890';
const hex=s=>Buffer.from(s).toString('hex');

function localEnv(){
  const sqlite=new DatabaseSync(':memory:');
  for(const file of [
    'schema.sql','migration-device-ownership.sql','migration-device-proof.sql',
    'migration-activity-events.sql','migration-activity-live.sql',
    'migration-oneclick.sql','migration-account-recovery.sql',
    'migration-authenticator-2fa.sql','migration-ai-jobs.sql','migration-ai-model-management.sql'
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

test('RFC 6238 SHA-1 standard vector and TOTP replay guard',async()=>{
  const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(await totp(secret,1),'287082');
  assert.equal(await totp(secret,Math.floor(1111111109/30)),'081804');
  assert.equal(await checkTotp(secret,'287082',59,0),1);
  assert.equal(await checkTotp(secret,'287082',59,1),null);
});
test('Cloudflare login needs authenticator, recovery codes work once and setup cannot be bypassed',async()=>{
  const env=localEnv(),username='totpusr1';
  assert.equal((await post(env,'/api/bootstrap',{username,password:pass},null,{'x-monitor-bootstrap-key':bootstrap})).status,201);
  let response=await post(env,'/api/login',{username,password:pass});
  assert.equal(response.status,200);
  const initial=cookieOf(response);
  assert.equal((await post(env,'/api/password',{oldPassword:pass,newPassword:next},initial)).status,200);
  response=await post(env,'/api/login',{username,password:next});const current=cookieOf(response);
  response=await post(env,'/api/login',{username,password:next});const other=cookieOf(response);
  // Enrollment requires an authenticated session, not a repeat password.
  assert.equal((await post(env,'/api/2fa/start',{})).status,401,'anonymous cannot start');
  response=await post(env,'/api/2fa/start',{},current);assert.equal(response.status,200);
  const setup=await response.json();assert.match(setup.secret,/^[A-Z2-7]{32}$/);
  assert.match(setup.uri,/^otpauth:\/\/totp\//);
  assert.equal((await get(env,'/api/2fa/status',current)).status,200);
  const code=await totp(setup.secret,Math.floor(Date.now()/30000));
  response=await post(env,'/api/2fa/confirm',{code},current);assert.equal(response.status,200);
  const {backupCodes}=await response.json();assert.equal(backupCodes.length,8);
  assert.equal((await get(env,'/api/me',other)).status,401,'other sessions revoked at activation');
  response=await post(env,'/api/login',{username,password:next});assert.equal(response.status,200);
  assert.equal(cookieOf(response),'','password alone must not create a session');
  const challenge=(await response.json()).challenge;assert.match(challenge,/^[a-f0-9]{64}$/);
  assert.equal((await get(env,'/api/me')).status,401);
  const wrong=code==='000000'?'999999':'000000';
  assert.equal((await post(env,'/api/2fa/login',{challenge,code:wrong})).status,401);
  response=await post(env,'/api/2fa/login',{challenge,code:backupCodes[0]});assert.equal(response.status,200);
  const fresh=cookieOf(response);assert.ok(fresh);
  assert.equal((await get(env,'/api/me',fresh)).status,200);
  assert.equal((await post(env,'/api/2fa/login',{challenge,code:backupCodes[0]})).status,401,'challenge is one-time');
  response=await post(env,'/api/login',{username,password:next});
  const challenge2=(await response.json()).challenge;
  assert.equal((await post(env,'/api/2fa/login',{challenge:challenge2,code:backupCodes[0]})).status,401,'backup code one-time');
  const enabled=(await (await get(env,'/api/2fa/status',fresh)).json());
  assert.equal(enabled.enabled,true);assert.equal(enabled.backupRemaining,7);
  assert.equal((await post(env,'/api/2fa/disable',{password:next,code:backupCodes[1]},fresh)).status,200);
  const disabled=await (await get(env,'/api/2fa/status',fresh)).json();
  assert.equal(disabled.enabled,false);
  response=await post(env,'/api/login',{username,password:next});assert.ok(cookieOf(response),'password login restored after disable');
});
