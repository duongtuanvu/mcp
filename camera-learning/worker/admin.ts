import { accessConfig, createAccessVerifier } from './access-token.mjs';
import { activePlan } from '../src/product/entitlements.mjs';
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
 const entitlement=async(id:string)=>{
  const row=await DB.prepare('SELECT expires_at FROM product_entitlements WHERE user_id=?').bind(id).first<{expires_at:number}>();
  const expiry=row?.expires_at??null;return {plan:activePlan(expiry,t),expiresAt:expiry};
 };
 if(path==='/api/admin/overview'&&method==='GET'){
  await rateLimit('admin-overview',6,60000);
  const since=t-7*DAY;
  const [users,profiles,premium,classes,assignments,contacts,newUsers,plays]=await DB.batch([
   DB.prepare('SELECT COUNT(*) n FROM users'),
   DB.prepare('SELECT COUNT(*) n FROM profiles'),
   DB.prepare('SELECT COUNT(*) n FROM product_entitlements WHERE expires_at>?').bind(t),
   DB.prepare('SELECT COUNT(*) n FROM classrooms'),
   DB.prepare('SELECT COUNT(*) n FROM classroom_assignments'),
   DB.prepare('SELECT COUNT(*) n FROM contact_messages'),
   DB.prepare('SELECT COUNT(*) n FROM users WHERE created_at>=? AND created_at<=?').bind(since,t),
   DB.prepare('SELECT COUNT(*) sessions,COUNT(DISTINCT user_id) active,COALESCE(SUM(duration_ms),0) durationMs FROM play_results WHERE created_at>=? AND created_at<=?').bind(since,t)
  ]);
  const n=(r:D1Result)=>Number((r.results[0] as {n?:number})?.n||0);
  const totals=n(users),paid=n(premium);
  return json({admin:actor.email,asOf:t,totals:{users:totals,profiles:n(profiles),premium:paid,free:Math.max(0,totals-paid),classes:n(classes),assignments:n(assignments),contacts:n(contacts)},recent:{days:7,newUsers:n(newUsers),...plays.results[0]}});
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
  return json({user,...await entitlement(user.id),audit:audit.results});
 }
 if(path==='/api/admin/entitlement'&&method==='POST'){
  await rateLimit('admin-entitlement',15,60000);
  const d=await readBody(req),id=d.userId,action=d.action,days=d.days;
  if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)||(action!=='grant'&&action!=='revoke')||d.confirm!==true)return fail(400,'Yêu cầu không hợp lệ');
  const target=await DB.prepare('SELECT id,email FROM users WHERE id=?').bind(id).first<{id:string;email:string}>();
  if(!target)return fail(404,'Không tìm thấy tài khoản');
  if(target.email.toLowerCase()===actor.email)return fail(403,'Không tự cấp hoặc thu hồi gói của chính mình');
  let expiry:number|null=null,mutation:D1PreparedStatement;
  if(action==='grant'){
   if(typeof days!=='number'||!Number.isInteger(days)||days<1||days>365)return fail(400,'Thời hạn từ 1 đến 365 ngày');
   expiry=t+days*DAY;
   mutation=DB.prepare('INSERT INTO product_entitlements(user_id,expires_at,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET expires_at=excluded.expires_at,updated_at=excluded.updated_at').bind(id,expiry,t);
  }else mutation=DB.prepare('DELETE FROM product_entitlements WHERE user_id=?').bind(id);
  const auditId=crypto.randomUUID();
  await DB.batch([mutation,DB.prepare('INSERT INTO product_entitlement_audit(id,actor_id,target_id,action,expires_at,created_at) VALUES(?,?,?,?,?,?)').bind(auditId,null,id,action,expiry,t),DB.prepare('INSERT INTO product_entitlement_access_actors(audit_id,actor_email,actor_subject) VALUES(?,?,?)').bind(auditId,actor.email,actor.sub)]);
  return json({ok:true,...await entitlement(id)});
 }
 return fail(404,'Không tìm thấy API quản trị');
}
