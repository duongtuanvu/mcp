// Pi SDK adapter. No OAuth, no global environment mutation, no cloud API secrets.
// Pi sessions and transcript ownership are persisted only on the Windows PC.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveInstallationPaths } from '../runtime/paths.mjs';
import { buildLinSuMiPythonEnv } from '../runtime/python-env.mjs';
import { gatewayMcpUrl } from './gateway.mjs';
import { loadOpenAiAuth, preflightOpenAiAuth } from './openai-auth.mjs';
import { redactSecrets } from './sanitize.mjs';

const ID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const safe=(reason,extra={})=>Object.assign(new Error(reason),{code:reason,...extra});
const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
const safeText=value=>typeof value==='string'?value.slice(0,1000):'';

function toolErrorInfo(tool,result,redactFn=redactSecrets){
  const sc=result?.structuredContent&&typeof result.structuredContent==='object'?result.structuredContent:null;
  const text=Array.isArray(result?.content)
    ?result.content.filter(b=>b?.type==='text'&&typeof b.text==='string').map(b=>b.text).join('\n')
    :(typeof result==='string'?result:'');
  const codeMatch=text.match(/Command exited with code (\d+)/i);
  const exitCode=Number.isInteger(sc?.exit_code)?sc.exit_code:(codeMatch?Number(codeMatch[1]):null);
  const timedOut=/Command timed out after \d+ seconds/i.test(text);
  const aborted=/Command aborted/i.test(text);
  const raw=typeof sc?.output==='string'&&sc.output.trim()
    ?sc.output.trim()
    :(sc?.output&&typeof sc.output==='object'?JSON.stringify(sc.output):text.trim());
  const detail=redactFn(String(raw||'')).slice(0,500)||null;
  return {code:'PI_TOOL_FAILED',message:'PI_TOOL_FAILED',tool:String(tool||''),exitCode,timedOut,aborted,detail};
}

export function piUsage(raw){
  if(!raw||typeof raw!=='object')return null;
  // Pi reports separate cache-read and cache-write values; LinSuMi's input total
  // includes both. The existing billing policy prices cache-write as ordinary
  // input until a separately priced cache-write migration is deployed.
  const input=count(raw.input ?? raw.inputTokens);
  const output=count(raw.output ?? raw.outputTokens);
  const read=count(raw.cacheRead ?? raw.cacheReadInputTokens);
  const write=count(raw.cacheWrite ?? raw.cacheCreationInputTokens);
  return {input_tokens:input+read+write,output_tokens:output,cached_input_tokens:read,cache_write_tokens:write};
}
function completedText(message){
  const blocks=Array.isArray(message?.content)?message.content:[];
  return blocks.filter(b=>b?.type==='text'&&typeof b.text==='string').map(b=>b.text).join('\n');
}
async function readBinding(home,id){
  if(!ID.test(id))throw safe('PI_RESUME_UNSAFE');
  let value;
  try{value=JSON.parse(await fs.readFile(path.join(home,'bindings',id+'.json'),'utf8'));}
  catch{throw safe('PI_RESUME_UNSAFE');}
  return value;
}
async function writeBinding(home,id,value){
  if(!ID.test(id))throw safe('PI_SESSION_INVALID');
  const dir=path.join(home,'bindings');await fs.mkdir(dir,{recursive:true});
  const dest=path.join(dir,id+'.json'),tmp=dest+'.'+randomUUID()+'.tmp';
  await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});
  await fs.rename(tmp,dest);
}
async function providerKey(aiProvider,installRoot,options){
  if(options.keys?.[aiProvider])return options.keys[aiProvider];
  if(aiProvider==='openai'){
    const resolved=await loadOpenAiAuth({installRoot,env:process.env});
    const check=preflightOpenAiAuth(resolved,process.env);
    if(!check.ok)throw safe('OPENAI_API_KEY_MISSING');
    return resolved.apiKey;
  }
  const envName=aiProvider==='anthropic'?'ANTHROPIC_API_KEY':'GEMINI_API_KEY';
  const key=aiProvider==='anthropic'?process.env.ANTHROPIC_API_KEY:
    process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY;
  if(typeof key!=='string'||!key.trim())throw safe(envName+'_MISSING');
  return key.trim();
}
export class PiProvider {
  constructor(options={}){this.options=options;this.eventFormat='linsumi';}
  async createContext({workspace,gatewayPort,gatewayToken,remoteToolsEnabled=true,model,aiProvider,installRoot}){
    if(!['openai','anthropic','google'].includes(aiProvider))throw safe('PI_PROVIDER_UNSUPPORTED');
    const paths=resolveInstallationPaths({workspace,installRoot});
    const home=path.join(paths.installRoot,'runtime','pi-home');
    const agentDir=path.join(home,'agent');
    const sessionsDir=path.join(home,'sessions');
    await Promise.all([fs.mkdir(agentDir,{recursive:true}),fs.mkdir(sessionsDir,{recursive:true})]);
    // Lazy import: Pi cannot break existing Codex/Claude startup when absent.
    let sdk;
    try{sdk=this.options.sdk||await import('@earendil-works/pi-coding-agent');}
    catch{throw safe('PI_RUNTIME_MISSING');}
    if(typeof sdk.createAgentSession!=='function'||!sdk.ModelRuntime)throw safe('PI_RUNTIME_INVALID');
    const apiKey=await providerKey(aiProvider,paths.installRoot,this.options);
    // The installed Agent may run without write access to Program Files.
    // Pi only needs the scoped runtime key; never create/lock auth or model
    // storage under the protected installation directory. Session transcripts
    // and bindings deliberately retain their existing paths for safe resume.
    const volatileCredentials={
      async read(){return undefined;},
      async list(){return [];},
      async modify(){throw safe('PI_CREDENTIAL_PERSISTENCE_DISABLED');},
      async delete(){throw safe('PI_CREDENTIAL_PERSISTENCE_DISABLED');},
    };
    const modelRuntime=await sdk.ModelRuntime.create({
      modelsPath:null,credentials:volatileCredentials,
    });
    try{await modelRuntime.setRuntimeApiKey(aiProvider,apiKey);}
    catch(error){
      const cause=error?.cause||error;
      const message=String(cause?.code||cause?.message||'PI_AUTH_SYNC_UNKNOWN');
      throw safe('PI_CREDENTIAL_SYNC_FAILED',{
        detail:redactSecrets(message).split(apiKey).join('[REDACTED]').slice(0,400),
      });
    }
    const selected=modelRuntime.getModel(aiProvider,model);
    if(!selected)throw safe('PI_MODEL_UNSUPPORTED');
    if(remoteToolsEnabled&&(!gatewayToken||!Number.isInteger(gatewayPort)))
      throw safe('PI_MCP_UNAVAILABLE');
    const config=remoteToolsEnabled?{servers:[{
      name:'linsumi_local',source:'LinSuMi in-memory gateway policy',scope:'extension',
      config:{url:gatewayMcpUrl(gatewayPort),
        headers:{Authorization:'Bearer '+gatewayToken},exposure:'direct',enabled:true},
    }],autoEnableCodemode:false,errors:[]}:null;
    const extensionFactories=config?[sdk.createMcpExtension({
      loadConfig:()=>config,
      // The UI cannot modify the privileged gateway configuration.
      updateConfig:()=>{throw safe('PI_MCP_POLICY_IMMUTABLE');},
      startupWaitMs:10000,
    })]:[];
    const settingsManager=sdk.SettingsManager.inMemory({
      retry:{enabled:false},
      compaction:{enabled:true},
    });
    const pythonEnv=buildLinSuMiPythonEnv({...paths,codexHome:home,baseEnv:this.options.env||process.env});
    const wsSkills=path.join(paths.workspace,'.agents','skills');
    const hasWsSkills=await fs.stat(wsSkills).then(s=>s.isDirectory()).catch(()=>false);
    const redact=value=>{
      let out=redactSecrets(String(value??''));
      for(const secret of [apiKey,gatewayToken].filter(Boolean))out=out.split(secret).join('[REDACTED]');
      return out;
    };
    const resourceLoader=new sdk.DefaultResourceLoader({
      cwd:paths.workspace,agentDir,settingsManager,noExtensions:true,
      noSkills:true,additionalSkillPaths:hasWsSkills?[wsSkills]:[],
      extensionFactories,noContextFiles:true,noPromptTemplates:true,
      systemPromptOverride:()=>[
        'You are the LinSuMi Windows PC agent. Verify tool results before reporting success.',
        'Follow the user workflow in order; stop on failures or uncertain side effects.',
        'Use only the current job MCP permissions and the existing personal Chrome profile.',
        'Never bypass a gateway confirmation, tool approval, or user consent.',
        'For Python/Excel tasks, use "$LINSUMI_PYTHON" when available. In openpyxl, never set worksheet ws.auto_filter.ref on a sheet where you also call ws.add_table(Table(...)) because Table already includes an autoFilter and combining both corrupts xl/tables/table*.xml in Microsoft Excel; on formula columns that may evaluate to "", use SUMPRODUCT(--(range<>"")) instead of COUNTIF(range,"<>").',
      ].join('\n'),
      appendSystemPromptOverride:()=>[],
    });
    await resourceLoader.reload();
    return {sdk,modelRuntime,selected,settingsManager,resourceLoader,pythonEnv,redact,
      home,sessionsDir,workspace:paths.workspace,model,aiProvider,remoteToolsEnabled,
      sessions:new Set(),async close(){for(const s of this.sessions){try{s.dispose();}catch{}}this.sessions.clear();}};
  }
  resumeThread(context,id){return {id};}
  async runTurn({context,prompt,thread=null,signal,onEvent=async()=>{}}){
    const ctx=context,resumeId=thread?.id||null;
    let binding=null,session=null,unsubscribe=null,abort=null;
    const pending=[];
    let sessionManager;
    if(resumeId){
      binding=await readBinding(ctx.home,resumeId);
      if(binding.unsafe||binding.provider!==ctx.aiProvider||binding.model!==ctx.model||
         binding.workspace!==ctx.workspace)throw safe('PI_RESUME_UNSAFE');
      // Do not follow an injected transcript path outside the private Pi home.
      const allowed=path.resolve(ctx.sessionsDir)+path.sep;
      if(typeof binding.sessionFile!=='string'||!path.resolve(binding.sessionFile).startsWith(allowed))
        throw safe('PI_RESUME_UNSAFE');
      try{await fs.access(binding.sessionFile);}catch{throw safe('PI_RESUME_UNSAFE');}
      sessionManager=ctx.sdk.SessionManager.open(binding.sessionFile);
    }else sessionManager=ctx.sdk.SessionManager.create(ctx.workspace,ctx.sessionsDir);
    try{
      const customTools=typeof ctx.sdk.createBashToolDefinition==='function'&&ctx.pythonEnv
        ?[ctx.sdk.createBashToolDefinition(ctx.workspace,{spawnHook:s=>({...s,env:{...s.env,...ctx.pythonEnv,
          PATH:[path.dirname(ctx.pythonEnv.LINSUMI_PYTHON||''),s.env?.PATH||ctx.pythonEnv.PATH].filter(Boolean).join(path.delimiter)}})})]
        :undefined;
      const created=await ctx.sdk.createAgentSession({
        cwd:ctx.workspace,agentDir:path.join(ctx.home,'agent'),model:ctx.selected,
        modelRuntime:ctx.modelRuntime,sessionManager,
        settingsManager:ctx.settingsManager,resourceLoader:ctx.resourceLoader,
        ...(customTools?{customTools}:{}),
      });
      session=created.session;ctx.sessions.add(session);
      if(!session||!ID.test(session.sessionId))throw safe('PI_SESSION_INVALID');
      const sessionId=session.sessionId;
      if(resumeId&&sessionId!==resumeId)throw safe('PI_SESSION_MISMATCH');
      const next={provider:ctx.aiProvider,model:ctx.model,workspace:ctx.workspace,
        sessionFile:session.sessionFile,unsafe:true};
      if(!next.sessionFile)throw safe('PI_SESSION_FILE_MISSING');
      await writeBinding(ctx.home,sessionId,next); // unsafe before sending any side effects
      await onEvent({type:'session.started',sessionId});
      await session.bindExtensions({});
      let finalResponse='',modelFailed=null,settled=false,pendingTools=0;
      let totalToolErrors=0,lastToolError=null,lastSeenToolError=null;
      const unrecoveredTools=new Map();
      const toolCalls=new Map(),mcpCalls=[];
      const seenMessages=new Set();
      // Pi event listeners are synchronous. Queue async persistence and flush
      // after prompt resolution; do not silently discard callback errors.
      let queueError=null;
      let eventDelivery=Promise.resolve();
      const queue=event=>{
        eventDelivery=eventDelivery.then(()=>onEvent(event)).catch(error=>{queueError??=error;});
        pending.push(eventDelivery);
      };
      unsubscribe=session.subscribe(event=>{
        if(event.type==='message_update'&&event.assistantMessageEvent?.type==='text_delta')
          queue({type:'assistant.delta',text:safeText(event.assistantMessageEvent.delta)});
        if(event.type==='tool_execution_start'){
          pendingTools++;
          const name=String(event.toolName||'');
          const remote=name.startsWith('mcp__linsumi_local__');
          const item={id:event.toolCallId,type:remote?'mcp_tool_call':'native_tool_call',
            server:remote?'linsumi_local':null,tool:remote?name.slice('mcp__linsumi_local__'.length):name,
            arguments:event.args||{},status:'in_progress'};
          toolCalls.set(event.toolCallId,item);
          queue({type:'tool.started',item});
        }
        if(event.type==='tool_execution_end'){
          pendingTools=Math.max(0,pendingTools-1);
          const old=toolCalls.get(event.toolCallId);
          if(old){
            const errInfo=event.isError?toolErrorInfo(old.tool,event.result,ctx.redact||redactSecrets):null;
            const item={...old,status:event.isError?'failed':'completed',
              error:errInfo,result:event.result||null};
            if(item.type==='mcp_tool_call')mcpCalls.push(item);
            queue({type:'tool.completed',item});
            const bucket=item.type==='mcp_tool_call'?'mcp':(item.tool==='bash'?'bash':'native');
            if(event.isError){
              totalToolErrors++;
              lastToolError=errInfo;
              lastSeenToolError=errInfo;
              if(errInfo?.aborted)modelFailed=modelFailed||safe('JOB_CANCELLED');
              else unrecoveredTools.set(bucket,errInfo);
            }else{
              const unusable=bucket==='mcp'&&/Unknown tool|CDP_ATTACH_PENDING|CDP_CONSENT_UNRESOLVED|CDP_CONSENT_REQUIRED/i.test(JSON.stringify(event.result||''));
              if(!unusable){
                unrecoveredTools.delete(bucket);
                if(bucket==='bash')unrecoveredTools.delete('native');
                lastToolError=null;
              }
            }
          }
        }
        if(event.type==='message_end'&&event.message?.role==='assistant'){
          const message=event.message;
          const key=message.id||message.timestamp||randomUUID();
          if(!seenMessages.has(key)){
            seenMessages.add(key);
            const text=completedText(message);
            if(text){finalResponse=text;queue({type:'assistant.message',text:safeText(text)});}
            if(message.usage){
              const usage=piUsage(message.usage);
              // Exact per-model-call log, separate from cumulative job billing.
              queue({type:'usage.call',callId:String(key).slice(0,100),provider:ctx.aiProvider,model:ctx.model,
                usage,costUsd:Number.isFinite(message.usage.cost?.total)?message.usage.cost.total:null});
              queue({type:'usage.reported',usage});
            }
            if(message.stopReason==='aborted')modelFailed=modelFailed||safe('JOB_CANCELLED');
            else if(message.stopReason==='error'){
              const detail=(ctx.redact||redactSecrets)(String(message.errorMessage||'PI_MODEL_TURN_FAILED')).slice(0,500);
              modelFailed=modelFailed||safe('PI_MODEL_TURN_FAILED',{detail});
            }
          }
        }
        if(event.type==='agent_settled'){settled=true;if(event.aborted)modelFailed=modelFailed||safe('JOB_CANCELLED');}
      });
      abort=()=>{void session.abort();};
      if(signal?.aborted)throw safe('JOB_CANCELLED');
      signal?.addEventListener('abort',abort,{once:true});
      await session.prompt(prompt);
      await session.waitForIdle();
      await eventDelivery;
      if(queueError)throw queueError;
      if(signal?.aborted||modelFailed?.code==='JOB_CANCELLED')throw safe('JOB_CANCELLED');
      const unrecovered=lastToolError||[...unrecoveredTools.values()].pop()||null;
      const toolFailure=unrecovered||(totalToolErrors>0&&!finalResponse.trim()?lastSeenToolError:null);
      const failed=modelFailed||(toolFailure?safe('PI_TOOL_FAILED',toolFailure):null);
      const complete=settled&&!failed&&pendingTools===0;
      const recoveredToolErrors=complete?totalToolErrors:0;
      await writeBinding(ctx.home,sessionId,{...next,unsafe:!complete});
      return {thread:{id:sessionId},threadId:sessionId,log:{
        finalResponse,turnCompleted:complete,
        turnFailed:failed||(complete?null:safe('PI_TURN_INCOMPLETE')),
        recoveredToolErrors,mcpToolCalls:mcpCalls,
      }};
    }catch(error){
      await Promise.allSettled(pending);
      // A partial tool call must never be silently replayed on a new session.
      throw signal?.aborted?safe('JOB_CANCELLED'):error;
    }finally{
      signal?.removeEventListener('abort',abort);
      unsubscribe?.();
      if(session){ctx.sessions.delete(session);session.dispose();}
    }
  }
}
