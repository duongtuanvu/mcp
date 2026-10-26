#!/usr/bin/env node
// PC-side Monitor pairing. Reuses the provisioning identity; never sends privateKeyPem.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sign as signData} from 'node:crypto';
import {claimProofMessage} from '../src/claim-protocol.mjs';

export async function requestMonitorClaim({baseUrl, identity, fetchFn=fetch}) {
  const base = new URL(baseUrl);
  if (base.protocol!=='https:' && !(base.protocol==='http:' && ['127.0.0.1','localhost'].includes(base.hostname)))
    throw Error('Monitor endpoint must use HTTPS (or loopback HTTP for local tests)');
  if (!identity?.deviceId || !identity?.publicKey || !identity?.privateKeyPem)
    throw Error('Signed LinSuMi device identity missing; run provisioning first');
  async function post(route,payload) {
    const response=await fetchFn(new URL(route,base),{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),
      signal:AbortSignal.timeout(15000)
    });
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw Error('Monitor '+route+' rejected request: HTTP '+response.status+' '+(data.error||'unknown'));
    return data;
  }
  const publicPart={provisionDeviceId:identity.deviceId,publicKey:identity.publicKey};
  const challenge=await post('/api/device-challenges',publicPart);
  if (!challenge.challengeId || !challenge.nonce) throw Error('Invalid Monitor challenge');
  const signature=signData('sha256',Buffer.from(claimProofMessage(
      identity.deviceId,challenge.challengeId,challenge.nonce)),{
    key:identity.privateKeyPem,dsaEncoding:'ieee-p1363'
  }).toString('base64url');
  const claim=await post('/api/device-claims',{
    ...publicPart,challengeId:challenge.challengeId,nonce:challenge.nonce,signature
  });
  if (typeof claim.claimCode!=='string') throw Error('Monitor omitted claim code');
  return {claimCode:claim.claimCode,expiresAt:claim.expiresAt};
}

async function main() {
  const baseUrl=process.argv[2];
  if (!baseUrl) throw Error('Usage: node client/request-claim.mjs https://monitor.linhsumi.io.vn');
  const directory=path.dirname(fileURLToPath(import.meta.url));
  const root=path.resolve(directory,'../..');
  const identity=JSON.parse(await fs.readFile(path.join(root,'extensions','secrets','device.json'),'utf8'));
  const result=await requestMonitorClaim({baseUrl,identity});
  console.log(JSON.stringify(result)); // One-time code is intentionally shown to installer user only.
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(error=>{console.error('Monitor pairing failed:',error.message);process.exitCode=1;});
}
