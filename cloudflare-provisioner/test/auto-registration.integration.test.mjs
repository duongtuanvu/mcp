import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import worker from '../src/worker.mjs';

const mkDevice=()=>{const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return {
  deviceId:randomUUID(),privateKey:pair.privateKey,publicKey:pair.publicKey.export({format:'jwk'})
};};
const makeMessage=(id,port,ch)=>['mcp-v2-register-v1',id,String(port),ch.challengeId,ch.nonce].join('\n')+'\n';

class MockD1{
  devices=new Map(); challenges=new Map(); legacy=new Map();
  prepare(sql){
    return {bind:(...a)=>({
      run:async()=>this.execute(sql,a),
      first:async()=>this.execute(sql,a,true)
    })};
  }
  execute(sql,a,first=false){
    const s=sql.replace(/\s+/g,' ').toLowerCase();
    const changes=n=>({meta:{changes:n}});
    if(s.startsWith('insert into registration_challenges')){
      const [id,deviceId,keyHash,nonceHash,ipBucket,createdAt,expiresAt,_bucket,after,max]=a;
      if([...this.challenges.values()].filter(x=>x.ip_bucket===ipBucket&&x.created_at>after).length>=max)return changes(0);
      this.challenges.set(id,{challenge_id:id,device_id:deviceId,key_hash:keyHash,
        nonce_hash:nonceHash,ip_bucket:ipBucket,created_at:createdAt,expires_at:expiresAt,consumed_at:0});
      return changes(1);
    }
    if(s.startsWith('update registration_challenges set consumed_at')){
      const [now,id,deviceId,keyHash,nonceHash,at]=a;
      const c=this.challenges.get(id);
      if(!c||c.consumed_at!==0||c.device_id!==deviceId||c.key_hash!==keyHash||
         c.nonce_hash!==nonceHash||c.expires_at<at)return changes(0);
      c.consumed_at=now;return changes(1);
    }
    if(s.startsWith('insert or ignore into device_registrations')){
      const [deviceId,key,keyHash,ipBucket,day,port,maxAll,_bucket,_day,maxIp]=a;
      if(this.devices.has(deviceId)||this.devices.size>=maxAll ||
        [...this.devices.values()].filter(x=>x.ip_bucket===ipBucket&&x.registered_day===day).length>=maxIp)return changes(0);
      this.devices.set(deviceId,{device_id:deviceId,public_key:key,key_hash:keyHash,
        ip_bucket:ipBucket,registered_day:day,gateway_port:port,phase:'new',lease_until:0,tunnel_id:null});
      return changes(1);
    }
    if(s.startsWith('select * from device_registrations'))return this.devices.get(a[0])||null;
    if(s.startsWith("update device_registrations set phase='building'")){
      const [lease,id,now]=a,r=this.devices.get(id);
      if(!r||(r.phase==='building'&&r.lease_until>=now))return changes(0);
      r.phase='building';r.lease_until=lease;return changes(1);
    }
    if(s.startsWith('update device_registrations set tunnel_id=')){
      const [tunnelId,host,id]=a,r=this.devices.get(id);
      if(!r||r.tunnel_id)return changes(0);
      r.tunnel_id=tunnelId;r.hostname=host;return changes(1);
    }
    if(s.startsWith("update device_registrations set phase='ready'")||
      s.startsWith("update device_registrations set phase='error'")){
      const r=this.devices.get(a[0]);if(!r)throw Error('Missing row');
      r.phase=s.includes("phase='ready'")?'ready':'error';r.lease_until=0;return changes(1);
    }
    throw Error('Unexpected mocked SQL: '+sql);
  }
}
function harness({ip='203.0.113.23',db=new MockD1(),cloudflareFail=false,orphan=false,collision=false}={}){
  const calls=[],tunnels=new Map(),dns=new Map();
  const env={DB:db,CF_API_TOKEN:'fake',CF_ACCOUNT_ID:'account',CF_ZONE_ID:'zone',DOMAIN:'linhsumi.io.vn'};
  if(orphan)tunnels.set('mcp-'+orphan.replaceAll('-',''),'44ca3a5c-50d8-4450-9136-cc95b33c1e02');
  const api=async (url,options={})=>{
    const u=new URL(url),method=options.method||'GET',part=u.pathname;
    calls.push({method,path:part});
    assert.equal(u.hostname,'api.cloudflare.com');
    if(cloudflareFail&&method==='POST'&&part.endsWith('/cfd_tunnel'))
      return new Response('{}',{status:500});
    let value={};
    if(part.endsWith('/cfd_tunnel')&&method==='GET'){
      const name=u.searchParams.get('name');
      value=tunnels.has(name)?[{name,id:tunnels.get(name),config_src:'cloudflare'}]:[];
    }else if(part.endsWith('/cfd_tunnel')&&method==='POST'){
      const name=JSON.parse(options.body).name;
      assert.equal(tunnels.has(name),false,'No duplicate Cloudflare Tunnel create');
      const tid=randomUUID();tunnels.set(name,tid);value={id:tid};
    }else if(part.endsWith('/configurations')&&method==='PUT'){
      const config=JSON.parse(options.body).config;
      assert.match(config.ingress[0].service,/^http:\/\/127\.0\.0\.1:(8386|8387)$/);
    }else if(part.endsWith('/dns_records')&&method==='GET'){
      const h=u.searchParams.get('name');
      value=dns.has(h)?[{content:collision?'foreign.cfargotunnel.com':dns.get(h)}]:[];
    }else if(part.endsWith('/dns_records')&&method==='POST'){
      const r=JSON.parse(options.body);if(dns.has(r.name))throw Error('Duplicate DNS create');
      dns.set(r.name,r.content);value={id:randomUUID()};
    }else if(part.endsWith('/token')&&method==='GET'){value='t'.repeat(128);}
    else throw Error('Unexpected Cloudflare: '+method+' '+part);
    return new Response(JSON.stringify({success:true,result:value}),{status:200});
  };
  const post=(route,payload)=>worker.fetch(new Request('https://setup.linhsumi.io.vn'+route,
    {method:'POST',headers:{'content-type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify(payload)}),env);
  const challenge=async d=>{
    const response=await post('/api/challenge',{deviceId:d.deviceId,publicKey:d.publicKey});
    assert.equal(response.status,200);
    return response.json();
  };
  const registration=(d,ch,port=8386,overrides={})=>{
    const signature=sign('sha256',Buffer.from(makeMessage(d.deviceId,port,ch)),
      {key:d.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
    return post('/api/register',{deviceId:d.deviceId,publicKey:d.publicKey,
      gatewayPort:port,challengeId:ch.challengeId,nonce:ch.nonce,signature,...overrides});
  };
  return {db,calls,tunnels,dns,api,post,challenge,registration};
}
async function withMock(h,fn){
  const old=globalThis.fetch;globalThis.fetch=h.api;
  try{await fn();}finally{globalThis.fetch=old;}
}
test('Auto-registration: valid signature, CNAME, ingress, stable identity and Tunnel over 100 reruns',async()=>{
  const h=harness(),d=mkDevice();
  await withMock(h,async()=>{
    const first=await h.registration(d,await h.challenge(d));
    assert.equal(first.status,200,await first.clone().text());
    const original=await first.json();
    assert.equal(original.gatewayPort,8386);
    for(let i=0;i<100;i++){
      const current=await h.registration(d,await h.challenge(d));
      assert.equal(current.status,200,'repeat '+i);
      assert.equal((await current.json()).tunnelId,original.tunnelId);
    }
  });
  assert.equal(h.db.devices.size,1);
  assert.equal(h.tunnels.size,1);
  assert.equal(h.dns.size,1);
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/cfd_tunnel')).length,1);
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/dns_records')).length,1);
});
test('Auto-registration: valid signed proof survives client IP changes between challenge and registration',async()=>{
  const db=new MockD1(),first=harness({ip:'203.0.113.23',db}),second=harness({ip:'198.51.100.42',db});
  const device=mkDevice();
  const ch=await first.challenge(device);
  await withMock(second,async()=>{
    const result=await second.registration(device,ch);
    assert.equal(result.status,200,await result.clone().text());
  });
  assert.equal(db.devices.size,1);
});
test('Auto-registration: signed challenge may be consumed only once',async()=>{
  const h=harness(),d=mkDevice();
  await withMock(h,async()=>{
    const ch=await h.challenge(d);
    assert.equal((await h.registration(d,ch)).status,200);
    assert.equal((await h.registration(d,ch)).status,403);
  });
});
test('Auto-registration: private key of another device cannot claim identity',async()=>{
  const h=harness(),a=mkDevice(),b=mkDevice();
  await withMock(h,async()=>{
    const ch=await h.challenge(a);
    const forged=await h.registration(b,ch,8386,{deviceId:a.deviceId,publicKey:a.publicKey});
    assert.equal(forged.status,403);
    assert.equal(h.db.devices.size,0);
  });
});
test('Auto-registration: key substitution on the same device ID refused',async()=>{
  const h=harness(),a=mkDevice(),b=mkDevice();
  await withMock(h,async()=>{
    assert.equal((await h.registration(a,await h.challenge(a))).status,200);
    b.deviceId=a.deviceId;
    assert.equal((await h.registration(b,await h.challenge(b))).status,403);
  });
});
test('Auto-registration: concurrent requests never create duplicate Tunnel',async()=>{
  const h=harness(),d=mkDevice();
  await withMock(h,async()=>{
    const [a,b]=await Promise.all([h.challenge(d),h.challenge(d)]);
    const results=await Promise.all([h.registration(d,a),h.registration(d,b)]);
    assert.ok(results.some(r=>r.status===200));
    assert.ok(results.every(r=>r.status===200||r.status===409));
  });
  assert.equal(h.tunnels.size,1);
  assert.equal(h.dns.size,1);
});
test('Auto-registration: cannot reconfigure gateway port on repeated registration',async()=>{
  const h=harness(),d=mkDevice();
  await withMock(h,async()=>{
    assert.equal((await h.registration(d,await h.challenge(d),8386)).status,200);
    assert.equal((await h.registration(d,await h.challenge(d),8387)).status,409);
  });
});
test('Auto-registration: public API rejects invalid signatures and ports without Cloudflare calls',async()=>{
  const h=harness(),d=mkDevice();
  await withMock(h,async()=>{
    for(const port of [80,0,443,65535,'8386']){
      const ch=await h.challenge(d);
      const result=await h.registration(d,ch,port);
      assert.equal(result.status,400);
    }
    const ch=await h.challenge(d);
    assert.equal((await h.registration(d,ch,8386,{signature:'X'.repeat(86)})).status,403);
    assert.equal(h.calls.length,0);
  });
});
test('Auto-registration: only 3 new devices per source IP per day',async()=>{
  const h=harness();
  await withMock(h,async()=>{
    for(let i=0;i<4;i++){
      const d=mkDevice(),res=await h.registration(d,await h.challenge(d));
      assert.equal(res.status,i===3?429:200);
    }
  });
  assert.equal(h.db.devices.size,3);
});
test('Auto-registration: orphaned named Tunnel is reclaimed after D1 write loss',async()=>{
  const d=mkDevice(),h=harness({orphan:d.deviceId});
  await withMock(h,async()=>{
    assert.equal((await h.registration(d,await h.challenge(d))).status,200);
  });
  assert.equal(h.tunnels.size,1);
  assert.equal(h.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/cfd_tunnel')).length,0);
});
test('Auto-registration: Cloudflare failure leaves stable identity for retry',async()=>{
  const h=harness({cloudflareFail:true}),d=mkDevice();
  await withMock(h,async()=>{
    assert.equal((await h.registration(d,await h.challenge(d))).status,502);
  });
  assert.equal(h.db.devices.get(d.deviceId).phase,'error');
});
test('Auto-registration: challenge rate limit stops spamming DB',async()=>{
  const h=harness(),d=mkDevice();
  for(let i=0;i<30;i++)assert.equal((await h.post('/api/challenge',{deviceId:d.deviceId,publicKey:d.publicKey})).status,200);
  const last=await h.post('/api/challenge',{deviceId:d.deviceId,publicKey:d.publicKey});
  assert.equal(last.status,429);
  assert.equal(h.db.challenges.size,30);
});
