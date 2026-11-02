const jsonError=(json,code,status)=>json({error:code},status);
export async function routeAiCreditRequest({request,env,path,getSession,json}){
 if(!['/api/ai/credits','/api/admin/ai/credits'].includes(path))return null;
 const user=await getSession(env,request);
 if(!user)return jsonError(json,'unauthorized',401);
 const admin=user.role==='admin';
 if(path==='/api/ai/credits'&&request.method==='GET'){
  const wallet=await env.DB.prepare('SELECT balance_credits FROM ai_credit_wallets WHERE user_id=?').bind(user.id).first();
  return json({balanceCredits:wallet?.balance_credits??0,minCreditsToSend:10});
 }
 if(!admin)return jsonError(json,'forbidden',403);
 if(path==='/api/admin/ai/credits'&&request.method==='GET'){
  const settings=await env.DB.prepare('SELECT rate,default_credit FROM ai_credit_settings WHERE singleton=1').bind().first();
  return json({rate:settings?.rate??1,defaultCredit:settings?.default_credit??1000});
 }
 if(path!=='/api/admin/ai/credits'||request.method!=='PUT')return jsonError(json,'method_not_allowed',405);
 let body;try{const raw=await request.text();if(raw.length>1024)throw Error();body=JSON.parse(raw)}catch{return jsonError(json,'invalid_json',400)}
 if(!body||Object.keys(body).sort().join(',')!=='defaultCredit,rate'
   ||typeof body.rate!=='number'||!Number.isFinite(body.rate)||body.rate<=0||body.rate>1000
   ||!Number.isSafeInteger(body.defaultCredit)||body.defaultCredit<0||body.defaultCredit>1_000_000_000)
  return jsonError(json,'invalid_credit_settings',400);
 await env.DB.prepare('UPDATE ai_credit_settings SET rate=?,default_credit=?,updated_at=? WHERE singleton=1')
  .bind(body.rate,body.defaultCredit,Math.floor(Date.now()/1000)).run();
 return json({ok:true,rate:body.rate,defaultCredit:body.defaultCredit});
}
