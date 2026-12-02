import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
let Miniflare,build;try{({Miniflare}=await import('miniflare'));({build}=await import('esbuild'));}catch{}
test('Product API: default free, explicit admin, expiry, cross-profile access and audit',{skip:!Miniflare||!build,timeout:120000},async()=>{
 const bundle=await build({entryPoints:[fileURLToPath(new URL('../worker/index.ts',import.meta.url))],bundle:true,format:'esm',target:'es2022',write:false,logLevel:'silent'});
 const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-10-01',d1Databases:{DB:'product-test'},bindings:{AUTH_PEPPER:'p'.repeat(64),PRODUCT_ADMIN_IDS:admin}});
 const cookies={};
 const call=async(actor,path,method='GET',body)=>{
  const r=await mf.dispatchFetch('https://game.test/api/'+path,{method,headers:{Origin:'https://game.test',...(cookies[actor]?{Cookie:cookies[actor]}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const cookie=r.headers.get('set-cookie');if(cookie)cookies[actor]=cookie.split(';')[0];return {status:r.status,data:await r.json()};
 };
 try{
  const db=await mf.getD1Database('DB');
  for(const f of ['0001_init.sql','0002_profiles_modes_state.sql','0003_contact.sql','0004_classrooms.sql','0005_product.sql']){
   const sql=(await fs.readFile(new URL('../migrations/'+f,import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n').split(';').map(s=>s.trim()).filter(Boolean);
   for(const stmt of sql)await db.prepare(stmt).run();
  }
  const password='Monster-Math-2026!';
  const a=await call('initial','auth/register','POST',{email:'admin@example.test',password});assert.equal(a.status,201);
  await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(a.data.user.id).run();
  await db.prepare('UPDATE users SET id=? WHERE id=?').bind(admin,a.data.user.id).run();
  assert.equal((await call('admin','auth/login','POST',{email:'admin@example.test',password})).status,200);
  const p=await call('parent','auth/register','POST',{email:'parent@example.test',password});
  const other=await call('other','auth/register','POST',{email:'other@example.test',password});
  assert.equal(p.status,201);assert.equal(other.status,201);
  assert.equal((await call('anon','product/status')).status,401);
  assert.deepEqual((await call('parent','product/status')).data,{plan:'free',expiresAt:null,admin:false,billingEnabled:false});
  assert.equal((await call('admin','product/status')).data.admin,true);
  const profile=await call('parent','profiles','POST',{name:'Fixture',grade:3,difficulty:'medium',subject:0});assert.equal(profile.status,201);
  const id=profile.data.profile.id,userId=p.data.user.id;
  const path='product/weekly-plan?profileId='+id;
  assert.equal((await call('parent',path)).status,403);
  const body={userId,action:'grant',days:30,confirm:true};
  assert.equal((await call('parent','product/admin/entitlement','POST',body)).status,403);
  assert.equal((await call('other','product/admin/lookup','POST',{email:'parent@example.test'})).status,403);
  assert.equal((await call('admin','product/admin/entitlement','POST',{...body,userId:admin})).status,403);
  assert.equal((await call('admin','product/admin/entitlement','POST',{...body,days:366})).status,400);
  assert.equal((await call('admin','product/admin/entitlement','POST',body)).status,200);
  const result=await call('parent',path);assert.equal(result.status,200);assert.equal(result.data.tasks.length,7);
  await call('admin','product/admin/entitlement','POST',{...body,userId:other.data.user.id});
  assert.equal((await call('other',path)).status,404);
  const lookup=await call('admin','product/admin/lookup','POST',{email:'parent@example.test'});
  assert.equal(lookup.data.plan,'premium');assert.equal(lookup.data.audit.length,1);
  await db.prepare('UPDATE product_entitlements SET expires_at=? WHERE user_id=?').bind(Date.now()-1,userId).run();
  assert.equal((await call('parent',path)).status,403);
  assert.equal((await call('admin','product/admin/entitlement','POST',{userId,action:'revoke',confirm:true})).status,200);
  assert.equal((await call('parent','product/status')).data.plan,'free');
  assert.equal((await call('admin','product/admin/lookup','POST',{email:'parent@example.test'})).data.audit.length,2);
  assert.equal((await call('parent','auth/delete-account','POST',{password})).status,200);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM product_entitlement_audit WHERE target_id=?').bind(userId).first()).n,0);
 }finally{await mf.dispose();}
});
