import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../activate.mjs');

async function fixture(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-v2-autoreg-'));
 for(const folder of ['extensions/provision','installer','mcp-gateway','https-tunnel'])
   await fs.mkdir(path.join(dir,folder),{recursive:true});
 await fs.copyFile(source,path.join(dir,'extensions/provision/activate.mjs'));
 await fs.copyFile(path.resolve(path.dirname(source),'../../mcp-gateway/port-config.mjs'),path.join(dir,'mcp-gateway/port-config.mjs'));
 await fs.writeFile(path.join(dir,'extensions/provision/public-config.json'),JSON.stringify({provisioningUrl:'https://setup.linhsumi.io.vn'}));
 await fs.writeFile(path.join(dir,'mcp-gateway/oauth.mjs'),"import fs from 'node:fs';export const oauthStatus=()=>({enabled:fs.existsSync('enabled-oauth')});export const setupOauth=()=>{fs.writeFileSync('enabled-oauth','yes');return 'mock-oauth-passphrase';};");
 await fs.writeFile(path.join(dir,'installer/https.mjs'),"import fs from 'node:fs/promises';export const ensureHttpsBinary=async()=> 'fake-binary';export async function saveHttps(provider,hostname,token){await fs.writeFile('https-tunnel/settings.json',JSON.stringify({active:provider,providers:{cloudflare:{hostname}}}));await fs.writeFile('https-tunnel/test-token',token);}");
 await fs.writeFile(path.join(dir,'installer/shared.mjs'),"import fs from 'node:fs/promises';export const protectKeyWindows=async()=>{};export const atomicWrite=async(p,v)=>fs.writeFile(p,v);");
 // Importing the machine-wide Cloudflared inspector would fail this registration fixture.
 await fs.writeFile(path.join(dir,'installer/windows-tunnel-service.mjs'),"throw new Error('Cloudflared Windows Service must not be inspected for isolated provisioning');");
 await fs.writeFile(path.join(dir,'fake-fetch.mjs'),"\nimport fs from 'node:fs';\nimport {createPublicKey,verify,randomUUID} from 'node:crypto';\nglobalThis.fetch=async(url,options)=>{\n const route=new URL(url).pathname,data=JSON.parse(options.body);\n if(route==='/api/challenge'){\n   fs.appendFileSync('challenge-count.txt','1\\n');\n   return new Response(JSON.stringify({challengeId:randomUUID(),nonce:'a'.repeat(43)}),{status:200});\n }\n if(route!=='/api/register')throw Error('Unexpected route: '+route);\n fs.appendFileSync('register-count.txt','1\\n');\n const message=['mcp-v2-register-v1',data.deviceId,String(data.gatewayPort),data.challengeId,data.nonce].join('\\n')+'\\n';\n const key=createPublicKey({key:data.publicKey,format:'jwk'});\n const good=verify('sha256',Buffer.from(message),{key,dsaEncoding:'ieee-p1363'},Buffer.from(data.signature,'base64url'));\n if(!good)return new Response(JSON.stringify({error:'bad_signature'}),{status:403});\n if(process.env.MOCK_FAIL==='1')return new Response(JSON.stringify({error:'registration_failed'}),{status:502});\n const host='pc-'+data.deviceId.replaceAll('-','')+'.linhsumi.io.vn';\n const old=fs.existsSync('remote-record.json')?JSON.parse(fs.readFileSync('remote-record.json')):null;\n if(old&&(old.deviceId!==data.deviceId||old.publicKey.x!==data.publicKey.x))\n   return new Response(JSON.stringify({error:'identity_conflict'}),{status:403});\n const saved=old||{deviceId:data.deviceId,publicKey:data.publicKey,tunnelId:randomUUID()};\n if(!old)fs.writeFileSync('remote-record.json',JSON.stringify(saved));\n return new Response(JSON.stringify({deviceId:data.deviceId,hostname:host,mcpUrl:'https://'+host+'/mcp',\n   tunnelId:saved.tunnelId,tunnelToken:'t'.repeat(128),gatewayPort:data.gatewayPort}),{status:200});\n};\n");
 return dir;
}
async function launch(dir,{fail=false}={}){
 const p=spawn(process.execPath,['--import',pathToFileURL(path.join(dir,'fake-fetch.mjs')).href,
  path.join(dir,'extensions/provision/activate.mjs')],{
  cwd:dir,windowsHide:true,env:{...process.env,MOCK_FAIL:fail?'1':''},stdio:['ignore','pipe','pipe']
 });
 let stdout='',stderr='';p.stdout.on('data',x=>stdout+=x);p.stderr.on('data',x=>stderr+=x);
 return {exit:await new Promise(resolve=>p.once('exit',resolve)),stdout,stderr};
}
async function using(fn){const dir=await fixture();try{await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}}
const readOrNull=p=>fs.readFile(p,'utf8').catch(()=>null);
test('One-click: registers independently of a machine-wide Cloudflared Windows Service',()=>using(async dir=>{
 const r=await launch(dir);assert.equal(r.exit,0,r.stderr);
 const device=JSON.parse(await fs.readFile(path.join(dir,'extensions/secrets/device.json'),'utf8'));
 const info=JSON.parse(await fs.readFile(path.join(dir,'extensions/provision/device-info.json'),'utf8'));
 assert.ok(device.privateKeyPem.includes('BEGIN PRIVATE KEY'));
 assert.equal(device.publicKey.kty,'EC');assert.equal(info.deviceId,device.deviceId);
 assert.equal(info.mcpUrl,'https://'+info.hostname+'/mcp');
 assert.equal(await readOrNull(path.join(dir,'extensions/activation-code.txt')),null);
 assert.ok(!r.stdout.includes('t'.repeat(128)));
 assert.equal((await fs.readFile(path.join(dir,'extensions/secrets/oauth-passphrase'),'utf8')).trim(),'mock-oauth-passphrase');
}));
test('One-click: repeated Setup uses same key, ID and Tunnel without another API call',()=>using(async dir=>{
 const r=await launch(dir);assert.equal(r.exit,0,r.stderr);
 const file=path.join(dir,'extensions/secrets/device.json');
 const info=path.join(dir,'extensions/provision/device-info.json');
 const before=await fs.readFile(file,'utf8'),saved=await fs.readFile(info,'utf8');
 for(let i=0;i<4;i++)assert.equal((await launch(dir)).exit,0);
 assert.equal(await fs.readFile(file,'utf8'),before);
 assert.equal(await fs.readFile(info,'utf8'),saved);
 assert.equal((await fs.readFile(path.join(dir,'register-count.txt'),'utf8')).trim().split(/\s+/).length,1);
}));
test('One-click: transient failure preserves private key and retries',()=>using(async dir=>{
 const bad=await launch(dir,{fail:true});assert.equal(bad.exit,1);
 const file=path.join(dir,'extensions/secrets/device.json');
 const before=await fs.readFile(file,'utf8');
 const good=await launch(dir);assert.equal(good.exit,0,good.stderr);
 assert.equal(await fs.readFile(file,'utf8'),before);
 assert.equal((await fs.readFile(path.join(dir,'register-count.txt'),'utf8')).trim().split(/\s+/).length,2);
}));
test('One-click: foreign Tunnel is rejected without API request',()=>using(async dir=>{
 await fs.writeFile(path.join(dir,'https-tunnel/settings.json'),
   JSON.stringify({active:'cloudflare',providers:{cloudflare:{hostname:'mcp.linhsumi.io.vn'}}}));
 const r=await launch(dir);assert.equal(r.exit,1);
 assert.equal(await readOrNull(path.join(dir,'challenge-count.txt')),null);
}));
test('One-click: interrupted activation reuses identity/Tunnel',()=>using(async dir=>{
 assert.equal((await launch(dir)).exit,0);
 const file=path.join(dir,'extensions/secrets/device.json');
 const before=await fs.readFile(file,'utf8');
 await fs.rm(path.join(dir,'extensions/provision/device-info.json'));
 await fs.rm(path.join(dir,'extensions/secrets/oauth-passphrase'));
 const r=await launch(dir);assert.equal(r.exit,0,r.stderr);
 assert.match(r.stdout,/RECOVER/);
 assert.equal(await fs.readFile(file,'utf8'),before);
 assert.ok(await readOrNull(path.join(dir,'extensions/provision/device-info.json')));
}));
test('One-click: completed legacy device preserved without re-registration',()=>using(async dir=>{
 const id='b5603883-1456-4627-81da-a185212b7d54',host='pc-'+id.replaceAll('-','')+'.linhsumi.io.vn';
 await fs.mkdir(path.join(dir,'extensions/secrets'),{recursive:true});
 await fs.writeFile(path.join(dir,'extensions/secrets/device.json'),JSON.stringify({deviceId:id,deviceKey:'a'.repeat(64)}));
 await fs.writeFile(path.join(dir,'https-tunnel/settings.json'),JSON.stringify({active:'cloudflare',providers:{cloudflare:{hostname:host}}}));
 await fs.writeFile(path.join(dir,'extensions/provision/device-info.json'),JSON.stringify({deviceId:id,hostname:host,mcpUrl:'https://'+host+'/mcp',gatewayPort:8386,tunnelId:'legacy-tunnel'}));
 await fs.writeFile(path.join(dir,'extensions/secrets/oauth-passphrase'),'legacy-secret');
 await fs.writeFile(path.join(dir,'enabled-oauth'),'yes');
 const r=await launch(dir);assert.equal(r.exit,0,r.stderr);
 assert.equal(await readOrNull(path.join(dir,'register-count.txt')),null);
}));
