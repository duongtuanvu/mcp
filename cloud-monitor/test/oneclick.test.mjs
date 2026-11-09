import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,sign,randomUUID} from 'node:crypto';
import {makeEnv,deviceIdentity,seedUser,seedDevice,req} from './live-fixture.mjs';
import {claimProofMessage} from '../src/claim-protocol.mjs';
import {ScreenHub} from '../src/screen-hub.mjs';
import {actionContext,describeAction,stripActionContext,withActionSchema} from '../public/action-context.mjs';
function environment(){const env=makeEnv();env.MONITOR_VAULT_KEY=randomBytes(32).toString('base64url');const hubs=new Map();env.SCREEN_HUB={idFromName:id=>id,get:id=>{if(!hubs.has(id))hubs.set(id,new ScreenHub());return hubs.get(id)}};return env}
async function claim(env,pc){
 const challenge=await (await req(env,'/api/device-challenges',{method:'POST',body:{provisionDeviceId:pc.deviceId,publicKey:pc.publicKey}})).json();
 const signature=sign('sha256',Buffer.from(claimProofMessage(pc.deviceId,challenge.challengeId,challenge.nonce)),{key:pc.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const response=await req(env,'/api/device-claims',{method:'POST',body:{provisionDeviceId:pc.deviceId,publicKey:pc.publicKey,challengeId:challenge.challengeId,nonce:challenge.nonce,signature}});assert.equal(response.status,201);return (await response.json()).claimCode;
}
function enrollment(pc,claimCode,accessKey=randomBytes(32).toString('hex')){return {accessKey,claimCode,displayName:'Setup PC',mcpUrl:'https://pc-'+pc.deviceId.replaceAll('-','')+'.linhsumi.io.vn/mcp',mcpToken:randomBytes(32).toString('base64url')}}
const post=(env,url,body,cookie)=>req(env,url,{method:'POST',body,cookie});
async function start(env,pc){const body=enrollment(pc,await claim(env,pc));const result=await post(env,'/api/setup/enroll',body);assert.equal(result.status,201);const account=await result.json();const login=await post(env,'/api/setup/session',{ticket:account.ticket});assert.equal(login.status,200);return {body,account,cookie:login.headers.get('set-cookie').split(';')[0]}}

test('one-click enrollment -> one-use auto login -> forced username/password -> session rotation and private MCP token',async()=>{
 const env=environment();try{
  const pc=deviceIdentity(env),setup=await start(env,pc);
  const me=await (await req(env,'/api/me',{cookie:setup.cookie})).json();assert.equal(me.mustChangeUsername,true);assert.equal(me.mustChangePassword,true);
  assert.equal((await post(env,'/api/setup/session',{ticket:setup.account.ticket})).status,401,'setup ticket is one-use');
  const connections=await (await req(env,'/api/connections',{cookie:setup.cookie})).json();assert.equal(connections.connections[0].mcp_url,setup.body.mcpUrl);assert.ok(!JSON.stringify(connections).includes(setup.body.mcpToken));
  assert.equal((await post(env,'/api/connections/'+setup.account.deviceId+'/reveal',{},setup.cookie)).status,403);
  assert.equal((await req(env,'/api/activity/live',{cookie:setup.cookie})).status,403);
  assert.equal((await req(env,'/api/screen/'+setup.account.deviceId+'/status',{cookie:setup.cookie})).status,403);
  assert.equal((await post(env,'/api/password',{oldPassword:'anything',newPassword:'A-strong-new-password-123!'},setup.cookie)).status,403);
  const changed=await post(env,'/api/setup/credentials',{username:'new-owner',password:'A-strong-owner-password-123!'},setup.cookie);assert.equal(changed.status,200);
  const cookie=changed.headers.get('set-cookie').split(';')[0];assert.notEqual(cookie,setup.cookie);
  assert.equal((await req(env,'/api/me',{cookie:setup.cookie})).status,401,'old session revoked');
  const after=await (await req(env,'/api/me',{cookie})).json();assert.equal(after.username,'new-owner');assert.equal(after.mustChangeUsername,false);assert.equal(after.mustChangePassword,false);
  const reveal=await post(env,'/api/connections/'+setup.account.deviceId+'/reveal',{},cookie);assert.equal(reveal.status,200);assert.equal((await reveal.json()).token,setup.body.mcpToken);
  const ciphertext=env.DB.sqlite.prepare('SELECT token_cipher FROM monitor_connections').get().token_cipher;assert.ok(!ciphertext.includes(setup.body.mcpToken));
  const login=await post(env,'/api/login',{username:'new-owner',password:'A-strong-owner-password-123!'});assert.equal(login.status,200);
  const other=seedUser(env,'other-owner');assert.equal((await post(env,'/api/connections/'+setup.account.deviceId+'/reveal',{},other.cookie)).status,404);
  const again=await post(env,'/api/setup/enroll',{...setup.body,claimCode:await claim(env,pc)});assert.equal(again.status,201);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) n FROM users').get().n,2,'rerun never duplicates owner');
  const repeated=await post(env,'/api/setup/session',{ticket:(await again.json()).ticket});assert.equal(repeated.status,200);assert.equal((await (await req(env,'/api/me',{cookie:repeated.headers.get('set-cookie').split(';')[0]})).json()).mustChangeUsername,false);
  const forged=await post(env,'/api/setup/enroll',{...setup.body,claimCode:await claim(env,pc),accessKey:'0'.repeat(64)});assert.equal(forged.status,403);
 }finally{env.DB.sqlite.close()}
});
test('concurrent bootstrap and credential submissions have one winner; username collisions do not destroy setup',async()=>{
 const env=environment();try{
  const pc=deviceIdentity(env),body=enrollment(pc,await claim(env,pc));
  const enrollments=await Promise.all(Array.from({length:4},()=>post(env,'/api/setup/enroll',body)));
  assert.equal(enrollments.filter(x=>x.status===201).length,1);assert.equal(enrollments.filter(x=>x.status===409).length,3);
  const account=await enrollments.find(x=>x.status===201).json(),login=await post(env,'/api/setup/session',{ticket:account.ticket}),cookie=login.headers.get('set-cookie').split(';')[0];
  seedUser(env,'occupied');assert.equal((await post(env,'/api/setup/credentials',{username:'occupied',password:'Owner-long-password-1234!'},cookie)).status,409);
  const changes=await Promise.all(Array.from({length:4},(_,i)=>post(env,'/api/setup/credentials',{username:'winner-'+i,password:'Owner-long-password-1234!'},cookie)));
  assert.equal(changes.filter(x=>x.status===200).length,1);assert.ok(changes.every(x=>[200,401,409].includes(x.status)));
 }finally{env.DB.sqlite.close()}
});
test('screen lease proof, owner authorization, demand, frame privacy, pause and recovered identity revocation',async()=>{
 const env=environment();try{
  const owner=seedUser(env,'screen-owner'),other=seedUser(env,'screen-other'),pc=seedDevice(env,owner);
  const body={provisionDeviceId:pc.deviceId,requestId:randomUUID(),eventTime:Math.floor(Date.now()/1000)};
  body.signature=sign('sha256',Buffer.from(JSON.stringify(['linsumi-device-request-v1','screen-lease',pc.deviceId,body.requestId,body.eventTime])+'\n'),{key:pc.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const leaseResponse=await post(env,'/api/screen/lease',body);assert.equal(leaseResponse.status,201);const lease=await leaseResponse.json();
  assert.equal((await post(env,'/api/screen/lease',body)).status,403,'lease proof cannot replay');
  const url='/api/screen/'+pc.logicalDeviceId;
  assert.equal((await req(env,url+'/status',{cookie:other.cookie})).status,404);
  assert.equal((await req(env,url+'/frame')).status,401);
  assert.equal((await req(env,url+'/status',{cookie:owner.cookie})).status,200);
  const viewerId=randomUUID(),headers={'x-monitor-viewer':viewerId};
  assert.equal((await post(env,url+'/play',{viewerId})).status,401);
  assert.equal((await post(env,url+'/play',{viewerId},other.cookie)).status,404);
  assert.equal((await req(env,url+'/play',{method:'POST',body:{viewerId},cookie:owner.cookie,headers:{origin:'https://foreign.test'}})).status,403);
  assert.equal((await post(env,url+'/play',{viewerId:'invalid'},owner.cookie)).status,400);
  assert.equal((await req(env,url+'/play',{cookie:owner.cookie})).status,405);
  const hub=env.SCREEN_HUB.get(pc.logicalDeviceId);
  const demand=async()=>await (await hub.fetch(new Request('https://hub/agent/demand',{headers:{authorization:'Bearer '+lease.token}}))).json();
  assert.equal((await demand()).viewing,false,'GET status does not start sharing');
  assert.equal((await post(env,url+'/play',{viewerId},owner.cookie)).status,201);
  assert.equal((await demand()).viewing,true);
  const jpeg=new Uint8Array(40);jpeg.set([255,216,255]);jpeg.set([255,217],38);
  const frame=()=>hub.fetch(new Request('https://hub/agent/frame',{method:'POST',headers:{authorization:'Bearer '+lease.token,'x-frame-sequence':'1'},body:jpeg}));
  assert.equal((await frame()).status,200);assert.equal((await frame()).status,409,'frame sequence cannot replay');
  const visible=await req(env,url+'/frame',{cookie:owner.cookie,headers});assert.equal(visible.status,200);assert.equal(visible.headers.get('content-type'),'image/jpeg');
  await hub.fetch(new Request('https://hub/agent/status',{method:'POST',headers:{authorization:'Bearer '+lease.token},body:JSON.stringify({state:'paused'})}));
  assert.equal((await req(env,url+'/frame',{cookie:owner.cookie,headers})).status,204,'paused clears frame');
  assert.equal((await post(env,url+'/stop',{viewerId},owner.cookie)).status,200);assert.equal((await demand()).viewing,false);
  assert.equal((await post(env,url+'/play',{viewerId},owner.cookie)).status,409,'delayed Play cannot undo Stop');
  env.DB.sqlite.prepare('UPDATE monitor_devices SET provision_device_id=? WHERE id=?').run(randomUUID(),pc.logicalDeviceId);
  await req(env,url+'/status',{cookie:owner.cookie});assert.equal((await hub.fetch(new Request('https://hub/agent/demand',{headers:{authorization:'Bearer '+lease.token}}))).status,401);
 }finally{env.DB.sqlite.close()}
});
test('friendly labels never describe Observe as an edit, strip private context and require actual verification for completed cells',()=>{
 const args={text:'secret',_monitor:{application:'excel',operation:'write',target:'A2'}};
 const observed=actionContext('desktop__Observe',args);assert.equal(describeAction('desktop__Observe',observed),'Đang kiểm tra Excel trước khi thao tác ô A2');
 const typed=actionContext('desktop__Type',args);assert.equal(describeAction('desktop__Type',typed),'Đang nhập dữ liệu vào ô A2');
 assert.ok(describeAction('desktop__Type',typed,'completed').includes('chưa xác nhận'));assert.ok(!JSON.stringify(typed).includes('secret'));
 assert.equal(actionContext('desktop__Act',{tool:'Type',arguments:{text:'secret'}}).operation,'write');
 assert.equal(actionContext('file_write_preview',{content:'secret'}).operation,'inspect');
 assert.deepEqual(stripActionContext(args),{text:'secret'});
 const verified=actionContext('excel__set_cell',args,{structuredContent:{verified:true,range:'A2'}});assert.equal(describeAction('excel__set_cell',verified,'completed'),'Đã cập nhật ô A2');
 assert.ok(withActionSchema({name:'desktop__Type',inputSchema:{type:'object',properties:{text:{type:'string'}}}}).inputSchema.properties._monitor);
});

import {readonlyRegistry} from '../src/readonly-registry.mjs';
test('real provisioning registry adapter exposes SELECT reads only',async()=>{
 const binding=readonlyRegistry({prepare:()=>({bind:()=>({first:async()=>({ready:true}),all:async()=>({results:[]}),run:()=>{throw Error('write')}})})});
 assert.deepEqual(await binding.prepare('SELECT phase FROM device_registrations WHERE device_id=?').bind('fixture').first(),{ready:true});
 assert.equal(binding.prepare('SELECT phase FROM device_registrations').bind().run,undefined);
 for(const sql of ['DELETE FROM device_registrations','UPDATE device_registrations SET phase=1','SELECT 1; DELETE FROM device_registrations'])assert.throws(()=>binding.prepare(sql),/read-only/);
});
