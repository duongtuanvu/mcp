import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {accessConfig,createAccessVerifier} from '../worker/access-token.mjs';
const team='https://fixture.cloudflareaccess.com',aud='a'.repeat(64),config=accessConfig(team,aud);
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
const now=Math.floor(Date.now()/1000),claims={iss:team,aud:[aud],type:'app',email:'Admin@Example.test',sub:'fixture-sub',iat:now-10,nbf:now-10,exp:now+600};
const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(payload=claims,header={alg:'RS256',kid:jwk.kid},key=privateKey){
 const input=encode(header)+'.'+encode(payload);return input+'.'+sign('RSA-SHA256',Buffer.from(input),key).toString('base64url');
}
test('Only configured Cloudflare team and exact audience accepted',()=>{
 assert.ok(config);assert.equal(accessConfig(team+'/',aud).issuer,team);
 for(const host of ['https://example.test','http://fixture.cloudflareaccess.com',team+'/evil','https://fixture.cloudflareaccess.com.evil.test'])assert.equal(accessConfig(host,aud),null);
 assert.equal(accessConfig(team,''),null);
});
test('Verify real RSA signature, issuer, audience, expiry, human identity and app type; keys cached',async()=>{
 let calls=0;const verify=createAccessVerifier(async(url,opts)=>{calls++;assert.equal(url,team+'/cdn-cgi/access/certs');assert.equal(opts.redirect,'manual');return new Response(JSON.stringify({keys:[jwk]}));});
 assert.deepEqual(await verify(jwt(),config,now),{email:'admin@example.test',sub:'fixture-sub'});
 for(const changes of [{iss:'https://evil.test'},{aud:['b'.repeat(64)]},{exp:now},{nbf:now+60},{iat:now+60},{type:'org'},{sub:''},{email:undefined}]){
  assert.equal(await verify(jwt({...claims,...changes}),config,now),null);
 }
 assert.equal(await verify(jwt(claims,{alg:'none',kid:jwk.kid}),config,now),null);
 assert.equal(await verify(jwt(claims,{alg:'RS256',kid:'unknown'}),config,now),null);
 assert.equal(await verify(jwt({...claims,email:'forged@example.test'}).split('.').slice(0,2).join('.')+'.'+jwt().split('.')[2],config,now),null);
 assert.equal(await verify('invalid',config,now),null);
 assert.equal(calls,1);
});
test('Key service failure denies access',async()=>{
 const verify=createAccessVerifier(async()=>new Response('bad',{status:503}));
 assert.equal(await verify(jwt(),config,now),null);
});

test('Access verifier fails closed for JWKS redirects without following them',async()=>{
 let calls=0; const verify=createAccessVerifier(async(url,opts)=>{calls++;assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://untrusted.example.test/keys'}});});
 assert.equal(await verify(jwt(),config,now),null);assert.equal(calls,1);
});
