// Read-only LinSuMi administration overview. Aggregates only metadata and
// billing ledger values; never exposes prompts, SDK events, or uploaded files.
import {hubOnline} from './ai-websocket-api.mjs';
const ICT_OFFSET = 7 * 3600;
const DAY = 86400;
const PRESENCE_TTL = 75;
const PERIODS = new Set(['today','7d','30d']);
const numeric = value => Number(value ?? 0) || 0;
const row = async (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const rows = async (db, sql, ...params) => (await db.prepare(sql).bind(...params).all()).results || [];

export function dashboardWindow(period, now) {
  if (!PERIODS.has(period)) return null;
  const startToday = Math.floor((now + ICT_OFFSET) / DAY) * DAY - ICT_OFFSET;
  const start = period === 'today' ? startToday :
    startToday - (period === '7d' ? 6 : 29) * DAY;
  return {start, end:now, step:period==='today'?3600:DAY,
    offset:ICT_OFFSET, count:period==='today'?24:period==='7d'?7:30};
}

function timeline(window, source) {
  const {start,end,step,offset}=window;
  const first=Math.floor((start+offset)/step);
  const last=Math.floor((end+offset)/step);
  const values=new Map(source.map(r=>[numeric(r.bucket),r]));
  const output=[];
  for(let bucket=first;bucket<=last;bucket++){
    const data=values.get(bucket);
    const label=step===3600?String(bucket%24).padStart(2,'0')+':00':
      new Date(bucket*DAY*1000).toISOString().slice(5,10).split('-').reverse().join('/');
    output.push({label,bucket,jobs:numeric(data?.jobs),completed:numeric(data?.completed),
      failed:numeric(data?.failed),costUsd:numeric(data?.cost_usd),
      credits:numeric(data?.credits)});
  }
  return output;
}

export async function routeAdminDashboard({request,env,path,getSession,json,now}) {
  if(path!=='/api/admin/dashboard') return null;
  if(request.method!=='GET')return json({error:'method_not_allowed'},405);
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  if(user.role!=='admin')return json({error:'forbidden'},403);
  const url=new URL(request.url);
  const period=url.searchParams.get('period')||'7d';
  const t=now(),window=dashboardWindow(period,t);
  if(!window)return json({error:'invalid_period'},400);
  const db=env.DB,{start,end,step,offset}=window;
  const [userStats,pcStats,jobStats,billing,tokenTotals,series,models,pcs,recentJobs,lowCredit] =
    await Promise.all([
      row(db,'SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END),0) new_users FROM users',start),
      row(db,`SELECT COUNT(*) total,
        COALESCE(SUM(CASE WHEN p.last_seen_at>=? THEN 1 ELSE 0 END),0) online
        FROM monitor_devices d LEFT JOIN ai_agent_presence p ON p.device_id=d.id
        WHERE d.disabled_at IS NULL`,t-PRESENCE_TTL),
      row(db,`SELECT COUNT(*) total,
        COALESCE(SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END),0) completed,
        COALESCE(SUM(CASE WHEN status IN ('failed','needs_review') THEN 1 ELSE 0 END),0) failed,
        COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) cancelled,
        COALESCE(SUM(CASE WHEN status IN ('queued','claimed','running','waiting_approval','verifying') THEN 1 ELSE 0 END),0) active,
        COUNT(DISTINCT owner_user_id) active_users
        FROM ai_jobs WHERE created_at BETWEEN ? AND ?`,start,end),
      row(db,`SELECT COALESCE(SUM(c.cost_usd),0) cost_usd,
        COALESCE(SUM(c.credits_charged),0) credits
        FROM ai_job_credit_charges c JOIN ai_jobs j ON j.id=c.job_id
        WHERE j.created_at BETWEEN ? AND ?`,start,end),
      row(db,`SELECT COALESCE(SUM(c.input_tokens),0) input_tokens,
        COALESCE(SUM(c.output_tokens),0) output_tokens,
        COALESCE(SUM(c.cache_tokens),0) cache_tokens
        FROM ai_job_credit_charges c JOIN ai_jobs j ON j.id=c.job_id
        WHERE j.created_at BETWEEN ? AND ?`,start,end),
      rows(db,`SELECT CAST((j.created_at+?)/? AS INTEGER) bucket,
        COUNT(*) jobs,
        SUM(CASE WHEN j.status='completed' THEN 1 ELSE 0 END) completed,
        SUM(CASE WHEN j.status IN ('failed','needs_review') THEN 1 ELSE 0 END) failed,
        COALESCE(SUM(c.cost_usd),0) cost_usd,
        COALESCE(SUM(c.credits_charged),0) credits
        FROM ai_jobs j LEFT JOIN ai_job_credit_charges c ON c.job_id=j.id
        WHERE j.created_at BETWEEN ? AND ?
        GROUP BY bucket ORDER BY bucket`,offset,step,start,end),
      rows(db,`SELECT COALESCE(j.ai_provider,'unknown') provider,COALESCE(j.ai_model,'unknown') model,
        COUNT(*) jobs,COALESCE(SUM(c.cost_usd),0) cost_usd,
        COALESCE(SUM(c.credits_charged),0) credits
        FROM ai_jobs j LEFT JOIN ai_job_credit_charges c ON c.job_id=j.id
        WHERE j.created_at BETWEEN ? AND ?
        GROUP BY j.ai_provider,j.ai_model ORDER BY cost_usd DESC,jobs DESC LIMIT 8`,start,end),
      rows(db,`SELECT d.id,d.display_name,u.username owner,
        p.last_seen_at,s.current_version,s.update_status,
        (SELECT h.doctor_ok FROM pc_health_reports h WHERE h.device_id=d.id
         ORDER BY h.reported_at DESC,h.rowid DESC LIMIT 1) doctor_ok
        FROM monitor_devices d JOIN users u ON u.id=d.owner_user_id
        LEFT JOIN ai_agent_presence p ON p.device_id=d.id
        LEFT JOIN pc_update_state s ON s.device_id=d.id
        WHERE d.disabled_at IS NULL ORDER BY d.created_at DESC LIMIT 20`),
      rows(db,`SELECT j.id,j.status,j.created_at,j.finished_at,j.ai_provider,j.ai_model,
        u.username,c.cost_usd,c.credits_charged,c.input_tokens,c.output_tokens,c.cache_tokens
        FROM ai_jobs j JOIN users u ON u.id=j.owner_user_id
        LEFT JOIN ai_job_credit_charges c ON c.job_id=j.id
        WHERE j.created_at BETWEEN ? AND ?
        ORDER BY j.created_at DESC,j.rowid DESC LIMIT 8`,start,end),
      row(db,'SELECT COUNT(*) total FROM ai_credit_wallets WHERE balance_credits<10')
    ]);
  const finished=numeric(jobStats.completed)+numeric(jobStats.failed)+numeric(jobStats.cancelled);
  // D1 presence becomes stale while an idle Agent holds a healthy WebSocket.
  // Query the authoritative per-PC DO only for small fleets to cap request cost.
  // For larger fleets or missing DO bindings, use signed Agent presence fallback.
  const websocketStatus=Boolean(env.AI_CONNECTION_HUB)&&numeric(pcStats.total)<=20;
  const liveStates=websocketStatus?await Promise.all(pcs.map(async p=>{
    try{return await hubOnline(env,p.id)}catch{return null}
  })):null;
  const pcList=pcs.map((p,i)=>({id:p.id,name:p.display_name,owner:p.owner,
    online:liveStates?.[i]??(p.last_seen_at!=null&&numeric(p.last_seen_at)>=t-PRESENCE_TTL),
    lastSeenAt:p.last_seen_at??null,version:p.current_version??null,
    updateStatus:p.update_status??null,doctorOk:p.doctor_ok===null?null:p.doctor_ok===1}));
  const onlineCount=websocketStatus?pcList.filter(p=>p.online).length:numeric(pcStats.online);
  return json({
    period,start,end,timezone:'Asia/Ho_Chi_Minh',
    users:{total:numeric(userStats.total),new:numeric(userStats.new_users),active:numeric(jobStats.active_users)},
    pcs:{total:numeric(pcStats.total),online:onlineCount,shown:pcList.length,
      statusSource:websocketStatus?'websocket':'presence',
      presenceWindowSeconds:PRESENCE_TTL,items:pcList},
    jobs:{total:numeric(jobStats.total),completed:numeric(jobStats.completed),
      failed:numeric(jobStats.failed),cancelled:numeric(jobStats.cancelled),
      active:numeric(jobStats.active),successRate:finished?Math.round(numeric(jobStats.completed)/finished*1000)/10:null},
    cost:{usd:numeric(billing.cost_usd),credits:numeric(billing.credits),
      inputTokens:numeric(tokenTotals.input_tokens),outputTokens:numeric(tokenTotals.output_tokens),
      cacheTokens:numeric(tokenTotals.cache_tokens)},
    timeline:timeline(window,series),
    models:models.map(m=>({provider:m.provider,model:m.model,jobs:numeric(m.jobs),
      costUsd:numeric(m.cost_usd),credits:numeric(m.credits)})),
    recentJobs:recentJobs.map(j=>({id:j.id,username:j.username,
      provider:j.ai_provider,model:j.ai_model,status:j.status,createdAt:j.created_at,
      finishedAt:j.finished_at,costUsd:j.cost_usd==null?null:numeric(j.cost_usd),
      credits:j.credits_charged==null?null:numeric(j.credits_charged),
      inputTokens:numeric(j.input_tokens),outputTokens:numeric(j.output_tokens),
      cacheTokens:numeric(j.cache_tokens)})),
    alerts:{offlinePcs:Math.max(0,numeric(pcStats.total)-onlineCount),
      failedJobs:numeric(jobStats.failed),lowCreditUsers:numeric(lowCredit.total),
      unhealthyPcs:pcList.filter(p=>p.doctorOk===false||p.updateStatus==='needs_attention').length}
  });
}
