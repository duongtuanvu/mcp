import test from 'node:test';
import assert from 'node:assert/strict';
import {hashText,makeHostname} from '../src/worker.mjs';
import worker from '../src/worker.mjs';
const id='b5603883-1456-4627-81da-a185212b7d54',id2='aa603883-1456-4627-81da-a185212b7d55';
const code='a'.repeat(64),key='b'.repeat(64),tunnel='44444444-4444-4444-8444-444444444444';
class DB {
  rows=new Map();
  prepare(sql){return {bind:(...a)=>({
    first:async()=>this.query(sql,a,true),
    run:async()=>this.query(sql,a,false)
  })};}
  query(sql,a,first){
    const s=sql.replace(/\s+/g,' ').toLowerCase();
    if(s.startsWith('select *'))return this.rows.get(a[0])||null;
    if(s.startsWith('insert into')){this.rows.set(a[0],{code_hash:a[0],device_id:null,device_key_hash:null,tunnel_id:null,phase:'new',lease_until:0});return {meta:{changes:1}};}
    if(s.includes('set device_id=')){const r=this.rows.get(a[2]);if(!r||r.device_id)return {meta:{changes:0}};r.device_id=a[0];r.device_key_hash=a[1];return {meta:{changes:1}};}
    if(s.includes("phase='building'")){const r=this.rows.get(a[1]);if(!r||r.phase==='building'&&r.lease_until>=a[2])return {meta:{changes:0}};r.phase='building';r.lease_until=a[0];return {meta:{changes:1}};}
    if(s.includes('set tunnel_id=')){const r=this.rows.get(a[2]);if(r&&!r.tunnel_id){r.tunnel_id=a[0];r.hostname=a[1];return {meta:{changes:1}};}return {meta:{changes:0}};}
    if(s.includes("phase='ready'")||s.includes("phase='error'")){const r=this.rows.get(a[0]);r.phase=s.includes("phase='ready'")?'ready':'error';r.lease_until=0;return {meta:{changes:1}};}
    throw Error('Unhandled mocked SQL');
  }
}
function harness({collision=false,cloudflareFail=false,existingTunnel=false,multipleTunnels=false,expectedPort=31876}={}){
  const db=new DB(),calls=[];let dns=false;
  const env={DB:db,CF_API_TOKEN:'fake',CF_ACCOUNT_ID:'account',CF_ZONE_ID:'zone',DOMAIN:'linhsumi.io.vn',GATEWAY_ORIGIN:'http://127.0.0.1:31876',PROVISION_ADMIN_KEY:'z'.repeat(64)};
  const api=async (url,options={})=>{
    const u=new URL(url),method=options.method||'GET';calls.push({method,url:u.pathname});
    assert.equal(u.hostname,'api.cloudflare.com');
    if(cloudflareFail&&method==='POST'&&u.pathname.endsWith('/cfd_tunnel'))return new Response('{}',{status:500});
    let value;
    if(method==='GET'&&u.pathname.endsWith('/cfd_tunnel')){
      const match={id:tunnel,name:'mcp-'+id.replaceAll('-',''),config_src:'cloudflare'};
      value=multipleTunnels?[match,{...match,id:'second-tunnel'}]:existingTunnel?[match]:[];
    }
    else if(method==='POST'&&u.pathname.endsWith('/cfd_tunnel'))value={id:tunnel};
    else if(method==='PUT'&&u.pathname.endsWith('/configurations')){
      const ingress=JSON.parse(options.body).config.ingress;
      assert.equal(ingress[0].hostname,makeHostname(id,'linhsumi.io.vn'));
      assert.equal(ingress[0].service,'http://127.0.0.1:'+expectedPort);
      value={};
    }else if(method==='GET'&&u.pathname.endsWith('/dns_records'))value=collision?[{content:'other.cfargotunnel.com'}]:dns?[{content:tunnel+'.cfargotunnel.com'}]:[];
    else if(method==='POST'&&u.pathname.endsWith('/dns_records')){dns=true;value={id:'dns'};}
    else if(method==='GET'&&u.pathname.endsWith('/token'))value='t'.repeat(128);
    else throw Error('Unexpected Cloudflare API endpoint: '+u.pathname);
    return new Response(JSON.stringify({success:true,result:value}),{status:200});
  };
  const call=async (route,payload,headers={})=>worker.fetch(new Request('https://setup.linhsumi.io.vn'+route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(payload)}),env);
  const seed=async()=>db.rows.set(await hashText(code),{code_hash:await hashText(code),device_id:null,device_key_hash:null,tunnel_id:null,phase:'new',lease_until:0});
  return {db,env,calls,api,call,seed};
}
async function testWithMock(h,callback){const old=globalThis.fetch;globalThis.fetch=h.api;try{await callback();}finally{globalThis.fetch=old;}}
test('Provisioning: creates correct tunnel and DNS, retries without duplicates',async()=>{
  const h=harness();await h.seed();
  await testWithMock(h,async()=>{
    const args={activationCode:code,deviceId:id,deviceKey:key};
    const first=await h.call('/api/provision',args);assert.equal(first.status,200);
    const firstResult=await first.json();
    assert.equal(firstResult.hostname,makeHostname(id,'linhsumi.io.vn'));
    assert.equal(firstResult.mcpUrl,'https://'+firstResult.hostname+'/mcp');
    const again=await h.call('/api/provision',args);assert.equal(again.status,200);
    assert.equal(h.calls.filter(c=>c.method==='POST'&&c.url.endsWith('/cfd_tunnel')).length,1);
    assert.equal(h.calls.filter(c=>c.method==='POST'&&c.url.endsWith('/dns_records')).length,1);
    const other=await h.call('/api/provision',{...args,deviceId:id2});assert.equal(other.status,403);
  });
});
test('Provisioning: orphaned remote Tunnel is reclaimed after a lost D1 update',async()=>{
  const h=harness({existingTunnel:true});await h.seed();
  await testWithMock(h,async()=>{
    const res=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key});
    assert.equal(res.status,200);
    assert.equal((await res.json()).tunnelId,tunnel);
  });
  assert.equal(h.db.rows.get(await hashText(code)).tunnel_id,tunnel);
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.url.endsWith('/cfd_tunnel')).length,0);
});
test('Provisioning: duplicate named Tunnels must not be adopted',async()=>{
  const h=harness({multipleTunnels:true});await h.seed();
  await testWithMock(h,async()=>{
    const res=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key});
    assert.equal(res.status,502);
  });
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.url.endsWith('/cfd_tunnel')).length,0);
});
test('Provisioning: invalid activation rejects before reaching Cloudflare',async()=>{
  const h=harness();const r=await h.call('/api/provision',{activationCode:'wrong',deviceId:id,deviceKey:key});
  assert.equal(r.status,400);assert.equal(h.calls.length,0);
});
test('Provisioning: active lease prevents duplicate creation',async()=>{
  const h=harness();await h.seed();
  const row=h.db.rows.get(await hashText(code));row.device_id=id;row.device_key_hash=await hashText(key);row.phase='building';row.lease_until=Math.floor(Date.now()/1000)+100;
  await testWithMock(h,async()=>assert.equal((await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key})).status,409));
  assert.equal(h.calls.length,0);
});
test('Provisioning: DNS collision fails without replacing existing DNS',async()=>{
  const h=harness({collision:true});await h.seed();
  await testWithMock(h,async()=>assert.equal((await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key})).status,502));
  assert.equal(h.db.rows.get(await hashText(code)).phase,'error');
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.url.endsWith('/dns_records')).length,0);
});
test('Provisioning: Cloudflare failure returns safe 502',async()=>{
  const h=harness({cloudflareFail:true});await h.seed();
  await testWithMock(h,async()=>{
    const r=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key});
    assert.equal(r.status,502);assert.equal((await r.json()).error,'provision_failed');
  });
});
test('Admin activation endpoint requires owner key',async()=>{
  const h=harness();
  assert.equal((await h.call('/admin/activation',{})).status,401);
  const ok=await h.call('/admin/activation',{}, {Authorization:'Bearer '+h.env.PROVISION_ADMIN_KEY});
  assert.equal(ok.status,200);assert.match((await ok.json()).activationCode,/^[a-f0-9]{64}$/);
});
test('Provisioning: new installer sends selected 8386 and Worker uses its own local origin port',async()=>{
  const h=harness({expectedPort:8386});await h.seed();
  await testWithMock(h,async()=>{
    const response=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key,gatewayPort:8386});
    assert.equal(response.status,200);
    assert.equal((await response.json()).gatewayPort,8386);
  });
});
test('Provisioning: alternate Gateway port routes to that exact port',async()=>{
  const h=harness({expectedPort:8387});await h.seed();
  await testWithMock(h,async()=>{
    const response=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key,gatewayPort:8387});
    assert.equal(response.status,200);
    assert.equal((await response.json()).gatewayPort,8387);
  });
});
test('Provisioning: invalid or unsafe port rejected before activation claim',async()=>{
  const h=harness();await h.seed();
  for(const gatewayPort of [0,443,65535,8386.5,'8386',-2]){
    const response=await h.call('/api/provision',{activationCode:code,deviceId:id,deviceKey:key,gatewayPort});
    assert.equal(response.status,400);
  }
  assert.equal(h.db.rows.get(await hashText(code)).device_id,null);
  assert.equal(h.calls.length,0);
});
