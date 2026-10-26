import {verifyClaimProof} from './device-api.mjs';
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder=new TextEncoder();
export const randomHex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(v=>v.toString(16).padStart(2,'0')).join('');
export const sha=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join('');
export const changed=result=>Number(result?.meta?.changes||0)===1;
export function fixedEqual(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function unb64(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))throw Error('Invalid encrypted value');return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0))}
async function vaultKey(env){const bytes=unb64(env.MONITOR_VAULT_KEY?.trim());if(bytes.length!==32)throw Error('Monitor vault not configured');return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])}
export async function encryptSecret(env,deviceId,secret){const iv=crypto.getRandomValues(new Uint8Array(12));const value=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('monitor-token|'+deviceId)},await vaultKey(env),encoder.encode(secret));return 'v1.'+b64(iv)+'.'+b64(value)}
export async function decryptSecret(env,deviceId,cipher){const [version,iv,data,...extra]=String(cipher).split('.');if(version!=='v1'||extra.length)throw Error('Invalid encrypted value');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode('monitor-token|'+deviceId)},await vaultKey(env),unb64(data)))}
export async function attested(env,provisionDeviceId,publicKey){
 if(!env.PROVISION_DB)return false;
 const row=await env.PROVISION_DB.prepare('SELECT public_key,key_hash,phase FROM device_registrations WHERE device_id=?').bind(provisionDeviceId).first();
 let key;try{key=JSON.parse(row?.public_key||'null')}catch{return false}
 return row?.phase==='ready'&&key?.kty==='EC'&&key.crv==='P-256'&&publicKey?.kty==='EC'&&publicKey.crv==='P-256'&&key.x===publicKey.x&&key.y===publicKey.y&&row.key_hash===await sha(JSON.stringify([publicKey.x,publicKey.y]));
}
export async function verifyDeviceRequest(env,b,operation,t){
 if(!b||!UUID.test(b.provisionDeviceId)||!UUID.test(b.requestId)||!Number.isSafeInteger(b.eventTime)||Math.abs(t-b.eventTime)>60||typeof b.signature!=='string')return null;
 const d=await env.DB.prepare('SELECT id,owner_user_id,public_key_jwk,key_fingerprint,credential_generation FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL').bind(b.provisionDeviceId).first();
 if(!d)return null;let key;try{key=JSON.parse(d.public_key_jwk)}catch{return null}
 if(!await attested(env,b.provisionDeviceId,key)||d.key_fingerprint!==await sha(key.x+'.'+key.y))return null;
 const message=JSON.stringify(['linsumi-device-request-v1',operation,b.provisionDeviceId,b.requestId,b.eventTime])+'\n';
 if(!await verifyClaimProof(key,b.signature,message))return null;
 const result=await env.DB.prepare('INSERT OR IGNORE INTO device_request_nonces(provision_device_id,request_id,expires_at) SELECT provision_device_id,?,? FROM monitor_devices WHERE id=? AND provision_device_id=? AND disabled_at IS NULL').bind(b.requestId,t+120,d.id,b.provisionDeviceId).run();
 if(!changed(result))return null;
 await env.DB.prepare('DELETE FROM device_request_nonces WHERE expires_at<?').bind(t).run();
 return {...d,provisionDeviceId:b.provisionDeviceId};
}
