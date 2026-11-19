// Browser + device-scoped AI job transport. No OpenAI calls in Worker.
import { verifyAiAgentBody, verifySessionToken, sanitizeEventPayload, MAX_PROMPT_LEN, LEASE_SECONDS, SESSION_SECONDS, HEARTBEAT_STALE_SECONDS, agentProofMessage } from './ai-agent-protocol.mjs';
import { randomHex, sha, changed, UUID } from './monitor-security.mjs';
import { verifyClaimProof } from './device-api.mjs';
import { hubOnline, hubCall, hubNotify } from './ai-websocket-api.mjs';
import { usageJson, sanitizeUsage } from './ai-usage.mjs';
import {resolveJobModel} from './ai-models-api.mjs';
import {byokCredentialForJob} from './ai-byok-api.mjs';
import {MIN_CREDIT_TO_SEND,settleJobCredits} from './ai-credits.mjs';
import {workflowForJob,composeWorkflowJobPrompt} from './workflow-api.mjs';

const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'needs_review']);
const ACTIVE = new Set(['queued', 'claimed', 'running', 'waiting_approval', 'verifying']);
const PRESENCE_TTL_SECONDS = 75;
const QUEUED_TTL_SECONDS = 75;
const MAX_COMPLETION_BYTES = 1024 * 1024;
// A failed Gemini model turn is safe to leave ONLY after the Agent's ordered
// event stream has acknowledged its final failure and contains no tool activity.
// An absent source-sequenced final event is not proof of an empty tool trace:
// PcAgent may have finalized D1 while event delivery was unavailable.
// Never use this exception for needs_review, active work or other failures.
async function canContinueAfterFailedGeminiTurn(env, previous) {
  if (previous?.status!=='failed' || previous.error_code!=='PI_MODEL_TURN_FAILED'
    || previous.ai_provider!=='google' || previous.ai_runtime!=='pi'
    || previous.finished_at==null) return false;
  const proof=await env.DB.prepare(
    "SELECT "
    + "EXISTS(SELECT 1 FROM ai_job_events WHERE job_id=? AND event_type='job.failed' "
    + "AND source_seq IS NOT NULL AND json_extract(payload_json,'$.errorCode')='PI_MODEL_TURN_FAILED') AS final_failure_ack, "
    + "EXISTS(SELECT 1 FROM ai_job_events WHERE job_id=? AND "
    + "(event_type LIKE 'tool.%' OR event_type LIKE 'approval.%')) AS side_effect_seen"
  ).bind(previous.id,previous.id).first();
  return Number(proof?.final_failure_ack)===1 && Number(proof?.side_effect_seen)===0;
}

// Short, bounded grace period for an Agent WebSocket that is reconnecting.
// This is not an offline job queue: if the Agent remains offline, reject without creating a job.
async function awaitOnlineAgent(env, deviceId) {
  for (const delayMs of [0, 600, 1100, 1500, 1800]) {
    if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
    try { if (await hubOnline(env, deviceId)) return true; } catch { /* Transient Durable Object failure. */ }
  }
  return false;
}
async function touchPresence(env, deviceId, t) {
  await env.DB.prepare('INSERT INTO ai_agent_presence(device_id,last_seen_at) VALUES(?,?) '
    + 'ON CONFLICT(device_id) DO UPDATE SET last_seen_at=excluded.last_seen_at '
    + 'WHERE ai_agent_presence.last_seen_at<excluded.last_seen_at-10').bind(deviceId,t).run();
}
async function expireUnclaimed(env, deviceId, t) {
  await env.DB.prepare("UPDATE ai_jobs SET status='failed',error_code='pc_offline',finished_at=? "
    + "WHERE device_id=? AND status='queued' AND "
    + "((resume_requested=0 AND created_at<?) OR (resume_requested=1 AND last_heartbeat_at<?))")
    .bind(t,deviceId,t-QUEUED_TTL_SECONDS,t-QUEUED_TTL_SECONDS).run();
}


async function readAiBody(readBody, request) {
  const max = /\/(?:recover-)?complete$/.test(new URL(request.url).pathname) ? MAX_COMPLETION_BYTES : 65536;
  if (Number(request.headers.get('content-length') || 0) > max) throw Error('too_large');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > max) throw Error('too_large');
  return JSON.parse(text);
}

function mergeJobUsage(existing,reported){
 let before=null;try{before=sanitizeUsage(JSON.parse(existing||'null'))}catch{}
 const latest=sanitizeUsage(reported);
 if(!latest)return usageJson(before);
 const merged={...(before||{})};
 for(const [field,value] of Object.entries(latest))merged[field]=Math.max(merged[field]||0,value);
 return usageJson(merged);
}
async function ownedDevice(env, userId, deviceId) {
  return env.DB.prepare(
    'SELECT id,provision_device_id,display_name FROM monitor_devices WHERE id=? AND owner_user_id=? AND disabled_at IS NULL',
  ).bind(deviceId, userId).first();
}

async function appendEvent(env, jobId, type, payload, t, sourceSeq = null, lease = null) {
  if (sourceSeq !== null) {
    const old = await env.DB.prepare('SELECT seq FROM ai_job_events WHERE job_id=? AND source_seq=?').bind(jobId, sourceSeq).first();
    if (old) return old.seq;
  }
  const updated = lease
    ? await env.DB.prepare('UPDATE ai_jobs SET event_sequence=event_sequence+1 WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? RETURNING event_sequence')
      .bind(jobId, lease.generation, lease.owner, t).first()
    : await env.DB.prepare('UPDATE ai_jobs SET event_sequence=event_sequence+1 WHERE id=? RETURNING event_sequence').bind(jobId).first();
  if (!updated) return null;
  const seq = updated.event_sequence;
  const safe = sanitizeEventPayload(payload);
  await env.DB.prepare('INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at,source_seq) VALUES(?,?,?,?,?,?)')
    .bind(jobId, seq, type, JSON.stringify(safe), t, sourceSeq).run();
  return seq;
}

export async function routeAiJobsRequest(ctx) {
  const { request, env, path, getSession, json, now } = ctx;
  const method = request.method;
  const t = now();
  const parts = path.split('/').filter(Boolean);

  if (parts[0] !== 'api' || parts[1] !== 'ai') return null;

  // Read-only reconciliation for a browser whose original POST timed out after D1 accepted it.
  // A receipt lookup never dispatches a second job or invokes Codex.
  if (path === '/api/ai/jobs/receipt' && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const key = new URL(request.url).searchParams.get('key');
    if (!UUID.test(key || '')) return json({ error: 'invalid_idempotency_key' }, 400);
    const row = await env.DB.prepare(
      'SELECT j.id,j.status,cj.conversation_id FROM ai_jobs j '
      + 'LEFT JOIN ai_conversation_jobs cj ON cj.job_id=j.id '
      + 'WHERE j.owner_user_id=? AND j.idempotency_key=? LIMIT 1'
    ).bind(user.id, key).first();
    return json(row
      ? { jobId: row.id, conversationId: row.conversation_id, status: row.status, idempotent: true }
      : { jobId: null, conversationId: null });
  }

  // POST /api/ai/jobs
  if (path === '/api/ai/jobs' && method === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    let body;
    try { body = await readAiBody(ctx.readBody, request); } catch (e) {
      if (e.message === 'too_large') return json({ error: 'too_large' }, 413);
      return json({ error: 'invalid_json' }, 400);
    }
    const deviceId = body.deviceId;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.slice(0, 128) : null;
    // One policy snapshot per job. Absent flag is always OFF, regardless of
    // previous conversation jobs or any client-side Settings preference.
    if(body.desktopBrowserEnabled!==undefined&&typeof body.desktopBrowserEnabled!=='boolean')
      return json({error:'invalid_remote_tools_policy'},400);
    const remotePolicy=body.desktopBrowserEnabled===true?'remote_enabled_v1':'remote_disabled_v1';
    const attachmentIds=body.attachmentIds===undefined?[]:body.attachmentIds;
    if(!Array.isArray(attachmentIds)||attachmentIds.length>5||new Set(attachmentIds).size!==attachmentIds.length
       ||attachmentIds.some(id=>!UUID.test(id)))return json({error:'invalid_attachments'},400);
    if(!UUID.test(deviceId)||(!prompt&&!attachmentIds.length)||prompt.length>MAX_PROMPT_LEN)
      return json({error:'invalid_job'},400);
    if(attachmentIds.length&&!env.AI_UPLOADS)return json({error:'uploads_unconfigured'},503);
    const device = await ownedDevice(env, user.id, deviceId);
    if (!device) return json({ error: 'device_not_owned' }, 403);

    if (idempotencyKey) {
      const existing = await env.DB.prepare(
        'SELECT id,status,created_at FROM ai_jobs WHERE owner_user_id=? AND idempotency_key=?',
      ).bind(user.id, idempotencyKey).first();
      if (existing) {
        const link=await env.DB.prepare('SELECT conversation_id FROM ai_conversation_jobs WHERE job_id=?').bind(existing.id).first();
        return json({ jobId:existing.id, conversationId:link?.conversation_id||null, status:existing.status, idempotent:true },200);
      }
    }

    const selectedModel=await resolveJobModel(env,user.id);
    if(selectedModel.error)return json({error:selectedModel.error},409);
    const apiSource=selectedModel.apiSource==='byok'?'byok':'app';
    let policy=null;
    if(apiSource==='app'){
      const wallet=await env.DB.prepare('SELECT balance_credits FROM ai_credit_wallets WHERE user_id=?').bind(user.id).first();
      if(!wallet||wallet.balance_credits<MIN_CREDIT_TO_SEND)
        return json({error:'insufficient_credits',balanceCredits:wallet?.balance_credits??0,minCreditsToSend:MIN_CREDIT_TO_SEND},409);
      policy=await env.DB.prepare(
        'SELECT s.rate,p.input_usd_per_million,p.output_usd_per_million,p.cache_read_usd_per_million '
        +'FROM ai_credit_settings s JOIN ai_model_prices p ON p.provider=? AND p.model=? WHERE s.singleton=1'
      ).bind(selectedModel.aiProvider,selectedModel.model).first();
      if(!policy)return json({error:'model_pricing_unavailable'},409);
    }
    let workflowSnapshot=null;
    try{workflowSnapshot=await workflowForJob(env,user.id,prompt)}
    catch(e){
      if(['workflow_not_found','workflow_disabled'].includes(e.message))return json({error:e.message},409);
      throw e;
    }

    // Production admission is based ONLY on an actual connected WS agent.
    // Explicit fixture switch preserves the legacy signed-job E2E tests.
    const fixtureMode=env.LINSUMI_TEST_LEGACY_DELIVERY==='1'&&!env.AI_CONNECTION_HUB;
    if(fixtureMode){
      const presence=await env.DB.prepare('SELECT last_seen_at FROM ai_agent_presence WHERE device_id=?').bind(device.id).first();
      if(!presence||t-presence.last_seen_at>PRESENCE_TTL_SECONDS)return json({error:'pc_offline'},409);
    }else if(!await awaitOnlineAgent(env,device.id))return json({error:'pc_offline'},409);
    await expireUnclaimed(env,device.id,t);
    const requested=body.conversationId||null;
    if(requested!==null&&!UUID.test(requested))return json({error:'invalid_conversation'},400);
    let conversation=null;
    let continuationThreadId=null;
    if(requested){
      conversation=await env.DB.prepare('SELECT id,device_id,thread_id FROM ai_conversations WHERE id=? AND owner_user_id=? AND deleted_at IS NULL')
        .bind(requested,user.id).first();
      if(!conversation||conversation.device_id!==device.id)return json({error:'conversation_not_found'},404);
      const latest=await env.DB.prepare(
        'SELECT j.id,j.status,j.error_code,j.finished_at,j.ai_provider,j.ai_model,j.ai_runtime,j.thread_id,j.api_source,j.byok_key_version FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id '
        + 'WHERE cj.conversation_id=? ORDER BY cj.created_at DESC,j.rowid DESC LIMIT 1'
      ).bind(requested).first();
      // Only the signed, source-sequenced, tool-free Pi/Gemini model failure
      // can start a fresh turn. This does NOT resume the failed SDK session.
      const safeModelFailure=latest?.status==='failed'
        &&await canContinueAfterFailedGeminiTurn(env,latest);
      if(latest?.status==='failed'&&!safeModelFailure)
        return json({error:'conversation_failed_requires_review'},409);
      // Cancel must be acknowledged by the PC; running and needs_review stay locked.
      if(latest&&!['completed','cancelled'].includes(latest.status)&&!safeModelFailure)
        return json({error:'conversation_busy_or_needs_review'},409);
      // Reuse only the session owned by the same immutable provider/model snapshot.
      // Changing selection starts a fresh SDK session; Chat history stays in D1.
      if(latest?.status==='completed'&&latest.ai_provider===selectedModel.aiProvider&&latest.ai_model===selectedModel.model
        &&(latest.api_source||'app')===apiSource
        &&(apiSource!=='byok'||latest.byok_key_version===selectedModel.byokKeyVersion)
        &&((latest.ai_runtime||({openai:'codex',anthropic:'claude'}[latest.ai_provider]))===selectedModel.aiRuntime)
        &&latest.thread_id===conversation.thread_id)continuationThreadId=conversation.thread_id||null;
    }
    const attachments=[];
    if(attachmentIds.length){
     const available=await env.DB.prepare('SELECT id,byte_size FROM ai_uploads WHERE owner_user_id=? AND job_id IS NULL AND expires_at>?')
      .bind(user.id,t).all();
     const byId=new Map((available.results||[]).map(row=>[row.id,row]));
     if(attachmentIds.some(id=>!byId.has(id)))return json({error:'attachment_unavailable'},409);
     if(attachmentIds.reduce((sum,id)=>sum+Number(byId.get(id).byte_size),0)>20*1024*1024)
      return json({error:'attachments_too_large'},413);
     attachments.push(...attachmentIds);
    }
    const jobId=crypto.randomUUID(),conversationId=conversation?.id||crypto.randomUUID();
    try{
    await env.DB.batch([
      ...(!conversation?[env.DB.prepare('INSERT INTO ai_conversations(id,owner_user_id,device_id,title,created_at,updated_at) VALUES(?,?,?,?,?,?)')
        .bind(conversationId,user.id,device.id,(prompt||'Tệp đính kèm').slice(0,72),t,t)]:[]),
      env.DB.prepare('INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,idempotency_key,created_at,tool_profile,ai_provider,ai_model,ai_runtime,workflow_snapshot,api_source,byok_key_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(jobId,user.id,device.id,device.provision_device_id,'queued',prompt||'Xác nhận các file đính kèm và hỏi người dùng cần xử lý gì.',idempotencyKey,t,remotePolicy,selectedModel.aiProvider,selectedModel.model,selectedModel.aiRuntime,workflowSnapshot,apiSource,apiSource==='byok'?selectedModel.byokKeyVersion:null),
      env.DB.prepare('INSERT INTO ai_conversation_jobs(job_id,conversation_id,continuation_thread_id,created_at) VALUES(?,?,?,?)')
        .bind(jobId,conversationId,continuationThreadId,t),
      ...(apiSource==='app'?[env.DB.prepare('INSERT INTO ai_job_credit_rates(job_id,owner_user_id,rate,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,created_at) VALUES(?,?,?,?,?,?,?)')
        .bind(jobId,user.id,policy.rate,policy.input_usd_per_million,policy.output_usd_per_million,policy.cache_read_usd_per_million,t)]:[]),
      env.DB.prepare('UPDATE ai_conversations SET updated_at=? WHERE id=? AND owner_user_id=?').bind(t,conversationId,user.id),
      ...attachments.map(id=>env.DB.prepare(
       'UPDATE ai_uploads SET job_id=?,expires_at=? WHERE id=? AND owner_user_id=? AND job_id IS NULL AND expires_at>?'
      ).bind(jobId,t+30*24*3600,id,user.id,t)),
    ]);
    }catch(error){
      if(String(error).includes('PC_UPDATE_IN_PROGRESS'))return json({error:'pc_update_in_progress'},409);
      throw error;
    }
    if(attachments.length){
      // A competing submit may have consumed one of the same upload IDs.
      // Never dispatch a job if any attachment could not be assigned atomically.
      const bound=await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_uploads WHERE job_id=?')
       .bind(jobId).first();
      if(Number(bound?.n||0)!==attachments.length){
       await env.DB.prepare("UPDATE ai_jobs SET status='failed',error_code='attachment_assignment_conflict',finished_at=? WHERE id=?")
        .bind(t,jobId).run();
       return json({error:'attachment_assignment_conflict'},409);
      }
    }
    await appendEvent(env,jobId,'job.created',{status:'queued'},t);
    if(!fixtureMode){
      let delivered=false;
      let deliveryError='pc_offline';
      let deliveryTrace=null;
      try{
        const outcome=await hubCall(env,device.id,'/dispatch',{jobId});
        delivered=outcome.ok;
        if(!delivered){
          const detail=await outcome.json().catch(()=>({}));
          if(detail.error==='pc_rejected')deliveryError='pc_agent_rejected';
          else if(detail.error==='delivery_unconfirmed')deliveryError='pc_delivery_unconfirmed';
          const d=detail.deliveryTrace;
          if(d&&typeof d==='object')deliveryTrace={
            connectionId:/^[0-9a-f-]{36}$/i.test(d.connectionId||'')?d.connectionId:null,
            socketCount:Number.isSafeInteger(d.socketCount)&&d.socketCount>=0?d.socketCount:null,
            frameReceived:d.frameReceived===true,
            frameReceivedAfterMs:Number.isSafeInteger(d.frameReceivedAfterMs)?d.frameReceivedAfterMs:null,
            elapsedMs:Number.isSafeInteger(d.elapsedMs)?d.elapsedMs:null,
            result:['nack','timeout','disconnect'].includes(d.result)?d.result:null,
          };
        }
      }catch{ /* A lost ACK is reconciled against the claimed state below. */ }
      if(!delivered){
        // Do not leave an offline queue, and never mark a job that PC already claimed as failed.
        await env.DB.prepare("UPDATE ai_jobs SET status='failed',error_code=?,finished_at=? WHERE id=? AND status='queued'")
          .bind(deliveryError,now(),jobId).run();
        const current=await env.DB.prepare('SELECT status FROM ai_jobs WHERE id=?').bind(jobId).first();
        if(current?.status==='failed'){
          // Durable diagnostics for one failed dispatch without prompt, token or tool payload.
          if(deliveryTrace)await appendEvent(env,jobId,'job.dispatch.diagnostic',deliveryTrace,now()).catch(()=>{});
          return json({error:deliveryError},409);
        }
      }
    }
    return json({jobId,conversationId,status:'queued'},201);
  }

  if (path === '/api/ai/jobs' && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const url = new URL(request.url);
    const deviceId = url.searchParams.get('deviceId');
    let rows;
    if (deviceId && UUID.test(deviceId)) {
      const device = await ownedDevice(env, user.id, deviceId);
      if (!device) return json({ error: 'device_not_owned' }, 403);
      rows = await env.DB.prepare(
        'SELECT id,device_id,status,result_preview,created_at,started_at,finished_at,last_heartbeat_at FROM ai_jobs WHERE owner_user_id=? AND device_id=? ORDER BY created_at DESC LIMIT 50',
      ).bind(user.id, deviceId).all();
    } else {
      rows = await env.DB.prepare(
        'SELECT id,device_id,status,result_preview,created_at,started_at,finished_at,last_heartbeat_at FROM ai_jobs WHERE owner_user_id=? ORDER BY created_at DESC LIMIT 50',
      ).bind(user.id).all();
    }
    return json({ jobs: rows.results || [] });
  }

  if (path === '/api/ai/logs' && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const url = new URL(request.url);
    const rawLimit = url.searchParams.get('limit');
    let limit = 20;
    if (rawLimit !== null) {
      if (!/^\d+$/.test(rawLimit)) return json({ error: 'invalid_limit' }, 400);
      limit = Number(rawLimit);
      if (limit < 1 || limit > 50) return json({ error: 'invalid_limit' }, 400);
    }
    const rawPage = url.searchParams.get('page');
    if (rawPage !== null) {
      if (!/^[1-9]\d{0,7}$/.test(rawPage)) return json({error:'invalid_page'},400);
      const page=Number(rawPage),offset=(page-1)*limit;
      const search=(url.searchParams.get('search')||'').trim();
      if(search.length>120)return json({error:'invalid_search'},400);
      const admin=user.role==='admin';
      const filter=admin
        ? "(?='' OR instr(lower(j.prompt),lower(?))>0 OR instr(lower(u.username),lower(?))>0 OR EXISTS (SELECT 1 FROM ai_chat_results r WHERE r.job_id=j.id AND instr(lower(r.result_text),lower(?))>0))"
        : "j.owner_user_id=? AND (?='' OR instr(lower(j.prompt),lower(?))>0)";
      const values=admin?[search,search,search,search]:[user.id,search,search];
      const source=' FROM ai_jobs j JOIN users u ON u.id=j.owner_user_id LEFT JOIN monitor_devices d ON d.id=j.device_id AND d.owner_user_id=j.owner_user_id LEFT JOIN ai_job_credit_charges c ON c.job_id=j.id AND c.owner_user_id=j.owner_user_id WHERE '+filter;
      const count=await env.DB.prepare('SELECT COUNT(*) AS total'+source).bind(...values).first();
      const total=Number(count?.total||0);
      const rows=await env.DB.prepare('SELECT j.id,j.status,j.created_at,j.finished_at,d.display_name AS device_name,j.usage_json,c.credits_charged,SUBSTR(j.prompt,1,160) AS prompt_preview'+(admin?',u.username AS username':'')+source+' ORDER BY j.created_at DESC,j.id DESC LIMIT ? OFFSET ?').bind(...values,limit,offset).all();
      const logs=(rows.results||[]).map(row=>{
        let usage=null;
        if(row.usage_json)try{usage=sanitizeUsage(JSON.parse(row.usage_json))}catch{}
        return {id:row.id,promptPreview:row.prompt_preview,status:row.status,createdAt:row.created_at,finishedAt:row.finished_at,deviceName:row.device_name||null,usage,creditsCharged:Number.isSafeInteger(row.credits_charged)?row.credits_charged:null,...(admin?{username:row.username}:{})};
      });
      return json({logs,page,pageSize:limit,total,totalPages:Math.max(1,Math.ceil(total/limit)),isAdmin:admin});
    }
    const rawCursor = url.searchParams.get('cursor');
    let cursorCreated = null;
    let cursorId = null;
    if (rawCursor) {
      let decoded = '';
      const padded = rawCursor.replaceAll('-', '+').replaceAll('_', '/');
      try { decoded = atob(padded + '='.repeat((4 - padded.length % 4) % 4)); } catch { return json({ error: 'invalid_cursor' }, 400); }
      const match = decoded.match(/^(\d+):([0-9a-f-]{36})$/i);
      if (!match) return json({ error: 'invalid_cursor' }, 400);
      cursorCreated = Number(match[1]);
      cursorId = match[2].toLowerCase();
      if (!Number.isSafeInteger(cursorCreated)) return json({ error: 'invalid_cursor' }, 400);
    }
    const rows = await env.DB.prepare(
      'SELECT j.id,j.prompt,j.status,j.created_at,j.finished_at,j.device_id,d.display_name AS device_name,j.usage_json,c.credits_charged '
      + 'FROM ai_jobs j LEFT JOIN monitor_devices d ON d.id=j.device_id AND d.owner_user_id=j.owner_user_id ' + 'LEFT JOIN ai_job_credit_charges c ON c.job_id=j.id AND c.owner_user_id=j.owner_user_id '
      + 'WHERE j.owner_user_id=? AND (? IS NULL OR j.created_at<? OR (j.created_at=? AND j.id<?)) '
      + 'ORDER BY j.created_at DESC, j.id DESC LIMIT ?',
    ).bind(user.id, cursorCreated, cursorCreated, cursorCreated, cursorId, limit).all();
    const logs = (rows.results || []).map((row) => {
      let usage = null;
      if (row.usage_json) {
        try { usage = sanitizeUsage(JSON.parse(row.usage_json)); } catch { usage = null; }
      }
      return {
        id: row.id,
        prompt: row.prompt,
        status: row.status,
        createdAt: row.created_at,
        finishedAt: row.finished_at,
        deviceId: row.device_id,
        deviceName: row.device_name || null,
        usage,
        creditsCharged:Number.isSafeInteger(row.credits_charged)?row.credits_charged:null,
      };
    });
    const last = logs.at(-1);
    const nextCursor = logs.length === limit && last
      ? btoa(`${last.createdAt}:${last.id}`).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
      : null;
    return json({ logs, nextCursor });
  }

  // Members see only their own prompt; admins may inspect all completed chats.
  const logDetail=path.match(/^\/api\/ai\/logs\/([0-9a-f-]{36})$/i);
  if(logDetail&&method==='GET'){
    const user=await getSession(env,request);
    if(!user)return json({error:'unauthorized'},401);
    const admin=user.role==='admin';
    const row=await env.DB.prepare('SELECT j.id,j.owner_user_id,j.prompt,j.resume_requested,j.status,j.ai_provider,j.ai_model,u.username FROM ai_jobs j JOIN users u ON u.id=j.owner_user_id WHERE j.id=?'+(admin?'':' AND j.owner_user_id=?')).bind(...(admin?[logDetail[1]]:[logDetail[1],user.id])).first();
    if(!row)return json({error:'not_found'},404);
    if(!admin)return json({jobId:row.id,prompt:row.prompt});
    const [snapshot,result,promptRows,conversation]=await Promise.all([
      env.DB.prepare("SELECT payload_json FROM ai_job_events WHERE job_id=? AND event_type='sdk.input' ORDER BY seq DESC LIMIT 1").bind(row.id).first(),
      env.DB.prepare('SELECT result_text FROM ai_chat_results WHERE job_id=?').bind(row.id).first(),
      env.DB.prepare("SELECT payload_json FROM ai_job_events WHERE job_id=? AND event_type='sdk.prompt.part' AND seq>(SELECT COALESCE(MAX(seq),0) FROM ai_job_events WHERE job_id=? AND event_type='sdk.input') ORDER BY seq ASC LIMIT 100").bind(row.id,row.id).all(),
      env.DB.prepare('SELECT conversation_id FROM ai_conversation_jobs WHERE job_id=?').bind(row.id).first()
    ]);
    let sdkInput=null;
    if(snapshot?.payload_json)try{sdkInput=JSON.parse(snapshot.payload_json)}catch{}
    const parts=(promptRows.results||[]).map(r=>{try{return JSON.parse(r.payload_json)}catch{return null}});
    const executionPrompt=parts.length&&parts.every((p,i)=>p?.index===i&&p?.total===parts.length&&typeof p.text==='string')?parts.map(p=>p.text).join(''):null;
    return json({jobId:row.id,username:row.username,prompt:row.prompt,status:row.status,
      response:result?.result_text??null,aiProvider:row.ai_provider,aiModel:row.ai_model,
      conversationId:conversation?.conversation_id||null,resumeRequested:Boolean(row.resume_requested),
      sdkInput,executionPrompt});
  }

  const jobMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})$/);
  if (jobMatch && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare(
      'SELECT j.id,j.device_id,j.status,j.prompt,j.thread_id,j.result_preview,j.error_code,j.usage_json,j.estimated_cost,j.event_sequence,j.created_at,j.started_at,j.finished_at,j.cancel_requested_at,j.resume_requested,j.last_heartbeat_at,j.lease_generation,j.lease_expires_at,cj.conversation_id FROM ai_jobs j LEFT JOIN ai_conversation_jobs cj ON cj.job_id=j.id WHERE j.id=? AND j.owner_user_id=?',
    ).bind(jobMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    // A cancellation may arrive just after local SDK completion. If the Agent
    // then disconnects or its final fail ACK is lost, a signed lease must not
    // leave the Chat spinning forever. Only settle once the lease has expired;
    // the final CAS prevents racing a valid in-flight completion.
    if(job.cancel_requested_at&&['claimed','running'].includes(job.status)
      &&Number.isFinite(job.lease_expires_at)&&job.lease_expires_at<t){
      const cancelled=await env.DB.prepare(
        "UPDATE ai_jobs SET status='cancelled',error_code='cancelled',finished_at=? WHERE id=? AND owner_user_id=? AND status IN ('claimed','running') AND cancel_requested_at IS NOT NULL AND lease_generation=? AND lease_expires_at<? RETURNING id"
      ).bind(t,job.id,user.id,job.lease_generation,t).first();
      if(cancelled){
        job.status='cancelled';job.error_code='cancelled';job.finished_at=t;
        await settleJobCredits(env,job.id);
        await appendEvent(env,job.id,'job.cancelled',{source:'expired_cancel_lease'},t);
        await hubNotify(env,job.device_id,{type:'job.cancelled',jobId:job.id}).catch(()=>{});
      }
    }
    const queuedSince=job.resume_requested ? job.last_heartbeat_at : job.created_at;
    if(job.status==='queued'&&queuedSince&&t-queuedSince>QUEUED_TTL_SECONDS){
      await expireUnclaimed(env,job.device_id,t);
      const changedJob=await env.DB.prepare('SELECT status,error_code,finished_at FROM ai_jobs WHERE id=? AND owner_user_id=?')
        .bind(job.id,user.id).first();
      if(changedJob)Object.assign(job,changedJob);
    }
    let errorStage = null;
    let errorHttpStatus = null;
    let relatedCode = null;
    if (job.status === 'failed' || job.status === 'needs_review' || job.status === 'cancelled') {
      const failedEvent = await env.DB.prepare(
        "SELECT payload_json FROM ai_job_events WHERE job_id=? AND event_type IN ('job.failed','job.cancelled') ORDER BY seq DESC LIMIT 1",
      ).bind(job.id).first();
      if (failedEvent?.payload_json) {
        try {
          const payload = JSON.parse(failedEvent.payload_json);
          if (typeof payload.stage === 'string') errorStage = payload.stage;
          if (payload.httpStatus === 401 || payload.httpStatus === 403) errorHttpStatus = payload.httpStatus;
          if (payload.relatedCode === 'MCP_SESSION_EXPIRED') relatedCode = payload.relatedCode;
        } catch { /* Admin metadata stays empty when the event payload is unreadable. */ }
      }
    }
    return json({
      job: {
        ...job,
        prompt: undefined,
        promptPreview: String(job.prompt).slice(0, 280),
        error_stage: errorStage,
        error_http_status: errorHttpStatus,
        related_code: relatedCode,
      },
    });
  }

  const eventsMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/events$/);
  if (eventsMatch && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare('SELECT id FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(eventsMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    const url = new URL(request.url);
    const after = Number(url.searchParams.get('after') || 0);
    const rows = await env.DB.prepare(
      'SELECT seq,event_type,payload_json,source_seq,created_at FROM ai_job_events WHERE job_id=? AND seq>? ORDER BY seq ASC LIMIT 200',
    ).bind(eventsMatch[1], after).all();
    return json({ events: (rows.results || []).filter(r=>r.event_type!=='sdk.prompt.part'&&r.event_type!=='sdk.input').map((r) => ({
      seq: r.seq,
      type: r.event_type,
      sourceSeq:r.source_seq||null,
      at: r.created_at,
      payload: JSON.parse(r.payload_json),
    })) });
  }

  const cancelMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare('SELECT id,status,device_id,cancel_requested_at FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(cancelMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    if (TERMINAL.has(job.status)) return json({ ok: true, status: job.status });
    let status = job.status;
    if (!job.cancel_requested_at) {
      // Fence terminal races; only a signed Agent result confirms a running job stopped.
      const updated = await env.DB.prepare(
        "UPDATE ai_jobs SET cancel_requested_at=?, status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END, "
        + "finished_at=CASE WHEN status='queued' THEN ? ELSE finished_at END "
        + "WHERE id=? AND cancel_requested_at IS NULL AND status IN ('queued','claimed','running','waiting_approval','verifying') RETURNING status"
      ).bind(t,t,job.id).first();
      if (!updated) {
        const current = await env.DB.prepare('SELECT status FROM ai_jobs WHERE id=?').bind(job.id).first();
        status = current?.status || status;
        if (TERMINAL.has(status)) return json({ ok:true,status });
      } else {
        status = updated.status;
        const type = status === 'cancelled' ? 'job.cancelled' : 'job.cancel.requested';
        await appendEvent(env,job.id,type,{source:'dashboard'},t);
        await hubNotify(env,job.device_id,{type,jobId:job.id}).catch(()=>{});
      }
    }
    // The authenticated Agent WS receives an immediate abort. Persisted cancel flag
    // remains the fallback when WS is offline or delivery is uncertain.
    if (status !== 'cancelled' && env.AI_CONNECTION_HUB)
      await hubCall(env,job.device_id,'/cancel',{jobId:job.id}).catch(()=>{});
    return json({ ok:true,status,cancelRequested:status !== 'cancelled' });
  }

  const resumeRequestMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/resume-request$/);
  if (resumeRequestMatch && method === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare('SELECT id,status,thread_id FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(resumeRequestMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    if (!['failed', 'needs_review'].includes(job.status) || !job.thread_id) return json({ error: 'resume_unavailable' }, 409);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO ai_job_approvals(id,job_id,owner_user_id,status,expires_at,created_at) VALUES(?,?,?,?,?,?)')
      .bind(id, job.id, user.id, 'pending', t + 600, t).run();
    await appendEvent(env, job.id, 'approval.requested', { approvalId: id, purpose: 'resume' }, t);
    return json({ approvalId: id, expiresAt: t + 600 }, 201);
  }

  const approvalsListMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/approvals$/);
  if (approvalsListMatch && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare('SELECT id FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(approvalsListMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    const rows = await env.DB.prepare('SELECT id,status,expires_at,created_at,decided_at,used_at FROM ai_job_approvals WHERE job_id=? AND owner_user_id=? ORDER BY created_at DESC LIMIT 20')
      .bind(job.id, user.id).all();
    return json({ approvals: rows.results || [] });
  }

  const resumeMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/resume$/);
  if (resumeMatch && method === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const job = await env.DB.prepare('SELECT id,status,thread_id,cancel_requested_at FROM ai_jobs WHERE id=? AND owner_user_id=?').bind(resumeMatch[1], user.id).first();
    if (!job) return json({ error: 'not_found' }, 404);
    if (!['failed', 'needs_review'].includes(job.status) || !job.thread_id || job.cancel_requested_at) return json({ error: 'resume_unavailable' }, 409);
    const approved = await env.DB.prepare('SELECT id FROM ai_job_approvals WHERE job_id=? AND owner_user_id=? AND status=\'approved\' AND used_at IS NULL AND expires_at>=? ORDER BY decided_at DESC LIMIT 1')
      .bind(job.id, user.id, t).first();
    if (!approved) return json({ error: 'approval_required' }, 409);
    const device=await env.DB.prepare('SELECT device_id FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id WHERE cj.job_id=?').bind(job.id).first();
    if(device){
      if(env.LINSUMI_TEST_LEGACY_DELIVERY==='1'&&!env.AI_CONNECTION_HUB){
        const presence=await env.DB.prepare('SELECT last_seen_at FROM ai_agent_presence WHERE device_id=?').bind(device.device_id).first();
        if(!presence||t-presence.last_seen_at>PRESENCE_TTL_SECONDS)return json({error:'pc_offline'},409);
      } else if(!await hubOnline(env,device.device_id))return json({error:'pc_offline'},409);
    }
    const changedJob = await env.DB.prepare('UPDATE ai_jobs SET status=\'queued\', resume_requested=1, last_heartbeat_at=?, error_code=NULL, finished_at=NULL, leased_provision_device_id=NULL, lease_expires_at=NULL WHERE id=? AND status IN (\'failed\',\'needs_review\') AND thread_id IS NOT NULL AND cancel_requested_at IS NULL')
      .bind(t,job.id).run();
    if (!changed(changedJob)) return json({ error: 'resume_unavailable' }, 409);
    await env.DB.prepare('UPDATE ai_job_approvals SET used_at=? WHERE id=? AND used_at IS NULL').bind(t, approved.id).run();
    await appendEvent(env, job.id, 'job.resume.requested', { approvalId: approved.id }, t);
    if(env.AI_CONNECTION_HUB){
      const r=await hubCall(env,device.device_id,'/dispatch',{jobId:job.id});
      if(!r.ok){
        await env.DB.prepare("UPDATE ai_jobs SET status='needs_review',error_code='delivery_unconfirmed' WHERE id=? AND status='queued'").bind(job.id).run();
        return json({error:'delivery_unconfirmed'},409);
      }
    }
    return json({ ok:true,status:'queued' });
  }

  const approvalMatch = path.match(/^\/api\/ai\/jobs\/([0-9a-f-]{36})\/approvals\/([0-9a-f-]{36})$/);
  if (approvalMatch && method === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    let body;
    try { body = await ctx.readBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
    const decision = body.decision === 'approve' ? 'approved' : body.decision === 'deny' ? 'denied' : null;
    if (!decision) return json({ error: 'invalid_decision' }, 400);
    const row = await env.DB.prepare(
      'SELECT a.id,a.job_id,a.status FROM ai_job_approvals a JOIN ai_jobs j ON j.id=a.job_id WHERE a.id=? AND a.job_id=? AND j.owner_user_id=? AND a.expires_at>=?',
    ).bind(approvalMatch[2], approvalMatch[1], user.id, t).first();
    if (!row || row.status !== 'pending') return json({ error: 'approval_unavailable' }, 409);
    await env.DB.prepare('UPDATE ai_job_approvals SET status=?, decided_at=? WHERE id=? AND status=\'pending\'').bind(decision, t, row.id).run();
    if (decision === 'approved') {
      await env.DB.prepare('UPDATE ai_jobs SET status=\'queued\' WHERE id=? AND status=\'waiting_approval\'').bind(row.job_id).run();
    } else {
      await env.DB.prepare('UPDATE ai_jobs SET status=\'failed\', error_code=\'approval_denied\', finished_at=? WHERE id=?').bind(t, row.job_id).run();
    }
    await appendEvent(env, row.job_id, 'approval.' + decision, { approvalId: row.id }, t);
    return json({ ok: true, decision });
  }

  // --- Agent routes (device signed) ---
  if (path === '/api/ai/agent/session' && method === 'POST') {
    let body;
    try { body = await readAiBody(ctx.readBody, request); } catch { return json({ error: 'invalid_json' }, 400); }
    const verified = await verifyAiAgentBody(env, body, 'session', t);
    if (!verified) return json({ error: 'device_auth_failed' }, 403);
    const token = randomHex(32);
    const tokenHash = await sha(token);
    const sessionId = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO ai_agent_sessions(id,device_id,provision_device_id,owner_user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?,?)',
    ).bind(sessionId, verified.device.id, verified.device.provision_device_id, verified.device.owner_user_id, tokenHash, t + SESSION_SECONDS, t).run();
    await touchPresence(env,verified.device.id,t);
    return json({ sessionId, sessionToken: token, expiresAt: t + SESSION_SECONDS }, 201);
  }

  if (path === '/api/ai/agent/claim' && method === 'POST') {
    let body;
    try { body = await readAiBody(ctx.readBody, request); } catch { return json({ error: 'invalid_json' }, 400); }
    const verified = await verifyAiAgentBody(env, body, 'claim', t);
    if (!verified) return json({ error: 'device_auth_failed' }, 403);
    const session = await verifySessionToken(env, body, t);
    if (!session || session.device_id !== verified.device.id) return json({ error: 'invalid_session' }, 403);
    await touchPresence(env,verified.device.id,t);
    await expireUnclaimed(env,verified.device.id,t);

    // A lost executor may have completed side effects. Never silently replay it.
    await env.DB.prepare(
      'UPDATE ai_jobs SET status=\'needs_review\', error_code=\'lease_expired_execution_unknown\', finished_at=?, lease_expires_at=NULL WHERE status IN (\'claimed\',\'running\') AND lease_expires_at IS NOT NULL AND lease_expires_at<? AND device_id=?',
    ).bind(t, t, verified.device.id).run();

    const specificJob=UUID.test(body.jobId||'')?body.jobId:null;
    const job = await env.DB.prepare(
      'SELECT id,prompt,status,cancel_requested_at,lease_generation,resume_requested,tool_profile,ai_provider,ai_model,ai_runtime,workflow_snapshot,api_source,byok_key_version FROM ai_jobs WHERE device_id=? AND provision_device_id=? AND status=\'queued\' AND cancel_requested_at IS NULL '
      + (specificJob?'AND id=? ':'')
      + 'ORDER BY created_at ASC LIMIT 1',
    ).bind(...(specificJob?[verified.device.id,verified.device.provision_device_id,specificJob]:[verified.device.id,verified.device.provision_device_id])).first();
    if (!job) return json({ job: null });
    if(body.modelPolicyV1!==true)return json({error:'agent_upgrade_required'},409);
    if(job.api_source==='byok'&&body.byokCredentialV1!==true){
      const rejected=await env.DB.prepare(
        "UPDATE ai_jobs SET status='failed',error_code='byok_agent_upgrade_required',finished_at=? WHERE id=? AND status='queued'")
        .bind(t,job.id).run();
      if(changed(rejected)){
        await appendEvent(env,job.id,'job.failed',{code:'byok_agent_upgrade_required',stage:'runtime_preflight'},t);
        await hubNotify(env,job.device_id,{type:'job.failed',jobId:job.id}).catch(()=>{});
      }
      return json({error:'byok_agent_upgrade_required'},409);
    }
    // Legacy PC agents must not silently run a Pi job through Codex.
    if(job.ai_runtime==='pi'&&body.piRuntimeV1!==true){
      // Fail the job visibly; otherwise an old PC silently keeps the UI queued.
      const updated=await env.DB.prepare(
        "UPDATE ai_jobs SET status='failed',error_code='pi_agent_upgrade_required',finished_at=? WHERE id=? AND status='queued'"
      ).bind(t,job.id).run();
      if(changed(updated)){
        await appendEvent(env,job.id,'job.failed',{code:'pi_agent_upgrade_required',stage:'runtime_preflight'},t);
        await hubNotify(env,job.device_id,{type:'job.failed',jobId:job.id}).catch(()=>{});
      }
      return json({error:'pi_agent_upgrade_required'},409);
    }
    // Legacy agents do not understand per-job MCP restrictions. Fail closed:
    // without this protocol acknowledgement neither OFF nor ON can dispatch.
    if(['remote_disabled_v1','remote_enabled_v1'].includes(job.tool_profile)
       &&body.remoteToolsPolicyV1!==true)return json({error:'agent_upgrade_required'},409);
    // Old PC Agents cannot stage attachments. Reject the claim rather than
    // executing Codex with a silently missing file.
    if(env.AI_UPLOADS){
     const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_uploads WHERE job_id=?')
      .bind(job.id).first();
     if(Number(count?.n||0)>0&&body.attachmentsV1!==true)
      return json({error:'agent_upgrade_required'},409);
    }
    const link=await env.DB.prepare('SELECT conversation_id,continuation_thread_id FROM ai_conversation_jobs WHERE job_id=?').bind(job.id).first();
    const gen = (job.lease_generation || 0) + 1;
    const claimed = await env.DB.prepare(
      'UPDATE ai_jobs SET status=\'claimed\', lease_generation=?, leased_provision_device_id=?, lease_expires_at=?, last_heartbeat_at=?, started_at=COALESCE(started_at,?) WHERE id=? AND status=\'queued\' AND device_id=? AND provision_device_id=?',
    ).bind(gen, verified.device.provision_device_id, t + LEASE_SECONDS, t, t, job.id, verified.device.id, verified.device.provision_device_id).run();
    if (!changed(claimed)) return json({ job: null });
    await appendEvent(env, job.id, 'job.claimed', { leaseGeneration: gen }, t);
    const attachments=env.AI_UPLOADS?(await env.DB.prepare(
     'SELECT id,file_name AS name,mime,byte_size AS size,sha256 FROM ai_uploads WHERE job_id=? ORDER BY created_at ASC'
    ).bind(job.id).all()).results||[]:[];
    return json({
      job: {
        jobId: job.id,
        prompt: composeWorkflowJobPrompt(job.prompt,job.workflow_snapshot),
        aiProvider:job.ai_provider,
        model:job.ai_model,
        aiRuntime:job.ai_runtime||({openai:'codex',anthropic:'claude'}[job.ai_provider]),
        apiSource:job.api_source||'app',
        byokKeyVersion:job.api_source==='byok'?job.byok_key_version:null,
        remoteToolsEnabled:job.tool_profile==='remote_enabled_v1',
        attachments,
        leaseGeneration: gen,
        cancelRequested: Boolean(job.cancel_requested_at),
        resumeRequested: Boolean(job.resume_requested),
        conversationId:link?.conversation_id||null,
        continuationThreadId:link?.continuation_thread_id||null,
      },
    });
  }

  // Short-lived credential response: signed Agent, authenticated session and
  // active immutable job lease. Never include this in claim/WS/log responses.
  const byokKeyMatch=path.match(/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/byok-key$/);
  if(byokKeyMatch&&method==='POST'){
    let body;try{body=await readAiBody(ctx.readBody,request);}catch{return json({error:'invalid_json'},400);}
    body.jobId=byokKeyMatch[1];
    const verified=await verifyAiAgentBody(env,body,'byok-key',t,{requireJobId:true});
    if(!verified)return json({error:'device_auth_failed'},403);
    const session=await verifySessionToken(env,body,t);
    if(!session||session.device_id!==verified.device.id||session.owner_user_id!==verified.device.owner_user_id)
      return json({error:'invalid_session'},403);
    const job=await env.DB.prepare('SELECT id,owner_user_id,ai_provider,api_source,byok_key_version,status,lease_generation,lease_expires_at,leased_provision_device_id,cancel_requested_at FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=? AND owner_user_id=?')
      .bind(body.jobId,verified.device.id,verified.device.provision_device_id,verified.device.owner_user_id).first();
    if(!job||job.api_source!=='byok'||!['claimed','running'].includes(job.status)
       ||job.cancel_requested_at||job.lease_expires_at<t||job.lease_generation!==body.leaseGeneration
       ||job.leased_provision_device_id!==verified.device.provision_device_id)
      return json({error:'byok_credential_unavailable'},409);
    try{
      const apiKey=await byokCredentialForJob(env,job);
      return json({apiKey,provider:job.ai_provider,keyVersion:job.byok_key_version});
    }catch{return json({error:'byok_credential_unavailable'},409);}
  }

  // A terminal job can receive a fresh delivery-only lease after an outage.
  // This grant never makes the job executable or changes its result.
  const deliveryLeaseMatch = path.match(/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/delivery-lease$/);
  if (deliveryLeaseMatch && method === 'POST') {
    let body;
    try { body = await readAiBody(ctx.readBody, request); } catch { return json({ error: 'invalid_json' }, 400); }
    body.jobId = deliveryLeaseMatch[1];
    const verified = await verifyAiAgentBody(env, body, 'delivery-lease', t, { requireJobId: true });
    if (!verified) return json({ error: 'device_auth_failed' }, 403);
    const session = await verifySessionToken(env, body, t);
    if (!session || session.device_id !== verified.device.id) return json({ error: 'invalid_session' }, 403);
    const job = await env.DB.prepare('SELECT id,status,lease_generation,leased_provision_device_id,lease_expires_at FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=?')
      .bind(body.jobId, verified.device.id, verified.device.provision_device_id).first();
    if (!job || !TERMINAL.has(job.status) || job.leased_provision_device_id !== verified.device.provision_device_id) return json({ error: 'delivery_unavailable' }, 409);
    if (job.lease_expires_at >= t && [job.lease_generation, job.lease_generation - 1].includes(Number(body.priorLeaseGeneration))) {
      return json({ ok: true, leaseGeneration: job.lease_generation, status: job.status });
    }
    if (Number(body.priorLeaseGeneration) !== job.lease_generation) return json({ error: 'lease_mismatch' }, 409);
    const generation = job.lease_generation + 1;
    const renewed = await env.DB.prepare('UPDATE ai_jobs SET lease_generation=?, lease_expires_at=? WHERE id=? AND status IN (\'completed\',\'failed\',\'cancelled\',\'needs_review\') AND lease_generation=? AND leased_provision_device_id=?')
      .bind(generation, t + LEASE_SECONDS, job.id, job.lease_generation, verified.device.provision_device_id).run();
    if (!changed(renewed)) return json({ error: 'lease_mismatch' }, 409);
    return json({ ok: true, leaseGeneration: generation, status: job.status });
  }

  // Reconcile a final response already persisted on the original PC.
  // This is NEVER an instruction to restart execution; only the signed device
  // holding the same lease generation can commit after an offline interval.
  const reconcileMatch=path.match(/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/recover-complete$/);
  if(reconcileMatch&&method==='POST'){
    let body;try{body=await readAiBody(ctx.readBody,request);}catch{return json({error:'invalid_json'},400);}
    body.jobId=reconcileMatch[1];
    const verified=await verifyAiAgentBody(env,body,'recover-complete',t,{requireJobId:true});
    if(!verified)return json({error:'device_auth_failed'},403);
    const sess=await verifySessionToken(env,body,t);
    if(!sess||sess.device_id!==verified.device.id)return json({error:'invalid_session'},403);
    const job=await env.DB.prepare('SELECT * FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=?')
      .bind(body.jobId,verified.device.id,verified.device.provision_device_id).first();
    if(!job)return json({error:'job_not_found'},404);
    if(job.status==='completed'){
      await settleJobCredits(env,job.id);
      return json({ok:true,status:'completed',idempotent:true});
    }
    if(Number(body.leaseGeneration)!==job.lease_generation
      ||job.leased_provision_device_id!==verified.device.provision_device_id
      ||job.cancel_requested_at
      ||!(['claimed','running'].includes(job.status)&&job.lease_expires_at<t
          ||job.status==='needs_review'&&job.error_code==='lease_expired_execution_unknown'))
      return json({error:'recovery_denied'},409);
    if(typeof body.resultText!=='string'||body.resultText.length>900000)return json({error:'invalid_result'},413);
    const preview=body.resultText.slice(0,2000);
    const link=await env.DB.prepare('SELECT conversation_id FROM ai_conversation_jobs WHERE job_id=?').bind(job.id).first();
    const statements=[
      env.DB.prepare("UPDATE ai_jobs SET status='completed',error_code=NULL,result_preview=?,thread_id=COALESCE(?,thread_id),usage_json=COALESCE(?,usage_json),estimated_cost=?,finished_at=?,lease_expires_at=? WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND cancel_requested_at IS NULL AND ((status IN ('claimed','running') AND lease_expires_at<?) OR (status='needs_review' AND error_code='lease_expired_execution_unknown'))")
        .bind(preview,body.threadId||null,mergeJobUsage(job.usage_json,body.usage),body.estimatedCost??null,t,t+600,job.id,body.leaseGeneration,verified.device.provision_device_id,t),
      ...(link?[
        env.DB.prepare("INSERT INTO ai_chat_results(job_id,result_text) SELECT ?,? WHERE EXISTS (SELECT 1 FROM ai_jobs WHERE id=? AND status='completed') ON CONFLICT(job_id) DO UPDATE SET result_text=excluded.result_text").bind(job.id,body.resultText,job.id),
        env.DB.prepare("UPDATE ai_conversations SET thread_id=COALESCE(?,thread_id),updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM ai_jobs WHERE id=? AND status='completed')").bind(body.threadId||null,t,link.conversation_id,job.id),
      ]:[]),
    ];
    const results=await env.DB.batch(statements);
    if(!changed(results[0]))return json({error:'recovery_denied'},409);
    await settleJobCredits(env,job.id);
    await appendEvent(env,job.id,'job.completed.recovered',{preview:preview.slice(0,500),
      artifactsExpected:Number.isSafeInteger(body.artifactsExpected)&&body.artifactsExpected>=0&&body.artifactsExpected<=5
        ?body.artifactsExpected:0},t);
    await hubNotify(env,job.device_id,{type:'job.completed',jobId:job.id,recovered:true}).catch(()=>{});
    return json({ok:true,status:'completed',recovered:true});
  }

  // A signed PC may reconcile real token usage for its own terminal job even
  // if the completion ACK was lost or user cancelled before a turn.completed.
  // This NEVER changes job status, cancellation flags or conversation results.
  const reconcileUsageMatch=path.match(/^\/api\/ai\/agent\/jobs\/([0-9a-f-]{36})\/reconcile-usage$/);
  if(reconcileUsageMatch&&method==='POST'){
    let body;try{body=await readAiBody(ctx.readBody,request);}catch{return json({error:'invalid_json'},400);}
    body.jobId=reconcileUsageMatch[1];
    const verified=await verifyAiAgentBody(env,body,'reconcile-usage',t,{requireJobId:true});
    if(!verified)return json({error:'device_auth_failed'},403);
    const sess=await verifySessionToken(env,body,t);
    if(!sess||sess.device_id!==verified.device.id)return json({error:'invalid_session'},403);
    const job=await env.DB.prepare('SELECT id,status,usage_json,thread_id,leased_provision_device_id FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=?')
      .bind(body.jobId,verified.device.id,verified.device.provision_device_id).first();
    if(!job||!TERMINAL.has(job.status)||job.leased_provision_device_id!==verified.device.provision_device_id)
      return json({error:'reconciliation_unavailable'},409);
    if(job.thread_id&&body.threadId&&job.thread_id!==body.threadId)
      return json({error:'thread_mismatch'},409);
    const reported=sanitizeUsage(body.usage);
    if(!reported)return json({error:'usage_not_available'},409);
    let prior=null;try{prior=sanitizeUsage(JSON.parse(job.usage_json||'null'));}catch{}
    const merged={...(prior||{})};
    for(const [field,value] of Object.entries(reported))
      merged[field]=Math.max(merged[field]||0,value);
    await env.DB.prepare("UPDATE ai_jobs SET usage_json=? WHERE id=? AND leased_provision_device_id=? AND status IN ('completed','cancelled','failed','needs_review')")
      .bind(usageJson(merged),job.id,verified.device.provision_device_id).run();
    await settleJobCredits(env,job.id);
    return json({ok:true,status:job.status,usageUpdated:true});
  }

  async function agentJobRoute(operation, handler) {
    const m = path.match(new RegExp(`^/api/ai/agent/jobs/([0-9a-f-]{36})/${operation}$`));
    if (!m || method !== 'POST') return null;
    let body;
    try { body = await readAiBody(ctx.readBody, request); } catch { return json({ error: 'invalid_json' }, 400); }
    body.jobId = m[1];
    const verified = await verifyAiAgentBody(env, body, operation, t, { requireJobId: true });
    if (!verified) return json({ error: 'device_auth_failed' }, 403);
    const session = await verifySessionToken(env, body, t);
    if (!session || session.device_id !== verified.device.id) return json({ error: 'invalid_session' }, 403);
    const job = await env.DB.prepare('SELECT * FROM ai_jobs WHERE id=? AND device_id=? AND provision_device_id=?').bind(m[1], verified.device.id, verified.device.provision_device_id).first();
    if (!job) return json({ error: 'job_not_found' }, 404);
    if (Number(body.leaseGeneration) !== job.lease_generation || job.leased_provision_device_id !== verified.device.provision_device_id) return json({ error: 'lease_mismatch' }, 409);
    if (TERMINAL.has(job.status) && operation === 'heartbeat') return json({ ok: true, status: job.status });
    if (TERMINAL.has(job.status) && operation === 'complete' && job.status === 'completed') {
      await settleJobCredits(env,job.id);
      return json({ ok: true, status: job.status, idempotent: true });
    }
    if (TERMINAL.has(job.status) && operation === 'fail' && ['failed', 'cancelled', 'needs_review'].includes(job.status)) {
      await settleJobCredits(env,job.id);
      return json({ ok: true, status: job.status, idempotent: true });
    }
    if (TERMINAL.has(job.status) && operation === 'events' && job.lease_expires_at >= t) return handler(job, body, verified);
    if (!job.lease_expires_at || job.lease_expires_at < t) return json({ error: 'lease_mismatch' }, 409);
    return handler(job, body, verified);
  }

  const heartbeat = await agentJobRoute('heartbeat', async (job, body, verified) => {
    if (TERMINAL.has(job.status)) return json({ ok: true, status: job.status });
    if (job.cancel_requested_at) return json({ ok: true, cancelRequested: true });
    const renewed = await env.DB.prepare('UPDATE ai_jobs SET last_heartbeat_at=?, lease_expires_at=? WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? AND status IN (\'claimed\',\'running\')')
      .bind(t, t + LEASE_SECONDS, job.id, body.leaseGeneration, verified.device.provision_device_id, t).run();
    if (!changed(renewed)) return json({ error: 'lease_mismatch' }, 409);
    return json({ ok: true, status: job.status });
  });
  if (heartbeat) return heartbeat;

  const eventsPost = await agentJobRoute('events', async (job, body, verified) => {
    if (!['claimed', 'running', 'completed', 'failed', 'cancelled', 'needs_review'].includes(job.status)) return json({ error: 'job_not_active' }, 409);
    const events = Array.isArray(body.events) ? body.events : [];
    if (events.length > 50) return json({ error: 'too_many_events' }, 413);
    if (events.some(ev => !Number.isSafeInteger(ev.seq) || ev.seq < 1)) return json({ error: 'invalid_event_sequence' }, 400);
    let sourceSeq = (await env.DB.prepare('SELECT MAX(source_seq) AS seq FROM ai_job_events WHERE job_id=?').bind(job.id).first())?.seq || 0;
    let lastSeq = job.event_sequence;
    let knownUsage=null;
    try{knownUsage=sanitizeUsage(JSON.parse(job.usage_json||'null'));}catch{knownUsage=null;}
    const pendingInserts = [];
    let latestUsageToPersist = null;
    for (const ev of events) {
      if (!ev?.type || typeof ev.type !== 'string') continue;
      if (ev.seq <= sourceSeq) {
        const existing = await env.DB.prepare('SELECT seq FROM ai_job_events WHERE job_id=? AND source_seq=?').bind(job.id, ev.seq).first();
        if (!existing) return json({ error: 'event_sequence_gap' }, 409);
        lastSeq = existing.seq;
        continue;
      }
      if (ev.seq !== sourceSeq + 1) return json({ error: 'event_sequence_gap' }, 409);
      pendingInserts.push(ev);
      // Persist cumulative token counters from the PC before a job ends.
      // This also works for a later cancellation or needs_review status.
      if(ev.type==='usage.updated'){
        const reported=sanitizeUsage(ev.payload?.usage);
        if(reported){
          const merged={...(knownUsage||{})};
          for(const [field,value] of Object.entries(reported))
            merged[field]=Math.max(merged[field]||0,value);
          knownUsage=merged;
          latestUsageToPersist=merged;
        }
      }
      sourceSeq = ev.seq;
    }
    if (pendingInserts.length > 0) {
      const updated = await env.DB.prepare(
        'UPDATE ai_jobs SET event_sequence=event_sequence+? WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? RETURNING event_sequence'
      ).bind(pendingInserts.length, job.id, body.leaseGeneration, job.leased_provision_device_id, t).first();
      if (!updated) return json({ error: 'lease_mismatch' }, 409);
      const baseSeq = updated.event_sequence - pendingInserts.length;
      const batchStatements = pendingInserts.map((ev, idx) => {
        const seq = baseSeq + idx + 1;
        const safe = sanitizeEventPayload(ev.payload || {});
        return env.DB.prepare(
          'INSERT INTO ai_job_events(job_id,seq,event_type,payload_json,created_at,source_seq) VALUES(?,?,?,?,?,?)'
        ).bind(job.id, seq, ev.type, JSON.stringify(safe), t, ev.seq);
      });
      if (latestUsageToPersist) {
        batchStatements.push(
          env.DB.prepare('UPDATE ai_jobs SET usage_json=? WHERE id=? AND lease_generation=? AND leased_provision_device_id=?')
            .bind(usageJson(latestUsageToPersist), job.id, body.leaseGeneration, verified.device.provision_device_id)
        );
      }
      await env.DB.batch(batchStatements);
      lastSeq = updated.event_sequence;
    }
    const status = typeof body.status === 'string' ? body.status : null;
    if (status === 'running' && ['claimed', 'running'].includes(job.status) && !job.cancel_requested_at) {
      await env.DB.prepare('UPDATE ai_jobs SET status=\'running\' WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? AND status IN (\'claimed\',\'running\')').bind(job.id, body.leaseGeneration, job.leased_provision_device_id, t).run();
    }
    if(TERMINAL.has(job.status)&&knownUsage)await settleJobCredits(env,job.id);
    await hubNotify(env,job.device_id,{type:'job.events',jobId:job.id,sequence:lastSeq}).catch(()=>{});
    return json({ ok:true,eventSequence:lastSeq,acknowledgedSourceSeq:Math.max(...events.map(e=>e.seq),0) });
  });
  if (eventsPost) return eventsPost;

  const complete = await agentJobRoute('complete', async (job, body) => {
    if (job.cancel_requested_at || !['claimed', 'running'].includes(job.status)) return json({ error: 'job_not_active' }, 409);
    const preview = typeof body.resultPreview === 'string' ? body.resultPreview.slice(0, 2000) : '';
    const fullText=typeof body.resultText==='string'?body.resultText:preview;
    const link=await env.DB.prepare('SELECT conversation_id FROM ai_conversation_jobs WHERE job_id=?').bind(job.id).first();
    // Result and terminal status must commit atomically. Otherwise a network
    // failure between writes could permanently lose full chat history.
    const statements=[
      env.DB.prepare(
        'UPDATE ai_jobs SET status=\'completed\', result_preview=?, thread_id=COALESCE(?,thread_id), usage_json=COALESCE(?,usage_json), estimated_cost=?, finished_at=?, lease_expires_at=? WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? AND cancel_requested_at IS NULL AND status IN (\'claimed\',\'running\')',
      ).bind(preview,body.threadId||null,mergeJobUsage(job.usage_json,body.usage),body.estimatedCost??null,t,t+600,job.id,body.leaseGeneration,job.leased_provision_device_id,t),
      ...(link?[
        env.DB.prepare('INSERT INTO ai_chat_results(job_id,result_text) SELECT ?,? WHERE EXISTS (SELECT 1 FROM ai_jobs WHERE id=? AND status=\'completed\') ON CONFLICT(job_id) DO UPDATE SET result_text=excluded.result_text')
          .bind(job.id,fullText,job.id),
        env.DB.prepare('UPDATE ai_conversations SET thread_id=COALESCE(?,thread_id),updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM ai_jobs WHERE id=? AND status=\'completed\')')
          .bind(body.threadId||null,t,link.conversation_id,job.id),
      ]:[]),
    ];
    const results=await env.DB.batch(statements);
    if(!changed(results[0]))return json({error:'lease_mismatch'},409);
    await settleJobCredits(env,job.id);
    await appendEvent(env,job.id,'job.completed',{preview:preview.slice(0,500),
      artifactsExpected:Number.isSafeInteger(body.artifactsExpected)&&body.artifactsExpected>=0&&body.artifactsExpected<=5
        ?body.artifactsExpected:0},t);
    await hubNotify(env,job.device_id,{type:'job.completed',jobId:job.id}).catch(()=>{});
    return json({ok:true});
  });
  if (complete) return complete;

  const fail = await agentJobRoute('fail', async (job, body) => {
    const code = typeof body.errorCode === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(body.errorCode) ? body.errorCode : 'agent_failed';
    const stage = typeof body.errorStage === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(body.errorStage) ? body.errorStage : null;
    const httpStatus = body.httpStatus === 401 || body.httpStatus === 403 ? body.httpStatus : null;
    const relatedCode = body.relatedCode === 'MCP_SESSION_EXPIRED' ? body.relatedCode : null;
    const status = job.cancel_requested_at || code === 'cancelled' ? 'cancelled' : body.needsReview ? 'needs_review' : 'failed';
    const result = await env.DB.prepare(
      'UPDATE ai_jobs SET status=?, error_code=?, thread_id=COALESCE(?,thread_id), usage_json=COALESCE(?,usage_json), finished_at=?, lease_expires_at=? WHERE id=? AND lease_generation=? AND leased_provision_device_id=? AND lease_expires_at>=? AND status IN (\'claimed\',\'running\')',
    ).bind(status, code, body.threadId || null, mergeJobUsage(job.usage_json,body.usage), t, t + 600, job.id, body.leaseGeneration, job.leased_provision_device_id, t).run();
    if (!changed(result)) return json({ error: 'lease_mismatch' }, 409);
    await settleJobCredits(env,job.id);
    await appendEvent(env,job.id,status==='cancelled'?'job.cancelled':'job.failed',{errorCode:code,stage,httpStatus,relatedCode,at:t},t);
    await hubNotify(env,job.device_id,{type:'job.'+status,jobId:job.id}).catch(()=>{});
    return json({ok:true,status});
  });
  if (fail) return fail;

  return null;
}


