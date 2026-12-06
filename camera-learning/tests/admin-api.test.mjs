import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
let Miniflare,createFetchMock,build;
try{({Miniflare,createFetchMock}=await import('miniflare'));({build}=await import('esbuild'));}catch{}
test('Admin route requires signed Access identity and explicit allowlist; legacy endpoints disabled',{skip:!Miniflare||!createFetchMock||!build,timeout:120000},async()=>{
 const bundle=await build({entryPoints:[fileURLToPath(new URL('../worker/index.ts',import.meta.url))],bundle:true,format:'esm',target:'es2022',write:false,logLevel:'silent'});
 const team='https://fixture.cloudflareaccess.com',aud='a'.repeat(64),host='https://hoc.linhsumi.io.vn';
 const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',parent='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'};
 const fetchMock=createFetchMock();fetchMock.disableNetConnect();
 fetchMock.get(team).intercept({method:'GET',path:'/cdn-cgi/access/certs'}).reply(200,JSON.stringify({keys:[jwk]}),{headers:{'Content-Type':'application/json'}}).persist();
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-10-01',d1Databases:{DB:'admin-test'},bindings:{AUTH_PEPPER:'p'.repeat(64),ACCESS_ADMIN_EMAILS:'admin@example.test',ACCESS_TEAM_DOMAIN:team,ACCESS_ADMIN_AUD:aud},fetchMock});
 function token(email,changes={}){
  const now=Math.floor(Date.now()/1000),enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const input=enc({alg:'RS256',kid:jwk.kid})+'.'+enc({iss:team,aud:[aud],type:'app',email,sub:'fixture-user',iat:now-10,nbf:now-10,exp:now+600,...changes});
  return input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
 }
 const adminToken=token('admin@example.test'),parentToken=token('parent@example.test');
 const req=(path,jwt,method='GET',body,origin=host,base=host)=>mf.dispatchFetch(base+path,{method,headers:{Origin:origin,...(jwt?{'Cf-Access-Jwt-Assertion':jwt}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
 try{
  const db=await mf.getD1Database('DB');
  for(const file of ['0001_init.sql','0002_profiles_modes_state.sql','0003_contact.sql','0004_classrooms.sql','0005_product.sql','0006_admin_reporting.sql','0007_access_admin_audit.sql','0008_site_ad_settings.sql']){
   const sql=(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n').split(';').map(s=>s.trim()).filter(Boolean);
   for(const stmt of sql)await db.prepare(stmt).run();
  }
  for(const [id,email] of [[parent,'parent@example.test']])await db.prepare('INSERT INTO users(id,email,password_salt,password_hash,recovery_salt,recovery_hash,created_at,password_updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(id,email,'fixture','fixture','fixture','fixture',Date.now(),Date.now()).run();
  for(const p of ['/admin','/admin/','/admin/app.js','/admin/app.css','/api/admin/overview','/api/admin/contacts','/api/admin/ads'])assert.equal((await req(p)).status,401,p);
  assert.equal((await req('/admin/','fake')).status,403);
  assert.equal((await req('/admin/',parentToken)).status,403);
  assert.equal((await req('/admin/',token('admin@example.test',{aud:['b'.repeat(64)]}))).status,403);
  assert.equal((await req('/admin/',adminToken,'GET',undefined,host,'https://preview.example.test')).status,404);
  const page=await req('/admin/',adminToken);assert.equal(page.status,200);assert.match(page.headers.get('cache-control'),/no-store/);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(await page.text(),/Quản trị sản phẩm/);
  const stats=await req('/api/admin/overview',adminToken);assert.equal(stats.status,200);assert.equal((await stats.json()).totals.users,1);
  const action={userId:parent,action:'grant',days:30,confirm:true};
  assert.equal((await req('/api/product/admin/entitlement',adminToken,'POST',action)).status,410);
  assert.equal((await req('/api/admin/entitlement',parentToken,'POST',action)).status,403);
  assert.equal((await req('/api/admin/entitlement',adminToken,'POST',action,'https://evil.example.test')).status,403);
  assert.equal((await req('/api/admin/entitlement',adminToken,'POST',action)).status,410);
  assert.equal((await req('/api/admin/entitlement',adminToken,'POST',{...action,action:'revoke'})).status,410);
  await db.prepare('INSERT INTO product_entitlements(user_id,expires_at,updated_at) VALUES(?,?,?)').bind(parent,Date.now()+86400000,Date.now()).run();
  const info=await req('/api/admin/lookup',adminToken,'POST',{email:'parent@example.test'});assert.equal(info.status,200);assert.equal((await info.json()).plan,'free');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM product_entitlements').first()).n,1);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM product_entitlement_audit').first()).n,0);
  const d=await req('/api/admin/ads',adminToken);assert.equal(d.status,200);assert.equal((await d.json()).config.enabled,false);
  const config={enabled:true,publisherId:'ca-pub-1234567890123456',slotTop:'1234567890',slotBottom:'0987654321',pages:['home','library'],privacyReady:true};
  assert.equal((await req('/api/admin/ads',parentToken,'POST',config)).status,403);
  assert.equal((await req('/api/admin/ads',adminToken,'POST',config,'https://evil.example.test')).status,403);
  assert.equal((await req('/api/admin/ads',adminToken,'POST',{...config,publisherId:'<script>'})).status,400);
  assert.equal((await req('/api/admin/ads',adminToken,'POST',{...config,privacyReady:false})).status,400);
  const saved=await req('/api/admin/ads',adminToken,'POST',config);assert.equal(saved.status,200);assert.deepEqual((await saved.json()).config,config);
  assert.deepEqual((await (await req('/api/admin/ads',adminToken)).json()).config,config);
  // Explicit CF metadata makes the geo gate deterministic, independent of host IP.
  const publicConfig=(country,headers={},base=host)=>mf.dispatchFetch(base+'/api/ads/config',{cf:{country},headers});
  const publicRes=await publicConfig('VN');assert.equal(publicRes.status,200);
  assert.deepEqual(await publicRes.json(),config);
  assert.match(publicRes.headers.get('cache-control'),/no-store/);
  for(const r of [
   await publicConfig('US',{'CF-IPCountry':'VN'}),
   await publicConfig('XX'),
   await publicConfig('VN',{Cookie:'mm_session=fixture'}),
   await publicConfig('VN',{},'https://preview.example.test')
  ]){assert.equal(r.status,200);assert.equal((await r.json()).enabled,false);}
  const txt=await req('/ads.txt');assert.equal(txt.status,200);assert.match(await txt.text(),/^google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0/);
  assert.equal((await req('/api/admin/ads',adminToken,'POST',{...config,enabled:false})).status,200);
  assert.equal((await (await req('/api/admin/ads',adminToken)).json()).config.enabled,false);
 }finally{await mf.dispose();}
});
