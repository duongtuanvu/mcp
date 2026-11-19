// BYOK secrets are encrypted at rest in Monitor D1; never put raw keys in logs,
// metadata, job events, WebSocket notifications or browser responses.
const te = new TextEncoder();
const td = new TextDecoder();
const isHex64 = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
const fromHex = value => new Uint8Array(value.match(/../g).map(x => Number.parseInt(x,16)));
const toHex = bytes => [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
function masterSecret(env) {
 const raw = env.LINSUMI_BYOK_MASTER_KEY;
 if (!isHex64(raw)) throw Object.assign(new Error('byok_encryption_unconfigured'),{code:'byok_encryption_unconfigured'});
 return fromHex(raw);
}
async function masterKey(env) {
 return crypto.subtle.importKey('raw',masterSecret(env),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
function aad(owner,provider,version) {
 return te.encode('linsumi-byok-v1\n'+owner+'\n'+provider+'\n'+version);
}
export async function encryptByokKey(env,owner,provider,value) {
 if(typeof value!=='string'||!value.trim()||value.length>2048)
  throw Object.assign(new Error('invalid_api_key'),{code:'invalid_api_key'});
 const version=crypto.randomUUID();
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt(
  {name:'AES-GCM',iv,additionalData:aad(owner,provider,version)},
  await masterKey(env),te.encode(value.trim())
 );
 return {keyVersion:version,ivHex:toHex(iv),cipherHex:toHex(encrypted)};
}
export async function decryptByokKey(env,owner,provider,row) {
 if(!row||!/^[0-9a-f-]{36}$/i.test(row.key_version||''))throw Error('byok_key_unavailable');
 if(!/^[a-f0-9]{24}$/i.test(row.iv_hex||'')||typeof row.cipher_hex!=='string'||
   !/^[a-f0-9]{32,8192}$/i.test(row.cipher_hex)||row.cipher_hex.length%2)throw Error('byok_key_unavailable');
 try {
  const decrypted=await crypto.subtle.decrypt(
   {name:'AES-GCM',iv:fromHex(row.iv_hex),additionalData:aad(owner,provider,row.key_version)},
   await masterKey(env),fromHex(row.cipher_hex)
  );
  return td.decode(decrypted);
 }catch {throw Error('byok_key_unavailable');}
}
