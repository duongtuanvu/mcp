// Per-job Codex tool diagnostics stay on the local PC, not in Cloud events.
import fs from 'node:fs/promises';
import path from 'node:path';

const SECRET_FIELD=/(?:password|passwd|secret|token|cookie|authorization|credential|api.?key|private.?key|bearer|jwt|csrf|client.?secret)/i;
const VALUE_LIMIT=32768;
const FIELD_LIMIT=200;

function maskText(raw){
  let value=String(raw);
  value=value.replace(/\bBearer\s+[A-Za-z0-9._~+/-]+/gi,'Bearer [REDACTED]');
  value=value.replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g,'[REDACTED]');
  value=value.replace(/([?&](?:access_token|refresh_token|id_token|token|secret|password|api_key|apikey|auth|authorization|code|signature|sig|key)=)[^&#\s]+/gi,'$1[REDACTED]');
  value=value.replace(/("(?:password|passwd|secret|api_key|apikey|access_token|refresh_token|authorization|cookie|token)"\s*:\s*")[^"]*(")/gi,'$1[REDACTED]$2');
  return value.length>VALUE_LIMIT?value.slice(0,VALUE_LIMIT)+'[TRUNCATED]':value;
}

function safeValue(input,depth=0){
  if(input==null||typeof input==='number'||typeof input==='boolean')return input??null;
  if(depth>10)return '[MAX_DEPTH]';
  if(typeof input==='string'){
    if(/^\s*[\[{]/.test(input)){
      try{return safeValue(JSON.parse(input),depth+1);}catch{}
    }
    return maskText(input);
  }
  if(Array.isArray(input)){
    const entries=input.slice(0,FIELD_LIMIT).map(value=>safeValue(value,depth+1));
    if(input.length>FIELD_LIMIT)entries.push('[TRUNCATED_ITEMS]');
    return entries;
  }
  if(typeof input!=='object')return '[UNSERIALIZABLE]';
  const result={};
  for(const [key,value] of Object.entries(input).slice(0,FIELD_LIMIT)){
    if(SECRET_FIELD.test(key))result[key]='[REDACTED]';
    else if(/^(?:data|base64|image)$/i.test(key)&&typeof value==='string'&&value.length>512)result[key]='[BINARY_OMITTED]';
    else result[key]=safeValue(value,depth+1);
  }
  if(Object.keys(input).length>FIELD_LIMIT)result._truncatedKeys=true;
  return result;
}

function toolResult(result){
  if(!result)return null;
  return safeValue({
    content:Array.isArray(result.content)?result.content.map(block=>
      block?.type==='text'?{type:'text',text:block.text}:{type:block?.type||'unknown',binaryOmitted:true}):null,
    structuredContent:result.structured_content??result.structuredContent??null,
  });
}

export async function appendCodexToolTrace(store,jobId,event){
  const item=event?.item;
  if(!item||!['item.started','item.updated','item.completed'].includes(event.type))return;
  if(!['mcp_tool_call','command_execution','file_change'].includes(item.type))return;
  return appendToolTrace(store,jobId,event.type,item);
}

export async function appendToolTrace(store,jobId,phase,item,provider=null){
  const native=item.type==='native_tool_call';
  const isMcp=item.type==='mcp_tool_call';
  const record={
    at:new Date().toISOString(),
    jobId,
    itemId:item.id??null,
    phase,
    ...(provider?{provider}:{}),
    kind:item.type,
    tool:isMcp||native?item.tool:item.type==='command_execution'?'terminal':'file_edit',
    server:isMcp?item.server:null,
    params:safeValue(isMcp||native?item.arguments:item.type==='command_execution'?{command:item.command}:item.changes),
    status:item.status??null,
    error:safeValue(item.error??null),
    result:(phase==='item.completed'||phase==='tool.completed')?(isMcp||native?toolResult(item.result):item.type==='command_execution'?safeValue({exitCode:item.exit_code,aggregatedOutput:item.aggregated_output}):safeValue(item.changes)):null,
  };
  const traceFile=path.join(store.jobsDir,jobId,'tool-trace.jsonl');
  // Not sent via createEventEmitter; credentials and binary payloads are never written verbatim.
  await fs.appendFile(traceFile,JSON.stringify(record)+'\n',{encoding:'utf8',flag:'a',mode:0o600});
}
