#!/usr/bin/env node
// Fully automatic, idempotent per-installation device registration.
// No activation file, provisioning admin key or Cloudflare API key on this PC.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {generateKeyPairSync,randomUUID,sign as signData} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {saveHttps,ensureHttpsBinary} from '../../installer/https.mjs';
import {atomicWrite,protectKeyWindows} from '../../installer/shared.mjs';
import {inspectWindowsTunnelService} from '../../installer/windows-tunnel-service.mjs';
import {oauthStatus,setupOauth} from '../../mcp-gateway/oauth.mjs';
import {gatewayPort} from '../../mcp-gateway/port-config.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const secrets=path.join(root,'extensions','secrets');
const identityFile=path.join(secrets,'device.json');
const passphraseFile=path.join(secrets,'oauth-passphrase');
const configFile=path.join(root,'extensions','provision','public-config.json');
const resultFile=path.join(root,'extensions','provision','device-info.json');
const legacyActivationFile=path.join(root,'extensions','activation-code.txt');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const validUuid=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id||'');
const validPrivate=id=>validUuid(id?.deviceId)&&typeof id.privateKeyPem==='string'&&
  id.privateKeyPem.includes('BEGIN PRIVATE KEY')&&id.publicKey?.kty==='EC'&&id.publicKey?.crv==='P-256';
async function identity(){
  await fsp.mkdir(secrets,{recursive:true,mode:0o700});
  if(fs.existsSync(identityFile)){
    const existing=JSON.parse(await fsp.readFile(identityFile,'utf8'));
    if(!validPrivate(existing))throw Error(
      'Existing legacy/incomplete device identity cannot be converted automatically; keep the original files and migrate manually');
    return existing;
  }
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const value={
    deviceId:randomUUID(),
    publicKey:pair.publicKey.export({format:'jwk'}),
    privateKeyPem:pair.privateKey.export({format:'pem',type:'pkcs8'}).toString()
  };
  await fsp.writeFile(identityFile,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600});
  await protectKeyWindows(identityFile);
  return value;
}
function expectedHost(id){return 'pc-'+id.replaceAll('-','').toLowerCase()+'.linhsumi.io.vn';}
function validatedExisting(localIdentity,https,stored,port){
  if(!validUuid(localIdentity?.deviceId)||
    (typeof localIdentity.deviceKey!=='string'&&!validPrivate(localIdentity)))return false;
  const host=expectedHost(localIdentity.deviceId);
  return https.active==='cloudflare'&&https.providers?.cloudflare?.hostname===host
    &&stored?.deviceId===localIdentity.deviceId
    &&stored?.hostname===host
    &&stored?.mcpUrl==='https://'+host+'/mcp'
    &&stored?.gatewayPort===port
    &&typeof stored?.tunnelId==='string'&&stored.tunnelId.length>0;
}
async function requestJson(base,route,body){
  const response=await fetch(new URL(route,base),{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(45000)
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok){
    const error=Error('Registration '+route+' failed (HTTP '+response.status+'): '+String(data?.error||'unknown'));
    error.status=response.status;error.code=data?.error;error.retryable=data?.retryable===true;
    throw error;
  }
  return data;
}
async function register(base,device,port){
  for(let attempt=0;attempt<5;attempt++){
    const challenge=await requestJson(base,'/api/challenge',{
      deviceId:device.deviceId,publicKey:device.publicKey
    });
    if(typeof challenge?.nonce!=='string'||typeof challenge?.challengeId!=='string')
      throw Error('Provision Worker returned malformed challenge');
    const message=['mcp-v2-register-v1',device.deviceId,String(port),
      challenge.challengeId,challenge.nonce].join('\n')+'\n';
    const signature=signData('sha256',Buffer.from(message),{
      key:device.privateKeyPem,dsaEncoding:'ieee-p1363'
    }).toString('base64url');
    try{
      return await requestJson(base,'/api/register',{
        deviceId:device.deviceId,publicKey:device.publicKey,gatewayPort:port,
        challengeId:challenge.challengeId,nonce:challenge.nonce,signature
      });
    }catch(error){
      if(error.status!==409||error.code!=='already_provisioning'||attempt===4)throw error;
      await sleep(1300*(attempt+1));
    }
  }
  throw Error('Registration retries exhausted');
}
async function main(){
  if(root.toLowerCase()==='d:\\mcp')throw Error('Refusing activation inside live D:\\mcp');
  if(!fs.existsSync(path.join(root,'mcp-gateway','oauth.mjs')))throw Error('Missing OAuth gateway');
  if(fs.existsSync(path.join(root,'tunnel-client','settings.json')))
    throw Error('An existing OpenAI tunnel is configured: refusing to repurpose it');
  const port=gatewayPort();
  const existingHttps=path.join(root,'https-tunnel','settings.json');
  if(fs.existsSync(existingHttps)){
    const https=JSON.parse(await fsp.readFile(existingHttps,'utf8'));
    const localIdentity=JSON.parse(await fsp.readFile(identityFile,'utf8'));
    const stored=fs.existsSync(resultFile)?JSON.parse(await fsp.readFile(resultFile,'utf8')):null;
    const host=expectedHost(localIdentity.deviceId);
    if(https.active!=='cloudflare'||https.providers?.cloudflare?.hostname!==host)
      throw Error('Foreign Tunnel exists; refusing to adopt or overwrite another device');
    if(stored && !validatedExisting(localIdentity,https,stored,port))
      throw Error('Existing Tunnel metadata does not match device identity and saved port');
    if(stored&&oauthStatus().enabled&&fs.existsSync(passphraseFile)){
      console.log('[READY] Device already registered: '+host);
      console.log('[READY] Existing Cloudflare Tunnel, OAuth and device identity preserved');
      return;
    }
    if(!validPrivate(localIdentity))throw Error('Cannot auto-migrate an incomplete legacy activation');
    console.log('[RECOVER] Existing Tunnel from this PC; completing interrupted installation');
  }
  // This PC1-only side-by-side test must never adopt the original Cloudflared Windows Service.
  const originalDevTest=root.toLowerCase()==='d:\\mcp-all-in-one-v2'
    &&process.env.MCP_V2_PC1_TUNNEL_TEST==='1'
    &&process.env.MCP_GATEWAY_TEST_MODE==='1'
    &&process.env.MCP_GATEWAY_PORT==='31877';
  const isolatedZipTest=process.env.MCP_V2_PARALLEL_TEST==='1'
    &&root.toLowerCase()!=='d:\\mcp'
    &&root.toLowerCase()!=='d:\\mcp-all-in-one-v2';
  const sideBySideTest=originalDevTest||isolatedZipTest;
  if(process.platform==='win32'&&inspectWindowsTunnelService('cloudflare').installed){
    if(!sideBySideTest)throw Error('Existing Cloudflared Windows service detected; refusing to change it');
    console.log('[TEST] Existing production Cloudflared Windows Service is untouched');
  }
  const config=JSON.parse(await fsp.readFile(configFile,'utf8'));
  const base=new URL(config.provisioningUrl);
  if(base.protocol!=='https:'||!base.hostname||base.username||base.password)
    throw Error('Invalid HTTPS provisioning endpoint');
  const device=await identity();
  const result=await register(base,device,port);
  if(result?.deviceId!==device.deviceId||result.hostname!==expectedHost(device.deviceId)
     ||result.mcpUrl!=='https://'+result.hostname+'/mcp'||result.gatewayPort!==port
     ||typeof result.tunnelToken!=='string'||result.tunnelToken.length<50
     ||typeof result.tunnelId!=='string'||!result.tunnelId)
    throw Error('Untrusted registration response');
  const binary=await ensureHttpsBinary('cloudflare');
  await saveHttps('cloudflare',result.hostname,result.tunnelToken,{binary});
  const existingOAuth=oauthStatus().enabled;
  if(!existingOAuth||!fs.existsSync(passphraseFile)){
    if(existingOAuth&&fs.existsSync(resultFile))
      throw Error('OAuth passphrase missing from a complete installation; manual recovery required');
    const passphrase=setupOauth({rotate:existingOAuth});
    await fsp.writeFile(passphraseFile,passphrase+'\n',{flag:'wx',mode:0o600});
    await protectKeyWindows(passphraseFile);
  }
  await atomicWrite(resultFile,JSON.stringify({
    deviceId:device.deviceId,hostname:result.hostname,mcpUrl:result.mcpUrl,
    tunnelId:result.tunnelId,gatewayPort:port
  },null,2)+'\n');
  if(fs.existsSync(legacyActivationFile))await fsp.rm(legacyActivationFile,{force:true}).catch(()=>{});
  console.log('[READY] Auto-registered device: '+result.hostname+' -> 127.0.0.1:'+port);
  console.log('[READY] OAuth MCP URL '+result.mcpUrl);
  console.log('[NEXT] Core Windows Service and interactive GUI Agent');
}
main().catch(error=>{console.error('[ERROR] '+String(error.message||error));process.exitCode=1;});
