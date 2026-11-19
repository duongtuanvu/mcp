// Catalog/selection owned by Cloudflare D1. Browser may not choose a job model.
import {fetchModelPriceMap,priceForModel,MODEL_PRICE_SOURCE} from './ai-model-pricing.mjs';
import {resolveByokSelection,byokCatalog,getByokSettings,setByokModel} from './ai-byok-api.mjs';
const providerLabels={openai:'ChatGPT',anthropic:'Claude',google:'Gemini'};
const validProvider=p=>Object.hasOwn(providerLabels,p);
const validModel=m=>typeof m==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(m);
// Restrict Codex selection to text/code-capable general and Codex models.
export const codexCompatibleModel=m=>validModel(m)&&/^(?:gpt-(?:4|5|6|7)(?:[.\-]|$)|o[3-9](?:[.\-]|$)|codex-)/i.test(m)
  &&!/(?:image|audio|realtime|transcribe|tts|embedding|moderation|search|live)/i.test(m);
export const claudeCompatibleModel=m=>validModel(m)&&/^claude-/i.test(m);
const now=()=>Math.floor(Date.now()/1000);
// Server-side secrets only; credentials never travel to the browser or the PC Agent.
const modelApiKey=(env,p)=>p==='openai'
  ?(env.OPENAI_MODELS_API_KEY||env.OPENAI_API_KEY)
  :p==='anthropic'
    ?(env.ANTHROPIC_MODELS_API_KEY||env.ANTHROPIC_API_KEY)
    :(env.GEMINI_MODELS_API_KEY||env.GEMINI_API_KEY||env.GOOGLE_API_KEY);
const requiredSecret=p=>({openai:'OPENAI_MODELS_API_KEY',anthropic:'ANTHROPIC_MODELS_API_KEY',google:'GEMINI_MODELS_API_KEY'})[p];

const readList=async(q,...args)=>(await q.bind(...args).all()).results||[];
// Determine the harness only on the server when the job is created.
export function runtimeForProvider(provider, piEnabled=false) {
  if(!['openai','anthropic','google'].includes(provider))throw Error('provider_runtime_unavailable');
  if(piEnabled)return 'pi';
  if(provider==='openai')return 'codex';
  if(provider==='anthropic')return 'claude';
  throw Error('provider_runtime_unavailable');
}
export async function currentRuntimePolicy(env){
  let row;
  try{row=await env.DB.prepare('SELECT pi_enabled,updated_at FROM ai_runtime_settings WHERE singleton=1').bind().first();}
  catch{return {piEnabled:false,updatedAt:null};} // Legacy installs stay on default runtime.
  return {piEnabled:row?.pi_enabled===1,updatedAt:row?.updated_at??null};
}

export async function resolveJobModel(env,userId){
  const own=await resolveByokSelection(env,userId);
  if(own)return own;
  const choice=await env.DB.prepare('SELECT COALESCE(uam.provider,d.provider) provider,COALESCE(uam.model,d.model) model FROM users u CROSS JOIN ai_global_default d LEFT JOIN user_ai_model uam ON uam.user_id=u.id WHERE u.id=? AND d.singleton=1').bind(userId).first();
  if(!choice?.provider||!choice?.model)return {error:'ai_default_not_configured'};
  const active=await env.DB.prepare('SELECT p.enabled pe,m.enabled me FROM ai_providers p JOIN ai_models m ON m.provider=p.id WHERE p.id=? AND m.model=?').bind(choice.provider,choice.model).first();
  if(!active?.pe||!active?.me)return {error:'selected_ai_model_disabled'};
  const policy=await currentRuntimePolicy(env);
  let aiRuntime;try{aiRuntime=runtimeForProvider(choice.provider,policy.piEnabled);}
  catch{return {error:'provider_runtime_unavailable'};}
  if(choice.provider==='anthropic'&&!claudeCompatibleModel(choice.model))return {error:'model_not_claude_compatible'};
  if(choice.provider==='openai'&&!codexCompatibleModel(choice.model))return {error:'model_not_codex_compatible'};
  if(choice.provider==='google'&&!/^gemini-/i.test(choice.model))return {error:'model_not_gemini_compatible'};
  return {aiProvider:choice.provider,model:choice.model,aiRuntime};
}
async function catalog(env,user,admin){
  if(!admin){const own=await byokCatalog(env,user.id);if(own)return own;}
  const providers=await readList(env.DB.prepare("SELECT id,label,enabled,last_sync_at FROM ai_providers ORDER BY CASE id WHEN 'openai' THEN 0 WHEN 'anthropic' THEN 1 ELSE 2 END"));
  const models=await readList(env.DB.prepare(
    'SELECT m.provider,m.model,m.display_name,m.enabled,m.verified_at,p.input_usd_per_million,'
    +'p.output_usd_per_million,p.cache_read_usd_per_million,p.pricing_source,p.pricing_updated_at '
    +'FROM ai_models m LEFT JOIN ai_model_prices p ON p.provider=m.provider AND p.model=m.model ORDER BY m.provider,m.model'
  ));
  const defaultModel=await env.DB.prepare('SELECT provider,model FROM ai_global_default WHERE singleton=1').bind().first();
  const selection=await env.DB.prepare('SELECT provider,model FROM user_ai_model WHERE user_id=?').bind(user.id).first();
  const policy=await currentRuntimePolicy(env);
  return {providers:admin?providers:providers.filter(p=>p.enabled),models:admin?models:models.filter(m=>m.enabled&&providers.some(p=>p.enabled&&p.id===m.provider)),defaultModel,selection,effective:selection||defaultModel,runtime:policy.piEnabled?'pi':'provider-default',piEnabled:policy.piEnabled,
    ...(admin?{apiKeysConfigured:Object.fromEntries(Object.keys(providerLabels).map(id=>[id,Boolean(modelApiKey(env,id))]))}:{})};
}
async function officialModels(env,provider){
  const key=modelApiKey(env,provider);
  if(!key)throw Error('provider_api_key_missing');
  let url,headers={accept:'application/json'};
  if(provider==='openai'){url='https://api.openai.com/v1/models';headers.authorization='Bearer '+key;}
  else if(provider==='anthropic'){url='https://api.anthropic.com/v1/models?limit=100';headers['x-api-key']=key;headers['anthropic-version']='2023-06-01';}
  else{url='https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';headers['x-goog-api-key']=key;}
  const models=new Map();
  for(let n=0;n<30&&url;n++){
    const res=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error([401,403].includes(res.status)?'official_models_auth_failed':'official_models_api_failed');
    const data=await res.json(),entries=provider==='google'?data.models:data.data;
    if(!Array.isArray(entries))throw Error('official_models_invalid_response');
    for(const item of entries){
      const id=provider==='google'?String(item.name||'').replace(/^models\//,''):item.id;
      if(!validModel(id))continue;
      if(provider==='openai'&&!codexCompatibleModel(id))continue;
      if(provider==='anthropic'&&!/^claude-/i.test(id))continue;
      if(provider==='google'&&(!/^gemini-/i.test(id)||!item.supportedGenerationMethods?.includes('generateContent')))continue;
      models.set(id,String(item.display_name||item.displayName||id).slice(0,160));
    }
    const cursor=provider==='anthropic'&&data.has_more?data.last_id:provider==='google'?data.nextPageToken:null;
    if(!cursor)break;
    const u=new URL(url);u.searchParams.set(provider==='google'?'pageToken':'after_id',cursor);url=u.toString();
  }
  if(!models.size)throw Error('official_models_empty');
  return models;
}
export async function routeAiModelRequest({request,env,path,getSession,json}){
  if(!path.startsWith('/api/ai/models')&&!path.startsWith('/api/admin/ai/'))return null;
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  // AI administration relies on D1 role, not legacy env username allowlists.
  const admin=user.role==='admin';
  if(path.startsWith('/api/admin/ai/')&&!admin)return json({error:'forbidden'},403);
  if(path==='/api/ai/models'&&request.method==='GET')return json(await catalog(env,user,false));
  if(path==='/api/admin/ai/models'&&request.method==='GET')return json(await catalog(env,user,true));
  if(path==='/api/admin/ai/runtime'&&request.method==='GET')return json(await currentRuntimePolicy(env));
  if(path==='/api/admin/ai/users'&&request.method==='GET')return json({users:await readList(env.DB.prepare('SELECT id,username,role FROM users ORDER BY username LIMIT 500'))});
  if(!['POST','PUT'].includes(request.method))return json({error:'method_not_allowed'},405);
  let b;try{const raw=await request.text();if(raw.length>4096)throw Error();b=JSON.parse(raw);}catch{return json({error:'invalid_json'},400);}
  const {provider,model}=b||{};
  if(path==='/api/admin/ai/runtime'&&request.method==='PUT'){
    if(!b||Object.keys(b).sort().join(',')!=='piEnabled'||typeof b.piEnabled!=='boolean')
      return json({error:'invalid_runtime_settings'},400);
    await env.DB.prepare('UPDATE ai_runtime_settings SET pi_enabled=?,updated_at=? WHERE singleton=1')
      .bind(Number(b.piEnabled),now()).run();
    return json(await currentRuntimePolicy(env));
  }
  if(path==='/api/ai/models/selection'&&request.method==='PUT'){
    const own=await getByokSettings(env,user.id);
    if(own.enabled){
      const result=await setByokModel(env,user.id,provider,model);
      return result.error?json({error:result.error},409):json(await byokCatalog(env,user.id));
    }
    if(provider===null&&model===null)await env.DB.prepare('DELETE FROM user_ai_model WHERE user_id=?').bind(user.id).run();
    else{
      if(!validProvider(provider)||!validModel(model))return json({error:'invalid_model'},400);
      if(provider==='openai'&&!codexCompatibleModel(model))return json({error:'model_not_codex_compatible'},409);
      if(provider==='anthropic'&&!claudeCompatibleModel(model))return json({error:'model_not_claude_compatible'},409);
      if(provider==='google'&&!/^gemini-/i.test(model))return json({error:'model_not_gemini_compatible'},409);
      const row=await env.DB.prepare('SELECT p.enabled pe,m.enabled me FROM ai_providers p JOIN ai_models m ON m.provider=p.id WHERE p.id=? AND m.model=?').bind(provider,model).first();
      if(!row?.pe||!row?.me)return json({error:'selected_ai_model_disabled'},409);
      await env.DB.prepare('INSERT INTO user_ai_model(user_id,provider,model,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider,model=excluded.model,updated_at=excluded.updated_at').bind(user.id,provider,model,now()).run();
    }
    return json(await catalog(env,user,false));
  }
  if(path==='/api/admin/ai/providers'&&request.method==='POST'){
    if(!validProvider(provider)||typeof b.enabled!=='boolean')return json({error:'invalid_provider'},400);
    const current=await env.DB.prepare('SELECT provider FROM ai_global_default WHERE singleton=1').bind().first();
    if(!b.enabled&&current?.provider===provider)return json({error:'clear_default_first'},409);
    await env.DB.prepare('UPDATE ai_providers SET enabled=? WHERE id=?').bind(Number(b.enabled),provider).run();return json({ok:true});
  }
  if(path==='/api/admin/ai/models/toggle'&&request.method==='POST'){
    if(!validProvider(provider)||!validModel(model)||typeof b.enabled!=='boolean')return json({error:'invalid_model'},400);
    const current=await env.DB.prepare('SELECT provider,model FROM ai_global_default WHERE singleton=1').bind().first();
    if(!b.enabled&&current?.provider===provider&&current?.model===model)return json({error:'clear_default_first'},409);
    const row=await env.DB.prepare('UPDATE ai_models SET enabled=?,updated_at=? WHERE provider=? AND model=? RETURNING model').bind(Number(b.enabled),now(),provider,model).first();
    return row?json({ok:true}):json({error:'model_not_found'},404);
  }
  if(path==='/api/admin/ai/default'&&request.method==='POST'){
    if(provider===null&&model===null)await env.DB.prepare('UPDATE ai_global_default SET provider=NULL,model=NULL,updated_at=? WHERE singleton=1').bind(now()).run();
    else{
      if(!validProvider(provider)||!validModel(model))return json({error:'invalid_model'},400);
      if(provider==='openai'&&!codexCompatibleModel(model))return json({error:'model_not_codex_compatible'},409);
      if(provider==='anthropic'&&!claudeCompatibleModel(model))return json({error:'model_not_claude_compatible'},409);
      if(provider==='google'&&!/^gemini-/i.test(model))return json({error:'model_not_gemini_compatible'},409);
      const row=await env.DB.prepare('SELECT p.enabled pe,m.enabled me FROM ai_providers p JOIN ai_models m ON m.provider=p.id WHERE p.id=? AND m.model=?').bind(provider,model).first();
      if(!row?.pe||!row?.me)return json({error:'selected_ai_model_disabled'},409);
      await env.DB.prepare('UPDATE ai_global_default SET provider=?,model=?,updated_at=? WHERE singleton=1').bind(provider,model,now()).run();
    }
    return json({ok:true});
  }
  if(path==='/api/admin/ai/users/role'&&request.method==='POST'){
    if(typeof b.userId!=='string'||!['admin','member'].includes(b.role))return json({error:'invalid_role'},400);
    if(b.userId===user.id&&b.role!=='admin')return json({error:'cannot_demote_self'},409);
    const row=await env.DB.prepare('UPDATE users SET role=?,updated_at=? WHERE id=? RETURNING id').bind(b.role,now(),b.userId).first();
    return row?json({ok:true}):json({error:'user_not_found'},404);
  }
  if(path==='/api/admin/ai/models/sync'&&request.method==='POST'){
    if(!validProvider(provider))return json({error:'invalid_provider'},400);
    let data;try{data=await officialModels(env,provider);}
    catch(e){
      if(e.message==='provider_api_key_missing')return json({error:'provider_api_key_missing',provider,secretName:requiredSecret(provider)},503);
      if(e.message==='official_models_auth_failed')return json({error:'official_models_auth_failed',provider,secretName:requiredSecret(provider)},502);
      return json({error:'official_models_sync_failed',provider},502);
    }
    let priceMap;try{priceMap=await fetchModelPriceMap();}
    catch(e){return json({error:e.message==='model_pricing_invalid_response'?'model_pricing_invalid_response':'model_pricing_unavailable'},502);}
    const priced=[...data].map(([id,label])=>({id,label,rates:priceForModel(provider,id,priceMap)})).filter(row=>row.rates!==null);
    if(!priced.length)return json({error:'no_models_with_complete_pricing',provider,total:data.size},409);
    const t=now(),statements=[];
    for(const {id,label,rates} of priced){
      statements.push(env.DB.prepare(
        'INSERT INTO ai_models(provider,model,display_name,enabled,verified_at,updated_at) VALUES(?,?,?,1,?,?) '
        +'ON CONFLICT(provider,model) DO UPDATE SET display_name=excluded.display_name,verified_at=excluded.verified_at,updated_at=excluded.updated_at'
      ).bind(provider,id,label,t,t));
      statements.push(env.DB.prepare(
        'INSERT INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES(?,?,?,?,?,?,?) '
        +'ON CONFLICT(provider,model) DO UPDATE SET input_usd_per_million=excluded.input_usd_per_million,'
        +'output_usd_per_million=excluded.output_usd_per_million,cache_read_usd_per_million=excluded.cache_read_usd_per_million,'
        +'pricing_source=excluded.pricing_source,pricing_updated_at=excluded.pricing_updated_at'
      ).bind(provider,id,rates.inputUsdPerMillion,rates.outputUsdPerMillion,rates.cacheReadUsdPerMillion,MODEL_PRICE_SOURCE,t));
    }
    statements.push(env.DB.prepare('UPDATE ai_providers SET last_sync_at=? WHERE id=?').bind(t,provider));
    await env.DB.batch(statements);
    return json({ok:true,count:priced.length,skipped:data.size-priced.length,total:data.size,pricingSource:MODEL_PRICE_SOURCE});
  }
  return json({error:'not_found'},404);
}
