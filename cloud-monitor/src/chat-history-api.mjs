// Authenticated Chat History is available even if the user's PC is off.
import { UUID } from './monitor-security.mjs';

export async function routeChatHistoryRequest({request,env,path,getSession,readBody,json,now}) {
  if (!path.startsWith('/api/ai/conversations') && path !== '/api/ai/provider-settings') return null;
  const user=await getSession(env,request);
  if(!user)return json({error:'unauthorized'},401);
  const t=now();
  // Account preference is stored on Monitor; existing conversations keep their SDK.
  if(path==='/api/ai/provider-settings'){
    if(request.method==='GET'){
      const row=await env.DB.prepare('SELECT provider FROM ai_provider_preferences WHERE owner_user_id=?')
        .bind(user.id).first();
      return json({provider:row?.provider||'codex',models:{codex:'gpt-5.6-terra',claude:'claude-sonnet-5-5'}});
    }
    if(request.method==='POST'){
      let body;try{body=await readBody(request);}catch{return json({error:'invalid_json'},400);}
      if(!['codex','claude'].includes(body?.provider))return json({error:'invalid_provider'},400);
      await env.DB.prepare('INSERT INTO ai_provider_preferences(owner_user_id,provider) VALUES(?,?) ON CONFLICT(owner_user_id) DO UPDATE SET provider=excluded.provider')
        .bind(user.id,body.provider).run();
      return json({provider:body.provider});
    }
    return json({error:'method_not_allowed'},405);
  }
  if(path==='/api/ai/conversations'&&request.method==='GET'){
    const deviceId=new URL(request.url).searchParams.get('deviceId');
    if(deviceId&&!UUID.test(deviceId))return json({error:'invalid_device'},400);
    const rows=await env.DB.prepare(
      'SELECT c.id,c.device_id,c.title,c.thread_id,c.created_at,c.updated_at,COALESCE(p.provider,\'codex\') AS provider,'
      + '(SELECT COUNT(*) FROM ai_conversation_jobs WHERE conversation_id=c.id) AS turn_count '
      + 'FROM ai_conversations c LEFT JOIN ai_conversation_providers p ON p.conversation_id=c.id WHERE c.owner_user_id=? AND c.deleted_at IS NULL '
      + (deviceId?'AND c.device_id=? ':'')
      + 'ORDER BY c.updated_at DESC LIMIT 100'
    ).bind(...(deviceId?[user.id,deviceId]:[user.id])).all();
    return json({conversations:rows.results||[]});
  }
  const match=path.match(/^\/api\/ai\/conversations\/([0-9a-f-]{36})(?:\/(rename|delete))?$/i);
  if(!match)return null;
  const [_,id,action]=match;
  const conversation=await env.DB.prepare(
    'SELECT c.id,c.device_id,c.title,c.thread_id,c.created_at,c.updated_at,COALESCE(p.provider,\'codex\') AS provider FROM ai_conversations c LEFT JOIN ai_conversation_providers p ON p.conversation_id=c.id '
    + 'WHERE c.id=? AND c.owner_user_id=? AND c.deleted_at IS NULL'
  ).bind(id,user.id).first();
  if(!conversation)return json({error:'not_found'},404);
  if(!action&&request.method==='GET'){
    const rows=await env.DB.prepare(
      'SELECT j.id AS job_id,j.prompt,j.status,j.created_at,j.finished_at,j.error_code,'
      + 'COALESCE(r.result_text,j.result_preview) AS response '
      + 'FROM ai_conversation_jobs cj JOIN ai_jobs j ON j.id=cj.job_id '
      + 'LEFT JOIN ai_chat_results r ON r.job_id=j.id '
      + 'WHERE cj.conversation_id=? AND j.owner_user_id=? '
      + 'ORDER BY cj.created_at ASC,j.rowid ASC LIMIT 200'
    ).bind(id,user.id).all();
    return json({conversation,turns:rows.results||[]});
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
