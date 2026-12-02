import { activePlan, isProductAdmin } from '../src/product/entitlements.mjs';
import { buildLearningPlan } from '../src/product/learning-plan.mjs';
type Env={DB:D1Database;PRODUCT_ADMIN_IDS?:string};
type Ctx={readBody:(r:Request,limit?:number)=>Promise<Record<string,unknown>>;json:(v:unknown,status?:number)=>Response;fail:(status:number,message:string)=>never;rateLimit:(purpose:string,max:number,ms:number)=>Promise<void>};
type Profile={grade:number;subject:number;difficulty:string};
export async function productApi(req:Request,env:Env,userId:string,ctx:Ctx):Promise<Response>{
 const {DB}=env,{json,readBody,fail,rateLimit}=ctx;
 const url=new URL(req.url),path=url.pathname,method=req.method,t=Date.now();
 const admin=isProductAdmin(env.PRODUCT_ADMIN_IDS,userId);
 const entitlement=async(id:string)=>{
  const row=await DB.prepare('SELECT expires_at FROM product_entitlements WHERE user_id=?').bind(id).first<{expires_at:number}>();
  const expiry=row?.expires_at??null;
  return {plan:activePlan(expiry,t),expiresAt:expiry};
 };
 if(path==='/api/product/status'&&method==='GET')return json({...await entitlement(userId),admin,billingEnabled:false});
 if(path==='/api/product/weekly-plan'&&method==='GET'){
  if((await entitlement(userId)).plan!=='premium')return fail(403,'Lộ trình 7 ngày cần Premium đang hoạt động');
  const id=url.searchParams.get('profileId');
  if(!id||!/^[0-9a-f-]{36}$/.test(id))return fail(400,'Hồ sơ không hợp lệ');
  const p=await DB.prepare('SELECT grade,subject,difficulty FROM profiles WHERE id=? AND user_id=?').bind(id,userId).first<Profile>();
  if(!p)return fail(404,'Không tìm thấy hồ sơ');
  const row=await DB.prepare('SELECT data FROM profile_state WHERE profile_id=? AND user_id=?').bind(id,userId).first<{data:string}>();
  let history:unknown=[];try{history=JSON.parse(row?.data||'{}').assessments;}catch{}
  return json(buildLearningPlan(p,history,7,t));
 }
 if(!path.startsWith('/api/product/admin/'))return fail(404,'Không tìm thấy API');
 if(!admin)return fail(403,'Không có quyền quản trị');
 // Exact email lookup only; no global user directory or access to child records.
 if(path==='/api/product/admin/lookup'&&method==='POST'){
  await rateLimit('product-admin-lookup',60,60000);
  const d=await readBody(req),email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
  if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))return fail(400,'Email không hợp lệ');
  const user=await DB.prepare('SELECT id,email FROM users WHERE email=?').bind(email).first<{id:string;email:string}>();
  if(!user)return fail(404,'Không tìm thấy tài khoản');
  const audit=await DB.prepare('SELECT action,expires_at,created_at FROM product_entitlement_audit WHERE target_id=? ORDER BY created_at DESC LIMIT 10').bind(user.id).all();
  return json({user,...await entitlement(user.id),audit:audit.results});
 }
 if(path==='/api/product/admin/entitlement'&&method==='POST'){
  await rateLimit('product-admin-mutation',30,60000);
  const d=await readBody(req),id=d.userId,action=d.action,days=d.days;
  if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)||!['grant','revoke'].includes(String(action))||d.confirm!==true)return fail(400,'Yêu cầu không hợp lệ');
  if(id===userId)return fail(403,'Không tự cấp hoặc thu hồi gói của chính mình');
  if(!await DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first())return fail(404,'Không tìm thấy tài khoản');
  let expiry:number|null=null;
  let mutation:D1PreparedStatement;
  if(action==='grant'){
   if(typeof days!=='number'||!Number.isInteger(days)||days<1||days>365)return fail(400,'Thời hạn từ 1 đến 365 ngày');
   expiry=t+days*86400000;
   mutation=DB.prepare('INSERT INTO product_entitlements(user_id,expires_at,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET expires_at=excluded.expires_at,updated_at=excluded.updated_at').bind(id,expiry,t);
  }else mutation=DB.prepare('DELETE FROM product_entitlements WHERE user_id=?').bind(id);
  await DB.batch([mutation,DB.prepare('INSERT INTO product_entitlement_audit(id,actor_id,target_id,action,expires_at,created_at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),userId,id,action,expiry,t)]);
  return json({ok:true,...await entitlement(id)});
 }
 return fail(404,'Không tìm thấy API quản trị');
}
