import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {requestMonitorClaim} from '../client/request-claim.mjs';
import {verifyClaimProof,claimProofMessage} from '../src/device-api.mjs';

test('PC pairing client uses existing signing identity without exposing private key',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const identity={deviceId:randomUUID(),publicKey:publicKey.export({format:'jwk'}),
    privateKeyPem:privateKey.export({type:'pkcs8',format:'pem'}).toString()};
  const challengeId=randomUUID(),nonce='a'.repeat(64);
  const fetchFn=async (url,opts)=>{
    assert.equal(opts.method,'POST');
    assert.ok(!opts.body.includes('BEGIN PRIVATE KEY'));
    const body=JSON.parse(opts.body);
    assert.equal(body.provisionDeviceId,identity.deviceId);
    if(new URL(url).pathname==='/api/device-challenges')return new Response(
      JSON.stringify({challengeId,nonce}),{status:201});
    assert.equal(body.challengeId,challengeId);
    assert.equal(body.nonce,nonce);
    assert.equal(await verifyClaimProof(body.publicKey,body.signature,
      claimProofMessage(body.provisionDeviceId,body.challengeId,body.nonce)),true);
    return new Response(JSON.stringify({claimCode:'b'.repeat(32),expiresAt:123456}),{status:201});
  };
  const result=await requestMonitorClaim({baseUrl:'http://127.0.0.1:18765',identity,fetchFn});
  assert.deepEqual(result,{claimCode:'b'.repeat(32),expiresAt:123456});
  await assert.rejects(()=>requestMonitorClaim({baseUrl:'http://evil.example',identity,fetchFn}),
    /HTTPS/);
});
