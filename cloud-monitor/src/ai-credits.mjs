import {sanitizeUsage} from './ai-usage.mjs';

export const MIN_CREDIT_TO_SEND=10;
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export function calculateCredits(usage,policy){
 const u=sanitizeUsage(usage);
 if(!u||!policy)return null;
 const input=u.input_tokens??0,output=u.output_tokens??0,cache=u.cached_input_tokens??0;
 const inputPrice=Number(policy.input_usd_per_million);
 const outputPrice=Number(policy.output_usd_per_million);
 const cachePrice=Number(policy.cache_read_usd_per_million);
 const rate=Number(policy.rate);
 if(![inputPrice,outputPrice,cachePrice].every(valid)||!Number.isFinite(rate)||rate<=0)return null;
 // Input tokens from the SDK include cached input tokens. Never bill cache twice.
 if(cache>input)return null;
 const costUsd=((input-cache)*inputPrice+output*outputPrice+cache*cachePrice)/1_000_000;
 const rawCredits=costUsd*1000*rate;
 // Tolerate floating point noise at an integer boundary, then round UP per whole job.
 const credits=rawCredits<=0?0:Math.ceil(rawCredits-1e-10);
 if(!Number.isSafeInteger(credits)||credits<0)return null;
 return {input,output,cache,costUsd,credits};
}

// An agent can report usage after failed/cancelled jobs, or replay a completion.
// Recalculate total job charge and debit ONLY its incremental difference.
// D1 batch is a single SQLite transaction, so wallet and per-job ledger agree.
export async function settleJobCredits(env,jobId){
 const row=await env.DB.prepare(
  'SELECT j.id,j.owner_user_id,j.status,j.usage_json,p.rate,p.input_usd_per_million,'
  +'p.output_usd_per_million,p.cache_read_usd_per_million '
  +'FROM ai_jobs j JOIN ai_job_credit_rates p ON p.job_id=j.id WHERE j.id=?'
 ).bind(jobId).first();
 if(!row||!['completed','failed','cancelled','needs_review'].includes(row.status))return null;
 let usage=null;try{usage=JSON.parse(row.usage_json||'null')}catch{}
 const computed=calculateCredits(usage,row);
 if(!computed||computed.credits===0)return null;
 const t=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare('UPDATE ai_credit_wallets SET balance_credits=balance_credits-MAX(0,?-COALESCE('
   +'(SELECT credits_charged FROM ai_job_credit_charges WHERE job_id=?),0)),updated_at=? WHERE user_id=?')
    .bind(computed.credits,jobId,t,row.owner_user_id),
  env.DB.prepare('INSERT INTO ai_job_credit_charges(job_id,owner_user_id,input_tokens,output_tokens,cache_tokens,cost_usd,credits_charged,updated_at)'
   +' VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET input_tokens=excluded.input_tokens,'
   +'output_tokens=excluded.output_tokens,cache_tokens=excluded.cache_tokens,cost_usd=excluded.cost_usd,'
   +'credits_charged=excluded.credits_charged,updated_at=excluded.updated_at '
   +'WHERE excluded.credits_charged>ai_job_credit_charges.credits_charged')
   .bind(jobId,row.owner_user_id,computed.input,computed.output,computed.cache,computed.costUsd,computed.credits,t)
 ]);
 return computed;
}
