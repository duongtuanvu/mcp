#!/usr/bin/env node
// Operator-only LIVE test. Creates ONE real Cloudflare Tunnel and DNS hostname.
// Stores test credentials in runtime/live-register-smoke.json for safe retry/cleanup.
// Must run with: node test/live-register-smoke.mjs --live
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const folder=path.join(root,'runtime');
const stateFile=path.join(folder,'live-register-smoke.json');
const host='setup.linhsumi.io.vn',edge=process.env.MCP_TEST_EDGE_IP||'104.21.78.197';
const port=8386,base='https://'+host;
if(!process.argv.includes('--live'))throw Error('Run with --live explicitly. This creates real Cloudflare Tunnel + DNS.');
function api(route,payload){
  const tempfile=path.join(folder,'live-register-request.json');
  fs.writeFileSync(tempfile,JSON.stringify(payload),{mode:0o600});
  try{
    const cp=spawnSync('curl.exe',[
      '--silent','--show-error','--resolve',host+':443:'+edge,
      '--connect-timeout','12','--max-time','25',
      '--request','POST','-H','content-type: application/json',
      '--data-binary','@'+tempfile,'-w','\nHTTP_STATUS=%{http_code}',
      base+route
    ],{encoding:'utf8',windowsHide:true,timeout:30000});
    if(cp.error||cp.status!==0)throw Error('HTTPS failed: '+String(cp.stderr||cp.error).slice(0,250));
    const pivot=cp.stdout.lastIndexOf('\nHTTP_STATUS=');
    if(pivot<0)throw Error('No HTTP status');
    const status=Number(cp.stdout.slice(pivot+13).trim());
    let body;try{body=JSON.parse(cp.stdout.slice(0,pivot));}catch{throw Error('Non-JSON response');}
    return {status,body};
  }finally{fs.rmSync(tempfile,{force:true});}
}
fs.mkdirSync(folder,{recursive:true});
let state;
if(fs.existsSync(stateFile)){
  state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
  if(state.finished)console.log('REUSING_PRIOR_TEST_IDENTITY=true');
}else{
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  state={deviceId:randomUUID(),publicKey:pair.publicKey.export({format:'jwk'}),
    privateKeyPem:pair.privateKey.export({type:'pkcs8',format:'pem'}).toString(),
    firstTunnelId:null,hostname:null,finished:false};
  fs.writeFileSync(stateFile,JSON.stringify(state),{mode:0o600,flag:'wx'});
  if(process.platform==='win32'){
    const user=process.env.USERNAME;
    if(user){
      const acl=spawnSync('icacls.exe',[stateFile,'/inheritance:r','/grant:r',user+':M'],{encoding:'utf8',windowsHide:true});
      if(acl.status!==0)console.log('WARNING_IDENTITY_ACL='+acl.status);
    }
  }
  console.log('CREATED_TEST_IDENTITY=true');
}
function update(){fs.writeFileSync(stateFile,JSON.stringify(state),{mode:0o600});}
function register(){
  const c=api('/api/challenge',{deviceId:state.deviceId,publicKey:state.publicKey});
  if(c.status!==200)throw Error('Challenge failed HTTP '+c.status+': '+c.body.error);
  const ch=c.body,message=['mcp-v2-register-v1',state.deviceId,String(port),
    ch.challengeId,ch.nonce].join('\n')+'\n';
  const signature=sign('sha256',Buffer.from(message),{
    key:state.privateKeyPem,dsaEncoding:'ieee-p1363'
  }).toString('base64url');
  const r=api('/api/register',{deviceId:state.deviceId,publicKey:state.publicKey,
    gatewayPort:port,challengeId:ch.challengeId,nonce:ch.nonce,signature});
  if(r.status!==200)throw Error('Registration failed HTTP '+r.status+': '+r.body.error);
  const x=r.body,expected='pc-'+state.deviceId.replaceAll('-','')+'.linhsumi.io.vn';
  if(x.deviceId!==state.deviceId||x.hostname!==expected||x.gatewayPort!==port||
     typeof x.tunnelId!=='string'||typeof x.tunnelToken!=='string'||x.tunnelToken.length<50)
    throw Error('Unexpected Worker result');
  state.hostname=x.hostname;state.tunnelId=x.tunnelId;state.tunnelToken=x.tunnelToken;
  if(state.firstTunnelId&&x.tunnelId!==state.firstTunnelId)
    throw Error('DUPLICATE TUNNEL: Worker returned changed tunnelId');
  if(!state.firstTunnelId)state.firstTunnelId=x.tunnelId;
  update();
  return x;
}
try{
 const first=register();
 console.log('REGISTER_1_HTTP=200');
 console.log('REGISTER_1_TUNNEL='+first.tunnelId);
 console.log('REGISTER_1_HOSTNAME='+first.hostname);
 for(let i=2;i<=4;i++){
   const again=register();
   if(again.tunnelId!==first.tunnelId||again.hostname!==first.hostname)
     throw Error('Rerun changed device resources');
   console.log('REGISTER_'+i+'_SAME_TUNNEL=PASS');
 }
 state.finished=true;update();
 console.log('LIVE_IDEMPOTENCE=PASS');
 console.log('LIVE_TEST_STATE='+stateFile);
}catch(e){console.error('LIVE_TEST_FAILED='+e.message);process.exitCode=1;}
