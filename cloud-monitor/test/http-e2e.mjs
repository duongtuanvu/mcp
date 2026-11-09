#!/usr/bin/env node
// Bounded HTTP client E2E. Does NOT spawn Wrangler, services or child processes.
// Start an isolated Wrangler dev server separately; call this script against localhost.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base=process.argv[2]||'http://127.0.0.1:18765';
const url=new URL(base);
if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname))
  throw Error('This test only connects to loopback HTTP');
const key=process.env.MONITOR_TEST_BOOTSTRAP_KEY;
if(!key||key.length<32)throw Error('Set MONITOR_TEST_BOOTSTRAP_KEY for isolated dev Worker');
async function api(path,method='GET',data,headers={}) {
  const response=await fetch(new URL(path,url),{
    method,
    headers:{origin:url.origin,...headers,...(data?{'content-type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined,
    signal:AbortSignal.timeout(5000)
  });
  return {status:response.status,headers:response.headers,data:await response.json()};
}
try {
  const h=await api('/api/health');
  assert.equal(h.status,200);assert.equal(h.data.ready,true);
  const username='test'+randomUUID().slice(0,10).replaceAll('-','');
  const oldPassword='Local-strong-initial-password-2026!';
  const freshPassword='Local-new-strong-password-2026!';
  const created=await api('/api/bootstrap','POST',{username,password:oldPassword},
    {'x-monitor-bootstrap-key':key});
  assert.equal(created.status,201,'register');
  const login=await api('/api/login','POST',{username,password:oldPassword});
  assert.equal(login.status,200,'login');
  const cookie=login.headers.get('set-cookie')?.split(';')[0];
  assert.match(cookie||'',/^ls_monitor=[a-f0-9]{64}$/);
  const me=await api('/api/me','GET',null,{cookie});
  assert.equal(me.status,200);assert.equal(me.data.username,username);
  const changed=await api('/api/password','POST',{oldPassword,newPassword:freshPassword},{cookie});
  assert.equal(changed.status,200);
  const revoked=await api('/api/me','GET',null,{cookie});
  assert.equal(revoked.status,401);
  const again=await api('/api/login','POST',{username,password:freshPassword});
  assert.equal(again.status,200);
  console.log('PASS: register=201 login=200 me=200 password=200 session_revoke=401 new_login=200');
} catch(error) {console.error('E2E FAIL:',error.message);process.exitCode=1;}
