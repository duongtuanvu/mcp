// Rate source is community-maintained LiteLLM, not a provider pricing API.
// Match direct-provider IDs exactly. Prices: standard tier USD per 1M tokens.
export const MODEL_PRICE_MAP_URL='https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
export const MODEL_PRICE_SOURCE='LiteLLM (community)';
const directProvider={openai:'openai',anthropic:'anthropic',google:'gemini'};
const validRate=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
export function priceForModel(provider,model,map){
 const direct=directProvider[provider];
 if(!direct||!map||typeof map!=='object'||Array.isArray(map))return null;
 const keys=provider==='google'?['gemini/'+model,model]:[direct+'/'+model,model];
 for(const key of keys){
  const v=map[key];
  if(!v||typeof v!=='object'||v.litellm_provider!==direct)continue;
  if(v.mode&&!['chat','completion','responses'].includes(v.mode))continue;
  const input=v.input_cost_per_token,output=v.output_cost_per_token,cache=v.cache_read_input_token_cost;
  if(!validRate(input)||input===0||!validRate(output)||output===0||!validRate(cache))continue;
  return {inputUsdPerMillion:Number((input*1_000_000).toPrecision(12)),
   outputUsdPerMillion:Number((output*1_000_000).toPrecision(12)),
   cacheReadUsdPerMillion:Number((cache*1_000_000).toPrecision(12))};
 }
 return null;
}
export async function fetchModelPriceMap(){
 let res;try{res=await fetch(MODEL_PRICE_MAP_URL,{headers:{accept:'application/json'},signal:AbortSignal.timeout(20000)})}
 catch{throw Error('model_pricing_unavailable')}
 if(!res.ok)throw Error('model_pricing_unavailable');
 try{
  const data=await res.json();
  if(!data||Array.isArray(data)||typeof data!=='object'||!data.sample_spec)throw Error();
  return data;
 }catch{throw Error('model_pricing_invalid_response')}
}
