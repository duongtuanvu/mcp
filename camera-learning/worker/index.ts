/// <reference types="@cloudflare/workers-types" />
interface Env { DB:D1Database; ASSETS:Fetcher; AUTH_PEPPER:string }
type User={id:string; email:string;password_salt:string;password_hash:string;recovery_salt:string;recovery_hash:string};
type Profile={id:string;user_id:string;name:string;grade:number;difficulty:string;subject:number;created_at:number};
class HttpError extends Error { constructor(public status:number,message:string){super(message)} }
const encoder=new TextEncoder();
const now=()=>Date.now();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const bytesFromHex=(v:string)=>new Uint8Array((v.match(/../g)||[]).map(x=>parseInt(x,16)));
const randomHex=(len:number)=>hex(crypto.getRandomValues(new Uint8Array(len)));
async function sha256(v:string){
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(v))));
}
async function passwordHash(password:string,salt:string){
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytesFromHex(salt),iterations:240000,hash:'SHA-256'},key,256);
  return hex(new Uint8Array(result));
}
function same(a:string,b:string){
  if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
function validPassword(s:string){return typeof s==='string'&&s.length>=10&&s.length<=128&&/[A-Z]/.test(s)&&/[a-z]/.test(s)&&/\d/.test(s)&&/[^A-Za-z0-9]/.test(s)}
function validEmail(s:unknown){return typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)}
const json=(v:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
async function readBody(request:Request){
  const limit=12_000;
  if(Number(request.headers.get('content-length')||0)>limit)throw new HttpError(413,'Dữ liệu quá lớn');
  const raw=await request.text();
  if(encoder.encode(raw).length>limit)throw new HttpError(413,'Dữ liệu quá lớn');
  let obj:unknown;try{obj=JSON.parse(raw)}catch{throw new HttpError(400,'JSON không hợp lệ')}
  if(!obj||Array.isArray(obj)||typeof obj!=='object')throw new HttpError(400,'Dữ liệu không hợp lệ');
  return obj as Record<string,unknown>;
}
function mutationSafe(req:Request){
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin)throw new HttpError(403,'Origin không hợp lệ');
  if(req.headers.get('sec-fetch-site')==='cross-site')throw new HttpError(403,'Yêu cầu không hợp lệ');
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new HttpError(415,'Cần gửi application/json');
}
function cookieToken(req:Request){
  return req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('mm_session='))?.slice('mm_session='.length)||'';
}
function sessionCookie(req:Request,token:string,maxAge:number){
  const secure=new URL(req.url).protocol==='https:'?'; Secure':'';
  return 'mm_session='+token+'; Path=/; HttpOnly; SameSite=Lax'+secure+'; Max-Age='+maxAge;
}
async function currentUser(req:Request,env:Env):Promise<User>{
  const token=cookieToken(req);
  if(!/^[0-9a-f]{64}$/.test(token))throw new HttpError(401,'Vui lòng đăng nhập');
  const hash=await sha256(token);
  const row=await env.DB.prepare('SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(hash,now()).first<User>();
  if(!row)throw new HttpError(401,'Phiên đăng nhập đã hết hạn');
  return row;
}
async function rateLimit(req:Request,env:Env,purpose:string,max:number,windowMs:number){
  const ip=req.headers.get('cf-connecting-ip')||'unknown';
  const key=await sha256(env.AUTH_PEPPER+'|'+purpose+'|'+ip);
  const t=now();
  const row=await env.DB.prepare('SELECT attempts,reset_at FROM auth_limits WHERE key=?').bind(key).first<{attempts:number;reset_at:number}>();
  if(row&&row.reset_at>t&&row.attempts>=max)throw new HttpError(429,'Quá nhiều yêu cầu, hãy thử lại sau');
  if(!row||row.reset_at<=t){
    await env.DB.prepare('INSERT INTO auth_limits(key,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=1,reset_at=excluded.reset_at').bind(key,t+windowMs).run();
  }else{
    await env.DB.prepare('UPDATE auth_limits SET attempts=attempts+1 WHERE key=?').bind(key).run();
  }
}
async function issueSession(req:Request,env:Env,userId:string){
  const token=randomHex(32),t=now();
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').bind(await sha256(token),userId,t,t+14*86400000).run();
  return sessionCookie(req,token,14*86400);
}
async function profileOf(env:Env,userId:string,id:string){
  if(!/^[0-9a-f-]{36}$/.test(id))throw new HttpError(400,'Hồ sơ không hợp lệ');
  const row=await env.DB.prepare('SELECT * FROM profiles WHERE id=? AND user_id=?').bind(id,userId).first<Profile>();
  if(!row)throw new HttpError(404,'Không tìm thấy hồ sơ');return row;
}
function profileInput(v:Record<string,unknown>){
  const name=typeof v.name==='string'?v.name.trim():'';
  const grade=Number(v.grade),difficulty=v.difficulty,subject=Number(v.subject);
  if(name.length<1||name.length>40||!Number.isInteger(grade)||grade<1||grade>5||!['medium','hard','very-hard'].includes(String(difficulty))||!Number.isInteger(subject)||subject<0||subject>3)throw new HttpError(400,'Tên, lớp hoặc độ khó không hợp lệ');
  return {name,grade,difficulty:String(difficulty),subject};
}
async function api(req:Request,env:Env){
  const path=new URL(req.url).pathname,method=req.method.toUpperCase();
  if(method==='GET'&&path==='/api/health')return json({ok:true,service:'monster-math'});
  if(!['GET','POST','PUT','DELETE'].includes(method))throw new HttpError(405,'Method không hỗ trợ');
  if(['POST','PUT','DELETE'].includes(method))mutationSafe(req);
  if(method==='POST'&&path==='/api/auth/register'){
    await rateLimit(req,env,'register',5,3600000);
    const d=await readBody(req);
    const email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
    if(!validEmail(email)||!validPassword(d.password as string))throw new HttpError(400,'Email không hợp lệ hoặc mật khẩu thiếu chữ hoa, thường, số, ký tự đặc biệt (tối thiểu 10 ký tự)');
    if(await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first())throw new HttpError(409,'Email đã được đăng ký');
    const id=crypto.randomUUID(),salt=randomHex(16),recoverySalt=randomHex(16),recoveryCode=randomHex(16).toUpperCase(),t=now();
    const hash=await passwordHash(d.password as string,salt),recoveryHash=await passwordHash(recoveryCode,recoverySalt);
    try{await env.DB.prepare('INSERT INTO users(id,email,password_salt,password_hash,recovery_salt,recovery_hash,created_at,password_updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(id,email,salt,hash,recoverySalt,recoveryHash,t,t).run()}
    catch{throw new HttpError(409,'Email đã được đăng ký')}
    const cookie=await issueSession(req,env,id);
    return json({user:{id,email},recoveryCode},201,{'Set-Cookie':cookie});
  }
  if(method==='POST'&&path==='/api/auth/login'){
    await rateLimit(req,env,'login',12,900000);
    const d=await readBody(req),email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
    const password=typeof d.password==='string'?d.password:'';
    const row=validEmail(email)?await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first<User>():null;
    if(!row||!same(await passwordHash(password,row.password_salt),row.password_hash))throw new HttpError(401,'Email hoặc mật khẩu không chính xác');
    const cookie=await issueSession(req,env,row.id);
    return json({user:{id:row.id,email:row.email}},200,{'Set-Cookie':cookie});
  }
  if(method==='POST'&&path==='/api/auth/recover'){
    await rateLimit(req,env,'recover',6,3600000);
    const d=await readBody(req),email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
    const code=typeof d.recoveryCode==='string'?d.recoveryCode.trim().toUpperCase():'';
    if(!validEmail(email)||!/^[0-9A-F]{32}$/.test(code)||!validPassword(d.newPassword as string))throw new HttpError(400,'Thông tin khôi phục không hợp lệ');
    const row=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first<User>();
    if(!row||!same(await passwordHash(code,row.recovery_salt),row.recovery_hash))throw new HttpError(401,'Email hoặc mã khôi phục không chính xác');
    const salt=randomHex(16),recoverSalt=randomHex(16),nextCode=randomHex(16).toUpperCase();
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_salt=?,password_hash=?,recovery_salt=?,recovery_hash=?,password_updated_at=? WHERE id=?').bind(salt,await passwordHash(d.newPassword as string,salt),recoverSalt,await passwordHash(nextCode,recoverSalt),now(),row.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.id)
    ]);
    return json({ok:true,recoveryCode:nextCode});
  }
  const user=await currentUser(req,env);
  if(method==='GET'&&path==='/api/me')return json({user:{id:user.id,email:user.email}});
  if(method==='POST'&&path==='/api/auth/logout'){
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(cookieToken(req))).run();
    return json({ok:true},200,{'Set-Cookie':sessionCookie(req,'',0)});
  }
  if(method==='POST'&&path==='/api/auth/change-password'){
    await rateLimit(req,env,'password',8,3600000);
    const d=await readBody(req);
    if(!validPassword(d.newPassword as string))throw new HttpError(400,'Mật khẩu mới phải có ít nhất 10 ký tự, chữ hoa, thường, số và ký tự đặc biệt');
    if(typeof d.currentPassword!=='string'||!same(await passwordHash(d.currentPassword,user.password_salt),user.password_hash))throw new HttpError(401,'Mật khẩu hiện tại không đúng');
    const salt=randomHex(16);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_salt=?,password_hash=?,password_updated_at=? WHERE id=?').bind(salt,await passwordHash(d.newPassword as string,salt),now(),user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id)
    ]);
    return json({ok:true},200,{'Set-Cookie':await issueSession(req,env,user.id)});
  }
  if(method==='GET'&&path==='/api/profiles'){
    const {results}=await env.DB.prepare('SELECT id,name,grade,difficulty,subject,created_at FROM profiles WHERE user_id=? ORDER BY created_at DESC').bind(user.id).all();
    return json({profiles:results});
  }
  if(method==='POST'&&path==='/api/profiles'){
    const fields=profileInput(await readBody(req)),id=crypto.randomUUID();
    const count=await env.DB.prepare('SELECT count(*) AS n FROM profiles WHERE user_id=?').bind(user.id).first<{n:number}>();
    if((count?.n||0)>=8)throw new HttpError(409,'Tối đa 8 hồ sơ học sinh');
    await env.DB.prepare('INSERT INTO profiles(id,user_id,name,grade,difficulty,subject,created_at) VALUES(?,?,?,?,?,?,?)').bind(id,user.id,fields.name,fields.grade,fields.difficulty,fields.subject,now()).run();
    return json({profile:{id,...fields}},201);
  }
  const match=path.match(/^\/api\/profiles\/([0-9a-f-]{36})$/);
  if(match&&method==='PUT'){
    await profileOf(env,user.id,match[1]);const d=profileInput(await readBody(req));
    await env.DB.prepare('UPDATE profiles SET name=?,grade=?,difficulty=?,subject=? WHERE id=? AND user_id=?').bind(d.name,d.grade,d.difficulty,d.subject,match[1],user.id).run();
    return json({profile:{id:match[1],...d}});
  }
  if(match&&method==='DELETE'){
    await profileOf(env,user.id,match[1]);await env.DB.prepare('DELETE FROM profiles WHERE id=? AND user_id=?').bind(match[1],user.id).run();
    return json({ok:true});
  }
  if(method==='GET'&&path==='/api/progress'){
    const id=new URL(req.url).searchParams.get('profileId')||'';
    await profileOf(env,user.id,id);
    const agg=await env.DB.prepare('SELECT COUNT(*) sessions,COALESCE(SUM(correct),0) correct,COALESCE(SUM(asked),0) asked,COALESCE(SUM(coins),0) coins FROM play_results WHERE profile_id=? AND user_id=?').bind(id,user.id).first();
    const history=await env.DB.prepare('SELECT play_id,grade,difficulty,subject,correct,asked,mistakes,coins,duration_ms,created_at FROM play_results WHERE profile_id=? AND user_id=? ORDER BY created_at DESC LIMIT 20').bind(id,user.id).all();
    return json({summary:agg,history:history.results});
  }
  if(method==='POST'&&path==='/api/results'){
    const d=await readBody(req),profile=await profileOf(env,user.id,String(d.profileId||''));
    const playId=String(d.playId||'');
    const ints=['correct','asked','mistakes','coins','durationMs'].map(k=>Number(d[k]));
    if(!/^[0-9a-f-]{36}$/.test(playId)||ints.some(n=>!Number.isSafeInteger(n)||n<0)||ints[0]>ints[1]||ints[1]>100||ints[3]>10000||ints[4]>3600000)throw new HttpError(400,'Kết quả không hợp lệ');
    const [correct,asked,mistakes,coins,duration]=ints;
    await env.DB.prepare('INSERT OR IGNORE INTO play_results(play_id,user_id,profile_id,grade,difficulty,subject,correct,asked,mistakes,coins,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(playId,user.id,profile.id,profile.grade,profile.difficulty,profile.subject,correct,asked,mistakes,coins,duration,now()).run();
    return json({ok:true,playId});
  }
  throw new HttpError(404,'Không tìm thấy API');
}
export default {async fetch(request:Request,env:Env):Promise<Response>{
  try{
    if(!new URL(request.url).pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
    if(typeof env.AUTH_PEPPER!=='string'||env.AUTH_PEPPER.length<32)throw new HttpError(503,'Chưa cấu hình AUTH_PEPPER');
    return await api(request,env);
  }catch(error){
    if(error instanceof HttpError)return json({error:error.message},error.status);
    console.error('monster_math_api_error',error instanceof Error?error.name:'unknown');
    return json({error:'Máy chủ gặp lỗi, hãy thử lại'},500);
  }
}} satisfies ExportedHandler<Env>;
