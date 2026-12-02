// Cloudflare Access application tokens only; never trust client email headers.
// Fetch keys exclusively from the configured team domain, not a token-supplied URL.
const TEAM=/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/;
const AUD=/^[a-f0-9]{64}$/i;
const b64=s=>{
 if(typeof s!=='string'||!s||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('Invalid base64url');
 return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
};
const parse=s=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b64(s)));
export function accessConfig(team,audience){
 const issuer=typeof team==='string'?team.trim().replace(/\/$/,''):'';
 const aud=typeof audience==='string'?audience.trim():'';
 return TEAM.test(issuer)&&AUD.test(aud)?{issuer,audience:aud}:null;
}
export function createAccessVerifier(fetcher=fetch){
 let cached=null,pending=null;
 async function keys(issuer){
  const now=Date.now();
  if(cached?.issuer===issuer&&cached.until>now)return cached.keys;
  if(pending?.issuer===issuer)return pending.promise;
  const promise=(async()=>{
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),5000);
   try{
    const response=await fetcher(issuer+'/cdn-cgi/access/certs',{signal:ctrl.signal,redirect:'error',headers:{Accept:'application/json'}});
    if(!response.ok)throw Error('Key service unavailable');
    const reader=response.body?.getReader();if(!reader)throw Error('Missing keys');
    let size=0,raw='';const decoder=new TextDecoder();
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)throw Error('Oversized keys');raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
    const data=JSON.parse(raw);
    if(!Array.isArray(data.keys)||!data.keys.length||data.keys.length>20)throw Error('Invalid key set');
    const valid=new Map();
    for(const k of data.keys){
     if(k?.kty!=='RSA'||typeof k.kid!=='string'||!k.kid||k.kid.length>128||(k.alg&&k.alg!=='RS256')||(k.use&&k.use!=='sig')||valid.has(k.kid))continue;
     if(typeof k.n!=='string'||b64(k.n).length<256||b64(k.n).length>1024||typeof k.e!=='string'||b64(k.e).length>8)continue;
     valid.set(k.kid,await crypto.subtle.importKey('jwk',{kty:'RSA',n:k.n,e:k.e,alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
    }
    if(!valid.size)throw Error('No usable keys');
    cached={issuer,until:Date.now()+300000,keys:valid};return valid;
   }finally{clearTimeout(timer);}
  })();
  pending={issuer,promise};
  try{return await promise;}finally{if(pending?.promise===promise)pending=null;}
 }
 return async function verify(token,config,now=Math.floor(Date.now()/1000)){
  if(!config||typeof token!=='string'||token.length>16384)return null;
  try{
   const parts=token.split('.');if(parts.length!==3)return null;
   const [h,p,s]=parts,header=parse(h),claims=parse(p);
   if(header?.alg!=='RS256'||typeof header.kid!=='string'||!header.kid||header.kid.length>128||header.crit!==undefined)return null;
   if(claims?.iss!==config.issuer||claims.type!=='app'||!Array.isArray(claims.aud)||!claims.aud.includes(config.audience))return null;
   if(!Number.isSafeInteger(claims.exp)||claims.exp<=now||!Number.isSafeInteger(claims.iat)||claims.iat>now+30||claims.exp<=claims.iat)return null;
   if(claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now+30))return null;
   if(typeof claims.sub!=='string'||!claims.sub||claims.sub.length>128||typeof claims.email!=='string'||claims.email.length>254||!/^\S+@\S+\.\S+$/.test(claims.email))return null;
   const key=(await keys(config.issuer)).get(header.kid);if(!key)return null;
   if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(s),new TextEncoder().encode(h+'.'+p)))return null;
   return {email:claims.email.toLowerCase(),sub:claims.sub};
  }catch{return null;}
 };
}
