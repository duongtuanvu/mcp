// Time-bound retention for AI job payloads in D1.
// Keep billing, usage, ownership and job identity intact for reconciliation.
export const JOB_CONTENT_TTL_SECONDS = 30 * 24 * 60 * 60;
export const EXPIRED_JOB_CONTENT = '[Nội dung đã hết hạn lưu trữ]';
export const EXPIRED_CONVERSATION_TITLE = 'Cuộc hội thoại đã hết hạn nội dung';
const MAX_BATCH = 100;
const TERMINAL_STATES = "('completed','failed','cancelled','needs_review')";

export async function pruneExpiredAiJobContent(env, timestamp, batchSize = MAX_BATCH) {
  if (!env.DB) return 0;
  const cutoff = timestamp - JOB_CONTENT_TTL_SECONDS;
  const limit = Math.max(1, Math.min(MAX_BATCH, Math.floor(Number(batchSize) || MAX_BATCH)));
  const old = await env.DB.prepare(
    `SELECT id FROM ai_jobs WHERE status IN ${TERMINAL_STATES}
     AND finished_at IS NOT NULL AND finished_at < ? AND prompt <> ?
     ORDER BY finished_at ASC LIMIT ?`
  ).bind(cutoff, EXPIRED_JOB_CONTENT, limit).all();
  const ids = (old.results || []).map(row => row.id);
  if (!ids.length) return 0;
  const placeholders = ids.map(() => '?').join(',');

  // D1 batch is transactional. Scrub duplicated generated titles before prompts.
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE ai_conversations SET title=? WHERE EXISTS (
       SELECT 1 FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id
       WHERE cj.conversation_id=ai_conversations.id AND j.id IN (${placeholders})
       AND ai_conversations.title=substr(j.prompt,1,72))`
    ).bind(EXPIRED_CONVERSATION_TITLE, ...ids),
    env.DB.prepare(
      `UPDATE ai_conversations SET thread_id=NULL
       WHERE id IN (SELECT conversation_id FROM ai_conversation_jobs WHERE job_id IN (${placeholders}))
       AND NOT EXISTS (
         SELECT 1 FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id
         WHERE cj.conversation_id=ai_conversations.id
         AND (j.finished_at IS NULL OR j.finished_at>=?))`
    ).bind(...ids,cutoff),
    env.DB.prepare(`DELETE FROM ai_job_events WHERE job_id IN (${placeholders})`).bind(...ids),
    env.DB.prepare(`DELETE FROM ai_chat_results WHERE job_id IN (${placeholders})`).bind(...ids),
    env.DB.prepare(`UPDATE ai_conversation_jobs SET continuation_thread_id=NULL WHERE job_id IN (${placeholders})`).bind(...ids),
    env.DB.prepare(
      `UPDATE ai_jobs SET prompt=?,result_preview=NULL,workflow_snapshot=NULL,thread_id=NULL
       WHERE id IN (${placeholders}) AND status IN ${TERMINAL_STATES} AND finished_at<?`
    ).bind(EXPIRED_JOB_CONTENT, ...ids, cutoff)
  ]);
  return ids.length;
}

/**
 * One Cron tick handles a bounded backlog rather than just 100 jobs.
 * Keep the upper bound to avoid long-running Workers and D1 write spikes.
 */
export async function pruneExpiredAiJobBacklog(env, timestamp, {batchSize=MAX_BATCH,maxBatches=5} = {}) {
  const size=Math.max(1,Math.min(MAX_BATCH,Math.floor(Number(batchSize)||MAX_BATCH)));
  const sweeps=Math.max(1,Math.min(5,Math.floor(Number(maxBatches)||5)));
  let total=0;
  for(let i=0;i<sweeps;i++){
    const pruned=await pruneExpiredAiJobContent(env,timestamp,size);
    total+=pruned;
    if(pruned<size)break;
  }
  return total;
}
