// User-owned API credentials and model selection. Never expose key material
// through the browser's model/catalog/settings endpoints.
import {encryptByokKey,decryptByokKey} from './ai-byok-crypto.mjs';
import {BYOK_PROVIDER_LABELS,byokValidProvider,byokValidModel,byokCompatible,loadByokModels} from './ai-byok-models.mjs';
const now=()=>Math.floor(Date.now()/1000);
const empty=()=>({enabled:false,provider:null,model:null});
export async function getByokSettings(env,userId){
 try{
  const row=await env.DB.prepare('SELECT enabled,provider,model FROM ai_user_byok_settings WHERE user_id=?').bind(userId).first();
  return row?{enabled:row.enabled===1,provider:row.provider,model:row.model}:empty();
 }catch(e){
  // Keep existing app/API jobs working if Worker is upgraded before D1 migration.
  if(/no such table: ai_user_byok_settings/i.test(String(e)))return empty();
  throw e;
 }
}
async function keyRow(env,userId,provider){
 return env.DB.prepare('SELECT provider,key_version,cipher_hex,iv_hex,models_json,models_updated_at,updated_at FROM ai_user_api_keys WHERE user_id=? AND provider=?')
  .bind(userId,provider).first();
}
export async function resolveByokSelection(env,userId){
 const settings=await getByokSettings(env,userId);
 if(!settings.enabled)return null;
 if(!byokValidProvider(settings.provider)||!byokValidModel(settings.model)
   ||!byokCompatible(settings.provider,settings.model))return {error:'byok_model_not_selected'};
 const row=await keyRow(env,userId,settings.provider);
 if(!row)return {error:'byok_key_missing'};
 let models;try{models=JSON.parse(row.models_json||'[]');}catch{models=[];}
 if(!Array.isArray(models)||!models.some(m=>m.model===settings.model))
  return {error:'byok_model_not_available'};
 let piEnabled=false;
 try{
  const runtime=await env.DB.prepare('SELECT pi_enabled FROM ai_runtime_settings WHERE singleton=1').first();
  piEnabled=runtime?.pi_enabled===1;
 }catch{/* Legacy installations use provider-default runtimes. */}
 return {aiProvider:settings.provider,model:settings.model,
  aiRuntime:piEnabled||settings.provider==='google'?'pi':settings.provider==='anthropic'?'claude':'codex',
  apiSource:'byok',byokKeyVersion:row.key_version};
}
export async function byokCatalog(env,userId){
 const settings=await getByokSettings(env,userId);
 if(!settings.enabled)return null;
 const row=await keyRow(env,userId,settings.provider);
 let models=[];try{models=JSON.parse(row?.models_json||'[]');}catch{}
 if(!Array.isArray(models))models=[];
 models=models.filter(m=>byokCompatible(settings.provider,m.model)).slice(0,10);
 const choice=settings.model&&models.some(m=>m.model===settings.model)
  ?{provider:settings.provider,model:settings.model}:null;
 let piEnabled=false;
 try{
  const runtime=await env.DB.prepare('SELECT pi_enabled FROM ai_runtime_settings WHERE singleton=1').first();
  piEnabled=runtime?.pi_enabled===1;
 }catch{/* Provider-default fallback. */}
 return {providers:[{id:settings.provider,label:BYOK_PROVIDER_LABELS[settings.provider],enabled:1}],
  models,selection:choice,effective:choice||null,defaultModel:null,
  useMyApiKey:true,hideCredits:true,piEnabled:piEnabled||settings.provider==='google'};
}
async function readSettingsOverview(env,userId){
 const settings=await getByokSettings(env,userId);
 let rows=[];try{
  rows=(await env.DB.prepare('SELECT provider,updated_at,models_json FROM ai_user_api_keys WHERE user_id=?')
   .bind(userId).all()).results||[];
 }catch(e){if(!/no such table: ai_user_api_keys/i.test(String(e)))throw e;}
 const providers=Object.keys(BYOK_PROVIDER_LABELS).map(id=>{
  const record=rows.find(r=>r.provider===id);
  let models=[];try{models=JSON.parse(record?.models_json||'[]');}catch{}
  return {id,label:BYOK_PROVIDER_LABELS[id],configured:Boolean(record),
   models:Array.isArray(models)?models.slice(0,10):[],updatedAt:record?.updated_at||null};
 });
 return {useMyApiKey:settings.enabled,provider:settings.provider,model:settings.model,providers};
}
async function parseBody(request,max=4096){
 const raw=await request.text();
 if(new TextEncoder().encode(raw).length>max)throw Error('invalid_byok_request');
 const val=JSON.parse(raw);
 if(!val||typeof val!=='object'||Array.isArray(val))throw Error('invalid_byok_request');
 return val;
}
const errorJson=(json,error,status=409)=>json({error},status);
// Never expose upstream message, URL, headers, or key; only allowlisted diagnostic facts.
function modelDiscoveryFailure(json,e,fallback){
 const raw=String(e?.message||fallback);
 const error=/^(?:byok_|invalid_api_key)/.test(raw)?raw:fallback;
 const d=e?.byokDiagnostic;
 const allowed=typeof d?.code==='string'&&
  /^BYOK_PROVIDER_(?:HTTP_(?:[1-5]\d\d|UNKNOWN)|NETWORK|TIMEOUT|ABORTED|INVALID_JSON|INVALID_SCHEMA)$/.test(d.code);
 const valid=allowed&&['google','openai','anthropic'].includes(d.provider)&&d.stage==='list_models'
  &&Number.isInteger(d.page)&&d.page>=1&&d.page<=12;
 const diagnostic=valid?{code:d.code,provider:d.provider,stage:d.stage,page:d.page,
  ...(Number.isInteger(d.httpStatus)&&d.httpStatus>=100&&d.httpStatus<=599?{httpStatus:d.httpStatus}:{}),
  ...(typeof d.providerStatus==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(d.providerStatus)
    ?{providerStatus:d.providerStatus}:{})}:null;
 return json({error,...(diagnostic?{diagnostic}:{})},503);
}
export async function routeByokRequest({request,env,path,getSession,json}){
 if(!path.startsWith('/api/ai/byok'))return null;
 const user=await getSession(env,request);
 if(!user)return errorJson(json,'unauthorized',401);
 if(path==='/api/ai/byok'&&request.method==='GET')
  return json(await readSettingsOverview(env,user.id));
 let body;
 if(!['PUT','POST','DELETE'].includes(request.method))return errorJson(json,'method_not_allowed',405);
 try{body=await parseBody(request);}catch{return errorJson(json,'invalid_byok_request',400);}
 const {provider}=body;
 if(path==='/api/ai/byok/key'&&request.method==='PUT'){
  if(!byokValidProvider(provider)||typeof body.apiKey!=='string'||!body.apiKey.trim()
    ||body.apiKey.length>2048)return errorJson(json,'invalid_api_key',400);
  let models,encrypted;
  try{
   models=await loadByokModels(provider,body.apiKey.trim());
   encrypted=await encryptByokKey(env,user.id,provider,body.apiKey);
  }catch(e){return modelDiscoveryFailure(json,e,'byok_key_save_failed');}
  const t=now();
  const current=await getByokSettings(env,user.id);
  const replaceSelected=current.provider===provider;
  const first=replaceSelected&&models.some(m=>m.model===current.model)?current.model:models[0].model;
  await env.DB.batch([
   env.DB.prepare('INSERT INTO ai_user_api_keys(user_id,provider,key_version,cipher_hex,iv_hex,models_json,models_updated_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider) DO UPDATE SET key_version=excluded.key_version,cipher_hex=excluded.cipher_hex,iv_hex=excluded.iv_hex,models_json=excluded.models_json,models_updated_at=excluded.models_updated_at,updated_at=excluded.updated_at')
    .bind(user.id,provider,encrypted.keyVersion,encrypted.cipherHex,encrypted.ivHex,JSON.stringify(models),t,t,t),
   env.DB.prepare('INSERT INTO ai_user_byok_settings(user_id,enabled,provider,model,updated_at) VALUES(?,0,?,?,?) ON CONFLICT(user_id) DO UPDATE SET provider=CASE WHEN ai_user_byok_settings.provider IS NULL THEN excluded.provider ELSE ai_user_byok_settings.provider END,model=CASE WHEN ai_user_byok_settings.provider IS NULL OR ai_user_byok_settings.provider=excluded.provider THEN excluded.model ELSE ai_user_byok_settings.model END,updated_at=excluded.updated_at')
    .bind(user.id,provider,first,t)
  ]);
  return json({ok:true,...await readSettingsOverview(env,user.id)});
 }
 if(path==='/api/ai/byok/key'&&request.method==='DELETE'){
  if(!byokValidProvider(provider))return errorJson(json,'invalid_provider',400);
  const settings=await getByokSettings(env,user.id);
  await env.DB.batch([
   env.DB.prepare('DELETE FROM ai_user_api_keys WHERE user_id=? AND provider=?').bind(user.id,provider),
   ...(settings.provider===provider?[
    env.DB.prepare('INSERT INTO ai_user_byok_settings(user_id,enabled,provider,model,updated_at) VALUES(?,0,NULL,NULL,?) ON CONFLICT(user_id) DO UPDATE SET enabled=0,provider=NULL,model=NULL,updated_at=excluded.updated_at')
     .bind(user.id,now())]:[])
  ]);
  return json({ok:true,...await readSettingsOverview(env,user.id)});
 }
 if(path==='/api/ai/byok/settings'&&request.method==='PUT'){
  if(typeof body.useMyApiKey!=='boolean')return errorJson(json,'invalid_byok_request',400);
  const current=await getByokSettings(env,user.id);
  const desiredProvider=body.provider===undefined?current.provider:body.provider;
  const desiredModel=body.model===undefined?current.model:body.model;
  if(body.useMyApiKey){
   if(!byokValidProvider(desiredProvider)||!byokValidModel(desiredModel)
      ||!byokCompatible(desiredProvider,desiredModel))return errorJson(json,'byok_model_not_selected');
   const row=await keyRow(env,user.id,desiredProvider);
   if(!row)return errorJson(json,'byok_key_missing');
   let models=[];try{models=JSON.parse(row.models_json||'[]');}catch{}
   if(!Array.isArray(models)||!models.some(m=>m.model===desiredModel))
    return errorJson(json,'byok_model_not_available');
  }else if(desiredProvider!==null&&!byokValidProvider(desiredProvider))
   return errorJson(json,'invalid_provider',400);
  await env.DB.prepare('INSERT INTO ai_user_byok_settings(user_id,enabled,provider,model,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,provider=excluded.provider,model=excluded.model,updated_at=excluded.updated_at')
   .bind(user.id,Number(body.useMyApiKey),desiredProvider,desiredModel||null,now()).run();
  return json({ok:true,...await readSettingsOverview(env,user.id)});
 }
 if(path==='/api/ai/byok/models/refresh'&&request.method==='POST'){
  if(!byokValidProvider(provider))return errorJson(json,'invalid_provider',400);
  const row=await keyRow(env,user.id,provider);
  if(!row)return errorJson(json,'byok_key_missing');
  let models;
  try{
   const key=await decryptByokKey(env,user.id,provider,row);
   models=await loadByokModels(provider,key);
  }catch(e){return modelDiscoveryFailure(json,e,'byok_models_refresh_failed');}
  await env.DB.prepare('UPDATE ai_user_api_keys SET models_json=?,models_updated_at=? WHERE user_id=? AND provider=? AND key_version=?')
   .bind(JSON.stringify(models),now(),user.id,provider,row.key_version).run();
  return json({ok:true,...await readSettingsOverview(env,user.id)});
 }
 return errorJson(json,'not_found',404);
}
export async function setByokModel(env,userId,provider,model){
 const current=await getByokSettings(env,userId);
 if(!current.enabled)return {error:'byok_not_enabled'};
 if(!byokValidProvider(provider)||!byokCompatible(provider,model))return {error:'invalid_model'};
 const row=await keyRow(env,userId,provider);
 if(!row)return {error:'byok_key_missing'};
 let models=[];try{models=JSON.parse(row.models_json||'[]');}catch{}
 if(!Array.isArray(models)||!models.some(m=>m.model===model))return {error:'byok_model_not_available'};
 await env.DB.prepare('UPDATE ai_user_byok_settings SET provider=?,model=?,updated_at=? WHERE user_id=? AND enabled=1')
  .bind(provider,model,now(),userId).run();
 return {ok:true};
}
export async function byokCredentialForJob(env,job){
 if(job.api_source!=='byok'||!byokValidProvider(job.ai_provider)||!job.byok_key_version)
  throw Error('byok_credential_unavailable');
 const row=await keyRow(env,job.owner_user_id,job.ai_provider);
 if(!row||row.key_version!==job.byok_key_version)throw Error('byok_credential_changed');
 return decryptByokKey(env,job.owner_user_id,job.ai_provider,row);
}
