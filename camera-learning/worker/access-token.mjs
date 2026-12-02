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
// Keep native fetch bound to the Worker global; detached fetch fails in workerd.
export function createAccessVerifier(fetcher=(input,init)=>fetch(input,init)){
 let cached=null;
 async function keys(issuer){
  const now=Date.now();
  if(cached?.issuer===issuer&&cached.until>now)return cached.keys;
  // Do not share an in-flight I/O promise across Worker requests.
  return (async()=>{
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),5000);
   let keyStage='fetch';
   try{
    const response=await fetcher(issuer+'/cdn-cgi/access/certs',{signal:ctrl.signal,redirect:'error',headers:{Accept:'application/json'}});
    if(!response.ok)throw Error('Key service unavailable');
    keyStage='body';
    const reader=response.body?.getReader();if(!reader)throw Error('Missing keys');
    let size=0,complete=false;const chunks=[];
    try{
     for(;;){const {done,value}=await reader.read();if(done){complete=true;break;}size+=value.byteLength;if(size>65536)throw Error('Oversized keys');chunks.push(value);}
    }finally{
     if(!complete)try{await reader.cancel();}catch{}
     reader.releaseLock();
    }
    keyStage='decode';
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const data=JSON.parse(new TextDecoder().decode(bytes));
    keyStage='import';
    if(!Array.isArray(data.keys)||!data.keys.length||data.keys.length>20)throw Error('Invalid key set');
    const valid=new Map();
    for(const k of data.keys){
     if(k?.kty!=='RSA'||typeof k.kid!=='string'||!k.kid||k.kid.length>128||(k.alg&&k.alg!=='RS256')||(k.use&&k.use!=='sig')||valid.has(k.kid))continue;
     if(typeof k.n!=='string'||b64(k.n).length<256||b64(k.n).length>1024||typeof k.e!=='string'||b64(k.e).length>8)continue;
     valid.set(k.kid,await crypto.subtle.importKey('jwk',{kty:'RSA',n:k.n,e:k.e,alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
    }
    if(!valid.size)throw Error('No usable keys');
    cached={issuer,until:Date.now()+300000,keys:valid};return valid;
   }catch(error){console.warn('access_jwks_failure',keyStage,error instanceof Error?error.name:'unknown',error instanceof Error?error.message.replace(/https?:\/\/\S+/g,'[url]').slice(0,160):'');throw error;}finally{clearTimeout(timer);}
  })();
 }
 return async function verify(token,config,now=Math.floor(Date.now()/1000)){
  if(!config||typeof token!=='string'||token.length>16384)return null;
  let stage='parse';
  const deny=(reason)=>{console.warn('access_verification_denied',reason);return null;};
  try{
   const parts=token.split('.');if(parts.length!==3)return deny('token_shape');
   const [h,p,s]=parts,header=parse(h),claims=parse(p);
   if(header?.alg!=='RS256'||typeof header.kid!=='string'||!header.kid||header.kid.length>128||header.crit!==undefined)return deny('header');
   if(claims?.iss!==config.issuer||claims.type!=='app'||!Array.isArray(claims.aud)||!claims.aud.includes(config.audience))return deny('issuer_audience_type');
   if(!Number.isSafeInteger(claims.exp)||claims.exp<=now||!Number.isSafeInteger(claims.iat)||claims.iat>now+30||claims.exp<=claims.iat)return deny('time');
   if(claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now+30))return deny('not_before');
   if(typeof claims.sub!=='string'||!claims.sub||claims.sub.length>128||typeof claims.email!=='string'||claims.email.length>254||!/^\S+@\S+\.\S+$/.test(claims.email))return deny('identity');
   stage='jwks';
   const key=(await keys(config.issuer)).get(header.kid);if(!key)return deny('key_not_found');
   stage='signature';
   if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(s),new TextEncoder().encode(h+'.'+p)))return deny('signature');
   return {email:claims.email.toLowerCase(),sub:claims.sub};
  }catch(error){console.warn('access_verification_error',stage,error instanceof Error?error.name:'unknown');return null;}
 };
}
