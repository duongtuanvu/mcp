// Authenticated Chat History is available even if the user's PC is off.
import { UUID } from './monitor-security.mjs';

export async function routeChatHistoryRequest({request,env,path,getSession,readBody,json,now}) {
  if (!path.startsWith('/api/ai/conversations')) return null;
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  const t=now();
  if(path==='/api/ai/conversations'&&request.method==='GET'){
    const deviceId=new URL(request.url).searchParams.get('deviceId');
    if(deviceId&&!UUID.test(deviceId))return json({error:'invalid_device'},400);
    const rows=await env.DB.prepare(
      'SELECT c.id,c.device_id,c.title,c.thread_id,c.created_at,c.updated_at,'
      + '(SELECT COUNT(*) FROM ai_conversation_jobs WHERE conversation_id=c.id) AS turn_count '
      + 'FROM ai_conversations c WHERE c.owner_user_id=? AND c.deleted_at IS NULL '
      + (deviceId?'AND c.device_id=? ':'')
      + 'ORDER BY c.updated_at DESC LIMIT 100'
    ).bind(...(deviceId?[user.id,deviceId]:[user.id])).all();
    return json({conversations:rows.results||[]});
  }
  const match=path.match(/^\/api\/ai\/conversations\/([0-9a-f-]{36})(?:\/(rename|delete))?$/i);
  if(!match)return null;
  const [_,id,action]=match;
  const conversation=await env.DB.prepare(
    'SELECT id,device_id,title,thread_id,created_at,updated_at FROM ai_conversations '
    + 'WHERE id=? AND owner_user_id=? AND deleted_at IS NULL'
  ).bind(id,user.id).first();
  if(!conversation)return json({error:'not_found'},404);
  if(!action&&request.method==='GET'){
    const rows=await env.DB.prepare(
      'SELECT j.id AS job_id,j.prompt,j.status,j.created_at,j.finished_at,j.error_code,'
      + "CASE WHEN j.status='completed' THEN (SELECT json_extract(e.payload_json,'$.artifactsExpected') "
      + "FROM ai_job_events e WHERE e.job_id=j.id AND e.event_type IN ('job.completed','job.completed.recovered') "
      + "ORDER BY e.seq DESC LIMIT 1) ELSE NULL END AS artifact_expected,"
      + 'COALESCE(r.result_text,j.result_preview) AS response '
      + 'FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id '
      + 'LEFT JOIN ai_chat_results r ON r.job_id=j.id '
      + 'WHERE cj.conversation_id=? AND j.owner_user_id=? '
      + 'ORDER BY cj.created_at ASC,j.rowid ASC LIMIT 200'
    ).bind(id,user.id).all();
    const turns=rows.results||[];
    // One bounded query for all outputs and user attachments in this conversation.
    // Query D1 metadata regardless of R2 binding so attachment chips always render.
    if(turns.length){
      const [found,uploaded]=await Promise.all([
        env.DB.prepare(
          'SELECT a.id,a.job_id,a.file_name,a.mime,a.byte_size,a.created_at,a.expires_at '
          +'FROM ai_job_artifacts a JOIN ai_conversation_jobs cj ON cj.job_id=a.job_id '
          +'JOIN ai_jobs j ON j.id=a.job_id AND j.owner_user_id=a.owner_user_id '
          +'WHERE cj.conversation_id=? AND a.owner_user_id=? AND a.expires_at>? '
          +'ORDER BY a.created_at ASC,a.id ASC LIMIT 1000'
        ).bind(id,user.id,t).all().catch(()=>({results:[]})),
        env.DB.prepare(
          'SELECT u.id,u.job_id,u.file_name,u.mime,u.byte_size,u.created_at,u.expires_at '
          +'FROM ai_uploads u JOIN ai_conversation_jobs cj ON cj.job_id=u.job_id '
          +'JOIN ai_jobs j ON j.id=u.job_id AND j.owner_user_id=u.owner_user_id '
          +'WHERE cj.conversation_id=? AND u.owner_user_id=? '
          +'ORDER BY u.created_at ASC,u.id ASC LIMIT 1000'
        ).bind(id,user.id).all().catch(()=>({results:[]})),
      ]);
      const byJob=new Map();
      for(const file of found.results||[]){
        if(!byJob.has(file.job_id))byJob.set(file.job_id,[]);
        byJob.get(file.job_id).push({id:file.id,name:file.file_name,mime:file.mime,size:file.byte_size,expiresAt:file.expires_at});
      }
      const uploadsByJob=new Map();
      for(const file of uploaded.results||[]){
        if(!uploadsByJob.has(file.job_id))uploadsByJob.set(file.job_id,[]);
        uploadsByJob.get(file.job_id).push({id:file.id,name:file.file_name,mime:file.mime,size:file.byte_size,expiresAt:file.expires_at});
      }
      for(const turn of turns){
        turn.artifacts=byJob.get(turn.job_id)||[];
        turn.attachments=uploadsByJob.get(turn.job_id)||[];
      }
    }
    for(const turn of turns){
      const expected=Number(turn.artifact_expected);
      delete turn.artifact_expected;
      if(turn.status!=='completed'||!Number.isInteger(expected)||expected<1||expected>5)continue;
      const received=turn.artifacts?.length||0;
      turn.delivery={expected,received,status:received>=expected?'delivered':
        Number(turn.finished_at||0)+3*24*60*60<=t?'expired':'pending'};
    }
    return json({conversation,turns});
  }
  if(action==='rename'&&request.method==='POST'){
    let body;try{body=await readBody(request);}catch{return json({error:'invalid_json'},400);}
    const title=typeof body.title==='string'?body.title.trim().slice(0,100):'';
    if(!title)return json({error:'invalid_title'},400);
    await env.DB.prepare('UPDATE ai_conversations SET title=?,updated_at=? WHERE id=? AND owner_user_id=? AND deleted_at IS NULL')
      .bind(title,t,id,user.id).run();
    return json({ok:true,title});
  }
  if(action==='delete'&&request.method==='POST'){
    await env.DB.prepare('UPDATE ai_conversations SET deleted_at=? WHERE id=? AND owner_user_id=? AND deleted_at IS NULL')
      .bind(t,id,user.id).run();
    return json({ok:true});
  }
  return json({error:'method_not_allowed'},405);
}
