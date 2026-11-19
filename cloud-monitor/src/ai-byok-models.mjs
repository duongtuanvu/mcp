// Key-specific models. Only the ten most recent compatible models are shown.
// Anthropic created_at and OpenAI created are API metadata; Gemini does not
// publish release dates, so fallback order is version-based, not a fake date.
export const BYOK_PROVIDER_LABELS=Object.freeze({openai:'OpenAI',anthropic:'Claude',google:'Gemini'});
export const byokValidProvider=p=>Object.hasOwn(BYOK_PROVIDER_LABELS,p);
export const byokValidModel=m=>typeof m==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(m);
const EXCLUDED=/(?:embedding|transcrib|audio|speech|realtime|live|tts|image|vision-only|moderation|search|video|veo|imagen|learnlm|robotics|computer-use|computer_use)/i;
export function byokCompatible(provider,model) {
 if(!byokValidProvider(provider)||!byokValidModel(model)||EXCLUDED.test(model))return false;
 if(provider==='openai')return /^(?:gpt-(?:4|5|6|7)(?:[.\-]|$)|o[3-9](?:[.\-]|$)|codex-)/i.test(model);
 if(provider==='anthropic')return /^claude-/i.test(model);
 return /^gemini-[0-9]/i.test(model);
}
function geminiVersion(id) {
 const m=/^gemini-(\d+)(?:\.(\d+))?(?:[.-](.*))?$/i.exec(id);
 if(!m)return 0;
 return Number(m[1])*1e6+Number(m[2]||0)*1e4+(m[3]?.includes('preview')?2:1);
}
export function topTenByokModels(provider,records) {
 const models=new Map();
 for(const item of records){
  const id=provider==='google'?String(item?.name||'').replace(/^models\//,''):String(item?.id||'');
  if(!byokCompatible(provider,id))continue;
  if(provider==='google'&&!item?.supportedGenerationMethods?.includes('generateContent'))continue;
  const ts=provider==='openai'?Number(item.created||0):
    provider==='anthropic'?Date.parse(item.created_at||'')/1000:geminiVersion(id);
  const score=Number.isFinite(ts)?ts:0;
  const existing=models.get(id);
  if(!existing||score>existing.sortScore)
    models.set(id,{provider,model:id,display_name:String(item.display_name||item.displayName||id).slice(0,150),
      enabled:true,sortScore:score});
 }
 return [...models.values()].sort((a,b)=>b.sortScore-a.sortScore||a.model.localeCompare(b.model))
  .slice(0,10).map(({sortScore,...x})=>x);
}
export async function loadByokModels(provider,apiKey,{fetchFn=fetch}={}) {
 if(!byokValidProvider(provider)||typeof apiKey!=='string'||apiKey.length>2048)throw Error('invalid_provider');
 let url,headers={accept:'application/json'};
 if(provider==='openai'){url='https://api.openai.com/v1/models';headers.authorization='Bearer '+apiKey;}
 else if(provider==='anthropic'){url='https://api.anthropic.com/v1/models?limit=100';headers['x-api-key']=apiKey;headers['anthropic-version']='2023-06-01';}
 else{url='https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';headers['x-goog-api-key']=apiKey;}
 const collected=[];
 for(let i=0;i<12&&url;i++){
  let response;
  try{response=await fetchFn(url,{headers,signal:AbortSignal.timeout(15000)});}
  catch{throw Error('byok_provider_unavailable');}
  if(!response.ok)throw Error([401,403].includes(response.status)?'byok_invalid_api_key':'byok_provider_unavailable');
  let body;try{body=await response.json();}catch{throw Error('byok_models_invalid_response');}
  const list=provider==='google'?body.models:body.data;
  if(!Array.isArray(list))throw Error('byok_models_invalid_response');
  collected.push(...list);
  if(collected.length>=1200)break;
  let cursor=provider==='google'?body.nextPageToken:
    provider==='anthropic'&&body.has_more?body.last_id:null;
  if(!cursor||provider==='openai')break;
  const next=new URL(url);
  next.searchParams.set(provider==='google'?'pageToken':'after_id',cursor);
  url=next.toString();
 }
 const models=topTenByokModels(provider,collected);
 if(!models.length)throw Error('byok_no_compatible_models');
 return models;
}
