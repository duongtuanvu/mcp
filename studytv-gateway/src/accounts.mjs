const TE=new TextEncoder();
function json(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
}
function randomHex(n=32) {
  const a=new Uint8Array(n);crypto.getRandomValues(a);
  return Array.from(a,x=>x.toString(16).padStart(2,"0")).join("");
}
async function hashSecret(s) {
  const b=await crypto.subtle.digest("SHA-256",TE.encode(s));
  return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
}
// Cloudflare Workers WebCrypto rejects PBKDF2 iteration counts above 100000.
const PASSWORD_HASH_ITERATIONS=100_000;
async function passwordHash(password,salt,iterations=PASSWORD_HASH_ITERATIONS) {
  const base=await crypto.subtle.importKey("raw",TE.encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits(
    {name:"PBKDF2",salt:TE.encode(salt),iterations,hash:"SHA-256"},base,256);
  return Array.from(new Uint8Array(bits),v=>v.toString(16).padStart(2,"0")).join("");
}
function equal(a,b){
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;
  let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);
  return x===0;
}
function validPassword(s){
  return typeof s==="string"&&s.length>=10&&s.length<=128&&
    /[A-Z]/.test(s)&&/[a-z]/.test(s)&&/[0-9]/.test(s)&&/[^A-Za-z0-9]/.test(s);
}
const SESSION_MS=7*86400_000;
const PAIR_MS=10*60_000;
// Signup rate-limits protect the public registration endpoint. IP is hashed
// before storing a rolling 24-hour counter; no plaintext IP is persisted.
const SIGNUP_WINDOW_MS=24*3600_000;
const SIGNUP_LIMIT_PER_IP=10;
/**
 * Single Durable Object for account registry. Account records are disjoint;
 * each account's TV and quiz history live in its own StudyTvRoom DO.
 */
export class StudyTvAccounts {
  constructor(state,env){this.state=state;this.env=env;}
  get store(){return this.state.storage;}
  async issueDevice(userId) {
    // A single active TV per account. Re-login revokes the previous device key.
    const oldHash=await this.store.get("user-device:"+userId);
    if(oldHash)await this.store.delete("device:"+oldHash);
    const token=randomHex(32);
    const key=await hashSecret(token);
    await this.store.put("device:"+key,{userId,issuedAt:Date.now()});
    await this.store.put("user-device:"+userId,key);
    return token;
  }
  async fetch(req){
    let stage="begin";
    try{
    if(req.method!=="POST")return json({error:"Method not allowed"},405);
    let input;
    try{input=await req.json();}catch{return json({error:"Invalid JSON"},400);}
    const path=new URL(req.url).pathname;
    const now=Date.now();
    // QR linking: TV creates a 5-minute challenge, logged-in browser approves,
    // and only the TV holding the secret can redeem a device token.
    if(path==="/tv-pair/start"){
      const ip=typeof input.clientIp==="string"?input.clientIp.slice(0,70):"";
      const ipKey="tv-pair-rate:"+await hashSecret(ip||"unknown");
      const rate=await this.store.get(ipKey);
      if(rate&&rate.until>now&&rate.count>=30)
        return json({error:"Too many pairing requests; retry later"},429);
      await this.store.put(ipKey,rate&&rate.until>now
        ?{count:rate.count+1,until:rate.until}
        :{count:1,until:now+3600_000});
      const code=randomHex(16);
      const secret=randomHex(32);
      const expiresAt=now+5*60_000;
      await this.store.put("tv-pair:"+code,{
        secretHash:await hashSecret(secret),expiresAt,userId:null
      });
      return json({code,secret,expiresAt});
    }
    if(path==="/tv-pair/approve"){
      const userId=String(input.userId||"");
      const code=String(input.code||"").toLowerCase();
      if(!/^[0-9a-f]{32}$/.test(code)||!userId)
        return json({error:"Invalid pairing code"},400);
      const user=await this.store.get("user:"+userId);
      if(!user)return json({error:"Unauthorized"},401);
      const key="tv-pair:"+code;
      const entry=await this.store.get(key);
      if(!entry||entry.expiresAt<=now)return json({error:"QR expired; refresh TV"},410);
      if(entry.userId)return json({error:"QR already approved"},409);
      await this.store.put(key,{...entry,userId});
      return json({approved:true,username:user.username});
    }
    if(path==="/tv-pair/poll"){
      const code=String(input.code||"").toLowerCase();
      const secret=String(input.secret||"");
      if(!/^[0-9a-f]{32}$/.test(code)||!/^[0-9a-f]{64}$/.test(secret))
        return json({error:"Invalid pairing challenge"},400);
      const key="tv-pair:"+code;
      const checked=await hashSecret(secret);
      const redeem=async storage=>{
        const entry=await storage.get(key);
        if(!entry||entry.expiresAt<=now){
          if(entry)await storage.delete(key);
          return {status:410};
        }
        if(!equal(checked,entry.secretHash))return {status:401};
        if(!entry.userId)return {status:202};
        await storage.delete(key);
        return {status:200,userId:entry.userId};
      };
      // A transaction prevents concurrent polls from redeeming the same QR twice.
      const result=this.store.transaction
        ?await this.store.transaction(redeem):await redeem(this.store);
      if(result.status===410)return json({error:"QR expired"},410);
      if(result.status===401)return json({error:"Unauthorized"},401);
      if(result.status===202)return json({status:"pending"});
      const user=await this.store.get("user:"+result.userId);
      if(!user)return json({error:"Account not found"},410);
      const deviceToken=await this.issueDevice(user.id);
      return json({status:"linked",user:{id:user.id,username:user.username},deviceToken});
    }
    if(path==="/register"){
      const username=String(input.username||"").trim().toLowerCase();
      const password=input.password;
      if(!/^[a-z][a-z0-9_]{2,23}$/.test(username)||!validPassword(password))
        return json({error:"Username 3–24 ký tự; mật khẩu ≥10 ký tự có chữ hoa, thường, số và ký tự đặc biệt"},400);
      stage="register_username_lookup";
      if(await this.store.get("username:"+username))return json({error:"Tên đăng nhập đã tồn tại"},409);
      const ip=typeof input.clientIp==="string"?input.clientIp:"";
      if(ip&&ip.length<=70){
        const ipKey="signup-ip:"+await hashSecret(ip);
        const tracker=await this.store.get(ipKey);
        if(tracker&&tracker.until>now&&tracker.count>=SIGNUP_LIMIT_PER_IP)
          return json({error:"Quá nhiều tài khoản từ kết nối này. Thử lại ngày mai."},429);
        const updated=tracker&&tracker.until>now?
          {count:tracker.count+1,until:tracker.until}:{count:1,until:now+SIGNUP_WINDOW_MS};
        await this.store.put(ipKey,updated);
      }
      stage="register_password_hash";
      const userId=crypto.randomUUID();
      const salt=randomHex(16),hash=await passwordHash(password,salt,PASSWORD_HASH_ITERATIONS);
      stage="register_store_user";
      const record={id:userId,username,salt,hash,iterations:PASSWORD_HASH_ITERATIONS,createdAt:now};
      await this.store.put("user:"+userId,record);
      await this.store.put("username:"+username,userId);
      const userInfo={id:userId,username};
      if(input.device===true){
        const deviceToken=await this.issueDevice(userId);
        return json({created:true,user:userInfo,deviceToken},201);
      }
      return json({created:true,user:userInfo},201);
    }
    if(path==="/login"){
      const username=String(input.username||"").toLowerCase().trim();
      const password=String(input.password||"");
      if(username.length>40||password.length>128)return json({error:"Invalid login"},401);
      const limitsKey="fail:"+username;
      stage="login_rate_limit";
      const limits=await this.store.get(limitsKey)||{count:0,until:now+10*60_000};
      if(limits.until>now&&limits.count>=5)return json({error:"Thử lại sau 10 phút"},429);
      const userId=await this.store.get("username:"+username);
      const user=userId?await this.store.get("user:"+userId):null;
      // PBKDF2 for unknown users too (reduce timing discrimination).
      stage="login_password_hash";
      const calculated=await passwordHash(password,user?.salt||"0123456789abcdef0123456789abcdef",user?.iterations||PASSWORD_HASH_ITERATIONS);
      stage="login_verify";
      if(!user||!equal(calculated,user.hash)){
        const counter=limits.until<=now?{count:1,until:now+10*60_000}:{count:limits.count+1,until:limits.until};
        await this.store.put(limitsKey,counter);
        return json({error:"Sai tài khoản hoặc mật khẩu"},401);
      }
      await this.store.delete(limitsKey);
      const raw=randomHex(32),sessionHash=await hashSecret(raw);
      await this.store.put("session:"+sessionHash,{userId,exp:now+SESSION_MS});
      const result={token:raw,expiresIn:SESSION_MS/1000,user:{id:userId,username}};
      if(input.device===true)result.deviceToken=await this.issueDevice(userId);
      return json(result);
    }
    if(path==="/session"){
      const raw=String(input.token||"");
      if(raw.length!==64)return json({error:"Unauthorized"},401);
      const sh=await hashSecret(raw);
      const session=await this.store.get("session:"+sh);
      if(!session||session.exp<now)return json({error:"Unauthorized"},401);
      const u=await this.store.get("user:"+session.userId);
      if(!u)return json({error:"Unauthorized"},401);
      return json({user:{id:u.id,username:u.username}});
    }
    if(path==="/logout"){
      if(typeof input.token==="string"&&input.token.length===64)
        await this.store.delete("session:"+await hashSecret(input.token));
      return json({ok:true});
    }
    if(path==="/pair/create"){
      const userId=String(input.userId||"");
      const user=await this.store.get("user:"+userId);
      if(!user)return json({error:"Unauthorized"},401);
      const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const b=new Uint8Array(12);crypto.getRandomValues(b);
      const code=Array.from(b,v=>alphabet[v%alphabet.length]).join("");
      const key="pair:"+await hashSecret(code);
      await this.store.put(key,{userId,expiresAt:now+PAIR_MS});
      return json({code,expiresIn:PAIR_MS/1000});
    }
    if(path==="/pair/claim"){
      const code=String(input.code||"").trim().toUpperCase();
      if(!/^[A-HJ-NP-Z2-9]{12}$/.test(code))return json({error:"Invalid pairing code"},400);
      const key="pair:"+await hashSecret(code);
      const pending=await this.store.get(key);
      if(!pending||pending.expiresAt<now)return json({error:"Mã ghép nối không hợp lệ hoặc đã hết hạn"},401);
      // Atomically consume one-time code before returning a credential.
      await this.store.delete(key);
      const token=randomHex(32);
      await this.store.put("device:"+await hashSecret(token),{userId:pending.userId,issuedAt:now});
      const user=await this.store.get("user:"+pending.userId);
      return json({deviceToken:token,expiresIn:null,user:{id:user.id,username:user.username}});
    }
    if(path==="/device/logout"){
      const raw=String(input.token||"");
      if(!/^[0-9a-f]{64}$/.test(raw))return json({error:"Unauthorized"},401);
      const tokenHash=await hashSecret(raw);
      const active=await this.store.get("device:"+tokenHash);
      if(active){
        await this.store.delete("device:"+tokenHash);
        if((await this.store.get("user-device:"+active.userId))===tokenHash)
          await this.store.delete("user-device:"+active.userId);
      }
      return json({ok:true});
    }
    if(path==="/device"){
      const raw=String(input.token||"");
      if(raw.length!==64)return json({error:"Unauthorized"},401);
      const device=await this.store.get("device:"+await hashSecret(raw));
      if(!device)return json({error:"Unauthorized"},401);
      const u=await this.store.get("user:"+device.userId);
      return u?json({user:{id:u.id,username:u.username}}):json({error:"Unauthorized"},401);
    }
    return json({error:"Not found"},404);
    }catch(error){
      const name=error?.name||"Error";
      console.error("StudyTV accounts",stage,name,error?.message||"unknown");
      return json({error:"Dịch vụ tài khoản tạm thời gặp lỗi. Vui lòng thử lại.",code:"AUTH_INTERNAL_ERROR"},500);
    }
  }
}
