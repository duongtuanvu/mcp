import { activePlan } from '../src/product/entitlements.mjs';
import { buildLearningPlan } from '../src/product/learning-plan.mjs';
type Env={DB:D1Database;PRODUCT_ADMIN_IDS?:string};
type Ctx={readBody:(r:Request,limit?:number)=>Promise<Record<string,unknown>>;json:(v:unknown,status?:number)=>Response;fail:(status:number,message:string)=>never;rateLimit:(purpose:string,max:number,ms:number)=>Promise<void>};
type Profile={grade:number;subject:number;difficulty:string};
export async function productApi(req:Request,env:Env,userId:string,ctx:Ctx):Promise<Response>{
 const {DB}=env,{json,readBody,fail,rateLimit}=ctx;
 const url=new URL(req.url),path=url.pathname,method=req.method,t=Date.now();

 const entitlement=async(id:string)=>{
  const row=await DB.prepare('SELECT expires_at FROM product_entitlements WHERE user_id=?').bind(id).first<{expires_at:number}>();
  const expiry=row?.expires_at??null;
  return {plan:activePlan(expiry,t),expiresAt:expiry};
 };
 if(path==='/api/product/status'&&method==='GET')return json({...await entitlement(userId),admin:false,billingEnabled:false});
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
 return fail(404,'Không tìm thấy API');
}
