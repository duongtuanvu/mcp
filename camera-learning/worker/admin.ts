import { isStudyBankKey, saveStudyFile, setStudySource, studySource } from './question-banks';
import { QUESTION_FILE_MAX_BYTES, validateQuestionFile } from '../src/game/question-bank-source.mjs';
import { accessConfig, createAccessVerifier } from './access-token.mjs';
import { normalizeAds } from '../src/ads/config.mjs';
import { readAdsConfig,saveAdsConfig } from './ads';
import { adminEmails, isAccessAdmin } from './admin-identity.mjs';
import { ADMIN_HTML, ADMIN_CSS, ADMIN_JS } from './admin-ui';
type Env={DB:D1Database;AUTH_PEPPER:string;ACCESS_ADMIN_EMAILS?:string;ACCESS_TEAM_DOMAIN?:string;ACCESS_ADMIN_AUD?:string};
type Ctx={readBody:(r:Request,limit?:number)=>Promise<Record<string,unknown>>;json:(v:unknown,status?:number)=>Response;fail:(status:number,message:string)=>never;mutationSafe:(r:Request)=>void;rateLimit:(purpose:string,max:number,ms:number)=>Promise<void>};
const verify=createAccessVerifier();
const DAY=86400000;
export function isAdminPath(path:string){return path==='/admin'||path.startsWith('/admin/')||path==='/api/admin'||path.startsWith('/api/admin/');}
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
function content(body:string,type:string){return new Response(body,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});}
export async function adminRoute(req:Request,env:Env,ctx:Ctx):Promise<Response>{
 const {DB}=env,{json,fail,readBody,rateLimit,mutationSafe}=ctx;
 const url=new URL(req.url),path=url.pathname,method=req.method,t=Date.now();
 // Also reject alternate workers.dev / preview hostnames and direct access without a valid Access assertion.
 if(url.origin!=='https://hoc.linhsumi.io.vn')return fail(404,'Không tìm thấy trang');
 const config=accessConfig(env.ACCESS_TEAM_DOMAIN,env.ACCESS_ADMIN_AUD),allowlist=adminEmails(env.ACCESS_ADMIN_EMAILS);
 if(!config||typeof env.AUTH_PEPPER!=='string'||env.AUTH_PEPPER.length<32||!allowlist)return fail(503,'Admin chưa được cấu hình');
 const token=req.headers.get('Cf-Access-Jwt-Assertion');
 if(!token)return fail(401,'Cần đăng nhập qua Cloudflare Access');
 const identity=await verify(token,config);
 if(!identity)return fail(403,'Phiên Cloudflare Access không hợp lệ');
 // Verified Access identity is independent of the public game account database.
 if(!isAccessAdmin(allowlist,identity))return fail(403,'Không có quyền quản trị');
 const actor=identity;
 if(method==='GET'){
  if(path==='/admin')return new Response(null,{status:308,headers:{...headers,Location:'/admin/'}});
  if(path==='/admin/'||path==='/admin/index.html')return content(ADMIN_HTML,'text/html');
  if(path==='/admin/app.css')return content(ADMIN_CSS,'text/css');
  if(path==='/admin/app.js')return content(ADMIN_JS,'text/javascript');
 }
 if(method!=='GET'){
  if(method!=='POST')return fail(405,'Phương thức không được hỗ trợ');
  if(req.headers.get('origin')!==url.origin)return fail(403,'Origin không hợp lệ');
  mutationSafe(req);
 }
 if(path==='/api/admin/study-question-source'&&method==='GET'){
  await rateLimit('admin-study-source-read',20,60000);
  try{return json(await studySource(DB));}catch{return fail(500,'Không tải được nguồn câu hỏi. Kiểm tra migration 0009.');}
 }
 if(path==='/api/admin/study-question-source'&&method==='POST'){
  await rateLimit('admin-study-source-write',10,60000);
  const body=await readBody(req,4096);
  if(typeof body.enabled!=='boolean')return fail(400,'Trạng thái nguồn câu hỏi không hợp lệ.');
  let updated=false;
  try{updated=await setStudySource(DB,body.enabled);}catch{return fail(500,'Không lưu được nguồn câu hỏi. Kiểm tra migration 0009.');}
  if(!updated)return fail(409,'Hãy tải lên ít nhất một bộ câu hỏi hợp lệ trước khi bật.');
  return json(await studySource(DB));
 }
 if(path==='/api/admin/study-question-file'&&method==='POST'){
  await rateLimit('admin-study-file-write',20,60000);
  const key=url.searchParams.get('key')??'';
  if(!isStudyBankKey(key))return fail(400,'Lớp, môn hoặc độ khó không hợp lệ.');
  const body=await readBody(req,QUESTION_FILE_MAX_BYTES);
  const [grade,subject,level]=key.split('_');
  let bank;
  try{bank=validateQuestionFile(body,Number(grade),Number(subject),level);}catch(error){return fail(400,error instanceof Error?error.message:'File JSON không hợp lệ.');}
  try{await saveStudyFile(DB,key,bank);return json(await studySource(DB));}catch{return fail(500,'Không lưu được bộ câu hỏi. Kiểm tra migration 0009.');}
 }
 if(path==='/api/admin/ads'&&method==='GET'){
  await rateLimit('admin-ads-read',20,60000);try{return json(await readAdsConfig(DB));}catch{return fail(500,'MM_ADS_STORAGE_UNAVAILABLE: kiểm tra migration 0008');}
 }
 if(path==='/api/admin/ads'&&method==='POST'){
  await rateLimit('admin-ads-write',10,60000);const body=await readBody(req,4096);
  try{normalizeAds(body);}catch(e){return fail(400,e instanceof Error?e.message:'MM_ADS_INVALID_CONFIG');}
  try{return json(await saveAdsConfig(DB,body,actor.email));}catch{return fail(500,'MM_ADS_STORAGE_UNAVAILABLE: kiểm tra migration 0008');}
 }
 if(path==='/api/admin/overview'&&method==='GET'){
  await rateLimit('admin-overview',6,60000);
  const since=t-7*DAY;
  const [users,profiles,classes,assignments,contacts,newUsers,plays]=await DB.batch([
   DB.prepare('SELECT COUNT(*) n FROM users'),
   DB.prepare('SELECT COUNT(*) n FROM profiles'),
   DB.prepare('SELECT COUNT(*) n FROM classrooms'),
   DB.prepare('SELECT COUNT(*) n FROM classroom_assignments'),
   DB.prepare('SELECT COUNT(*) n FROM contact_messages'),
   DB.prepare('SELECT COUNT(*) n FROM users WHERE created_at>=? AND created_at<=?').bind(since,t),
   DB.prepare('SELECT COUNT(*) sessions,COUNT(DISTINCT user_id) active,COALESCE(SUM(duration_ms),0) durationMs FROM play_results WHERE created_at>=? AND created_at<=?').bind(since,t)
  ]);
  const n=(r:D1Result)=>Number((r.results[0] as {n?:number})?.n||0);
  const totals=n(users);
  return json({admin:actor.email,asOf:t,totals:{users:totals,profiles:n(profiles),premium:0,free:totals,classes:n(classes),assignments:n(assignments),contacts:n(contacts)},recent:{days:7,newUsers:n(newUsers),...plays.results[0]}});
 }
 if(path==='/api/admin/contacts'&&method==='GET'){
  await rateLimit('admin-contacts',12,60000);
  const {results}=await DB.prepare('SELECT id,email,topic,message,created_at FROM contact_messages ORDER BY created_at DESC,id DESC LIMIT 30').all();
  return json({messages:results,limit:30});
 }
 if(path==='/api/admin/lookup'&&method==='POST'){
  await rateLimit('admin-lookup',30,60000);
  const d=await readBody(req),email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
  if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))return fail(400,'Email không hợp lệ');
  const user=await DB.prepare('SELECT id,email,created_at FROM users WHERE email=?').bind(email).first<{id:string;email:string;created_at:number}>();
  if(!user)return fail(404,'Không tìm thấy tài khoản');
  const audit=await DB.prepare('SELECT a.action,a.expires_at,a.created_at,x.actor_email FROM product_entitlement_audit a LEFT JOIN product_entitlement_access_actors x ON x.audit_id=a.id WHERE a.target_id=? ORDER BY a.created_at DESC,a.id DESC LIMIT 10').bind(user.id).all();
  return json({user,plan:'free',expiresAt:null,audit:audit.results});
 }
 if(path==='/api/admin/entitlement'&&method==='POST')return fail(410,'MM_BILLING_RETIRED: Monster Math miễn phí 100%');
 return fail(404,'Không tìm thấy API quản trị');
}
