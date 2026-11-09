import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import handler,{passwordHash} from '../src/worker.mjs';

class DB{
 users=new Map();sessions=new Map();counters=new Map();
 prepare(sql){return {bind:(...v)=>({first:()=>this.first(sql,v),run:()=>this.run(sql,v)})};}
 async first(sql,v){
  if(sql.startsWith('SELECT id FROM users'))return this.users.get(v[0])?{id:this.users.get(v[0]).id}:null;
  if(sql.startsWith('SELECT * FROM users'))return this.users.get(v[0])||null;
  if(sql.startsWith('SELECT password_salt'))return [...this.users.values()].find(x=>x.id===v[0])||null;
   if(sql.startsWith('SELECT enabled_at FROM account_totp'))return null;
  if(sql.startsWith('INSERT INTO login_attempts')){const key=v.join(':');const attempts=(this.counters.get(key)||0)+1;this.counters.set(key,attempts);return {attempts};}
  if(sql.startsWith('SELECT u.id')){const s=this.sessions.get(v[0]);if(!s||s.expires_at<=v[1]||s.revoked_at)return null;const u=[...this.users.values()].find(x=>x.id===s.user_id);return {...u,id_hash:v[0]};}
  throw Error('Unexpected query '+sql);
 }
 async run(sql,v){
  if(sql.startsWith('INSERT INTO users')){const [id,username,password_salt,password_hash,password_iterations,created_at,updated_at]=v;this.users.set(username,{id,username,password_salt,password_hash,password_iterations,must_change_password:1,created_at,updated_at});return;}
  if(sql.startsWith('INSERT INTO sessions')){const [id_hash,user_id,created_at,expires_at]=v;this.sessions.set(id_hash,{user_id,created_at,expires_at,revoked_at:null});return;}
  if(sql.startsWith('UPDATE sessions SET revoked_at')){for(const [id,s] of this.sessions)if((sql.includes('user_id')&&s.user_id===v[1])||(sql.includes('id_hash')&&id===v[1]))s.revoked_at=v[0];return;}
  if(sql.startsWith('UPDATE users')){const [salt,hash,iter,moment,id]=v;const u=[...this.users.values()].find(x=>x.id===id);Object.assign(u,{password_salt:salt,password_hash:hash,password_iterations:iter,must_change_password:0,updated_at:moment});return;}
  throw Error('Unexpected write '+sql);
 }
 async batch(qs){for(const q of qs)await q.run();}
}
const env={DB:new DB(),MONITOR_BOOTSTRAP_KEY:'secret-dev-only-very-long-random-string'};
const origin='https://monitor.linhsumi.io.vn';
const post=(path,data,h={})=>handler.fetch(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json',...h},body:JSON.stringify(data)}),env);
const get=(path,h={})=>handler.fetch(new Request(origin+path,{headers:h}),env);
test('account lifecycle and session revocation',async()=>{
 const username='tester01',password='First-initial-password-strong-2026!';
 assert.equal((await post('/api/bootstrap',{username,password})).status,401);
 const key={'x-monitor-bootstrap-key':env.MONITOR_BOOTSTRAP_KEY};
 assert.equal((await post('/api/bootstrap',{username,password},key)).status,201);
 assert.equal((await post('/api/bootstrap',{username,password},key)).status,409);
 assert.equal((await post('/api/login',{username,password:'wrong'})).status,401);
 const login=await post('/api/login',{username,password});assert.equal(login.status,200);
 assert.match(login.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 assert.equal((await login.clone().json()).mustChangePassword,true);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 assert.equal((await get('/api/me')).status,401);
 assert.equal((await get('/api/me',{cookie})).status,200);
 assert.equal((await post('/api/password',{oldPassword:password,newPassword:'A brand new password with 1234!'},{cookie})).status,200);
 assert.equal((await get('/api/me',{cookie})).status,401);
 const second=await post('/api/login',{username,password:'A brand new password with 1234!'});
 assert.equal(second.status,200);assert.equal((await second.clone().json()).mustChangePassword,false);
 const c2=second.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('/api/logout',{}, {cookie:c2})).status,200);
 assert.equal((await get('/api/me',{cookie:c2})).status,401);
});
test('rejects cross-origin writes and invalid input',async()=>{
 const req=new Request(origin+'/api/login',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{}'});
 assert.equal((await handler.fetch(req,env)).status,403);
 assert.equal((await post('/api/bootstrap',{username:'demo01',password:'short'},{'x-monitor-bootstrap-key':env.MONITOR_BOOTSTRAP_KEY})).status,400);
 assert.equal((await get('/api/missing')).status,404);
});
test('PBKDF2 is deterministic per salt and varies by salt',async()=>{
 const a=await passwordHash('a long password','d'.repeat(32),1000);
 assert.equal(a,await passwordHash('a long password','d'.repeat(32),1000));
 assert.notEqual(a,await passwordHash('a long password','e'.repeat(32),1000));
});
