// PAID TEST — must never run in CI, npm install hooks, or production startup.
// Explicit one-run user approval + verified pricing required.
// Two isolated fake desktop gateways are used; NO real desktop action occurs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {performance} from 'node:perf_hooks';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {
  ApiBudgetTracker,loadApprovalFromEnv,loadPricingConfig,consumeCodexStreamWithBudget,
} from '../../extensions/ai-runner-v4/lib/api-budget.mjs';
import {
  buildCodexClient,defaultThreadOptions,collectStreamEvents,
} from '../../extensions/ai-runner-v4/lib/codex-runtime.mjs';

const REQUIRED_MODEL='gpt-5.6-terra';
const REQUIRED_PURPOSE='desktop-plan-codex-ab';
const approval=loadApprovalFromEnv(); // Reject before any API or network call.
if(approval.model!==REQUIRED_MODEL||approval.purpose!==REQUIRED_PURPOSE)
  throw Error('DESKTOP_BENCHMARK_APPROVAL_SCOPE_INVALID');
if(approval.budget.maxApiCalls>4||approval.budget.maxUsd>1||
   approval.budget.maxDurationMs>360000||
   approval.budget.maxInputTokens>160000||
   approval.budget.maxOutputTokens>12000)
  throw Error('DESKTOP_BENCHMARK_APPROVAL_LIMITS_EXCEEDED');
const pricing=loadPricingConfig(undefined,REQUIRED_MODEL);
const budget=new ApiBudgetTracker(approval,{pricing});
budget.assertCanStart(); // requires LINSUMI_API_PRICING_VERIFIED=1
const python=process.env.LINSUMI_DESKTOP_TEST_PYTHON;
if(!python||!path.isAbsolute(python)||!fssync.existsSync(python)||
   spawnSync(python,['-c','import sys;assert sys.version_info>=(3,10)'],
     {timeout:3000,windowsHide:true}).status!==0)
  throw Error('LINSUMI_DESKTOP_TEST_PYTHON_REQUIRED');
const installRoot=process.env.LINSUMI_AUTH_INSTALL_ROOT;
if(!installRoot||!path.isAbsolute(installRoot)||!fssync.existsSync(installRoot))
  throw Error('LINSUMI_AUTH_INSTALL_ROOT_REQUIRED');

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const fixture=path.join(root,'mcp-aggregator','test','observed-child.mjs');
const gateway=path.join(root,'mcp-gateway','server.mjs');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-codex-desktop-ab-'));
const results=[];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function port(){
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const number=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return number;
}
async function runTrial(mode,index){
  const variant=mode==='legacy'?'desktop_benchmark_legacy':'desktop_benchmark_plan';
  const dir=path.join(temp,mode+index);
  await fs.mkdir(dir,{recursive:true});
  const gatewayPort=await port(),token=randomBytes(32).toString('base64url');
  const tokenFile=path.join(dir,'token');
  await fs.writeFile(tokenFile,token+'\n');
  const marker=path.join(dir,'actions');
  const spec=path.join(dir,'children.json');
  await fs.writeFile(spec,JSON.stringify({desktop:{
    command:process.execPath,args:[fixture]
  }}));
  let logs='';
  // Never propagate API keys or unrelated account secrets to the fake gateway.
  const safeEnv={};
  for(const key of ['PATH','Path','SystemRoot','WINDIR','TEMP','TMP','USERPROFILE',
    'APPDATA','LOCALAPPDATA','HOME','COMSPEC','PATHEXT']){
    if(process.env[key]!==undefined)safeEnv[key]=process.env[key];
  }
  const env={
    ...safeEnv,
    MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(gatewayPort),
    MCP_GATEWAY_TOKEN_FILE:tokenFile,MCP_GATEWAY_CLIENT_FILE:path.join(dir,'clients.json'),
    MCP_MONITOR_TEST_ROOT:dir,
    MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:spec,
    MCP_V2_HYBRID_CORE:'0',MCP_V2_HYBRID_GUI:'0',
    MCP_PLAN_PYTHON:python,
    MCP_DESKTOP_TEST_ACTION_DELAY_MS:'25',
    MCP_DESKTOP_TEST_ACTION_MARKER:marker,
  };
  const child=spawn(process.execPath,[gateway],{
    cwd:root,env,stdio:['ignore','ignore','pipe'],windowsHide:true
  });
  child.stderr.on('data',c=>{logs=(logs+String(c)).slice(-900)});
  let client;
  try {
    let ready=false;
    for(let i=0;i<100;i++){
      try{
        const health=await fetch('http://127.0.0.1:'+gatewayPort+'/health');
        if(health.ok&&(await health.json()).ready){ready=true;break;}
      }catch{}
      await delay(100);
    }
    assert.ok(ready,'ISOLATED_GATEWAY_NOT_READY '+logs);
    const workspace=path.join(dir,'codex-workspace');
    const home=path.join(dir,'codex-home');
    // Provisioning skills is disabled; only MCP tool profiles differ between trials.
    client=await buildCodexClient({
      port:gatewayPort,gatewayToken:token,
      installRoot,codexHome:home,workspace,
      toolProfile:variant,provisionSkills:false,allowMutate:false,
      model:REQUIRED_MODEL
    });
    assert.ok(client.hasApiKey,'CODEX_AUTH_UNAVAILABLE');
    const thread=client.codex.startThread(defaultThreadOptions(workspace,{
      model:REQUIRED_MODEL,skipGitRepoCheck:true,sandboxMode:'read-only',
      networkAccessEnabled:false,webSearchMode:'disabled'
    }));
    const common=[
      'Only use the linsumi_local MCP server; do not use shell or file tools.',
      'This is an isolated fake-desktop fixture, not the user desktop.',
      'Acquire the desktop lease. Observe the foreground PID/HWND.',
      'Perform exactly three ordered GUI actions against this fixture:',
      '1. Click at coordinate [10,12].',
      '2. Type the exact text LINSUMI_BENCHMARK_MARKER.',
      '3. Shortcut ctrl+s.',
      'All actions must be verified by MCP tool responses. Release the desktop lease.',
      'If anything fails, stop, do not retry uncertain actions.',
      'Finish by saying exactly LINSUMI_BENCH_DONE.',
    ];
    const instruction=mode==='legacy'
      ?'For EACH action, call desktop__Observe followed by exactly one desktop__Act. Do not use desktop__Plan.'
      :'Use a SINGLE desktop__Plan containing three steps and the PID/HWND from desktop__Observe. Do not use desktop__Act.';
    const prompt=[...common,instruction].join('\n');
    budget.reserveForTurn({estimatedInputTokens:12000,estimatedOutputTokens:1500});
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),Math.min(90000,budget.limits.maxDurationMs));
    const t0=performance.now();
    let log,streamUsage=null,streamCompleted=false,runError=null;
    const observedTools=[];
    const observedErrors=[];
    try{
      const streamed=await thread.runStreamed(prompt,{signal:abort.signal});
      // Preserve summary metadata even if budget enforcement throws *after*
      // SDK turn.completed but *before* collectStreamEvents can return.
      async function* safeUsageTap(events){
        for await(const event of events){
          if(event.type==='turn.completed'){
            streamUsage=event.usage||null;
            streamCompleted=true;
          }
          if(event.type==='item.completed'&&event.item?.type==='mcp_tool_call')
            observedTools.push(String(event.item.tool||'').slice(0,120));
          if(event.type==='turn.failed'||event.type==='error')
            observedErrors.push(String(event.error?.message||event.message||'event_error').slice(0,140));
          yield event;
        }
      }
      log=await collectStreamEvents(consumeCodexStreamWithBudget(safeUsageTap(streamed.events),budget,{
        signal:abort.signal,turnId:mode+'-'+index
      }));
    }catch(error){runError=error;
    }finally{clearTimeout(timer);budget.clearReservation();}
    const ms=Math.round(performance.now()-t0);
    const toolNames=log?.mcpToolCalls.map(c=>c.tool)||observedTools;
    const actions=fssync.existsSync(marker)
      ?Number((await fs.readFile(marker,'utf8')).trim()):0;
    const expected=mode==='legacy'?'desktop__Act':'desktop__Plan';
    const successful=!runError&&log?.turnCompleted&&!log.turnFailed&&actions===3&&
      toolNames.includes(expected)&&log.finalResponse.includes('LINSUMI_BENCH_DONE');
    const data={
      variant:mode,model:REQUIRED_MODEL,
      elapsedMs:ms,
      gatewayTools:toolNames,
      gatewayToolCalls:toolNames.length,
      actionsObserved:actions,
      usage:log?.usage||streamUsage||null,
      completed:Boolean(log?.turnCompleted||streamCompleted),pass:Boolean(successful),
      errors:[...(log?.errors||observedErrors).map(e=>String(e).slice(0,140)),
        ...(runError?[String(runError.message||runError).slice(0,140)]:[])]
    };
    results.push(data);
    console.log(JSON.stringify(data));
    if(runError)throw runError;
    if(!successful)throw Error('A_B_VARIANT_INVALID: '+mode);
    return data;
  }finally{
    await client?.close().catch(()=>{});
    child.kill('SIGTERM');
    await delay(200);
  }
}
let failed=false;
try{
  // Pair order is reversed in round two to reduce a simple warmup bias.
  const runs=[['legacy',1],['plan',1],['plan',2],['legacy',2]];
  for(const [mode,index] of runs){
    budget.assertCanStartTurn();
    await runTrial(mode,index);
  }
}catch(error){
  failed=true;
  console.error('DESKTOP_CODEX_AB_STOPPED: '+String(error?.message||error).slice(0,250));
}finally{
  const report={
    test:'actual_codex_sdk_isolated_fake_desktop_ab',
    paidModel:REQUIRED_MODEL,
    realDesktop:false,
    runCount:results.length,
    measurements:results,
    budget:budget.toReportSection(),
    caveat:'SDK reports token counts only at turn completion; cannot enforce hard intra-turn USD/token limit.',
    status:failed?'incomplete':'completed'
  };
  const file=path.join(os.tmpdir(),'linsumi-desktop-codex-ab-'+Date.now()+'.json');
  await fs.writeFile(file,JSON.stringify(report,null,2));
  console.log('REPORT_FILE='+file);
  await fs.rm(temp,{recursive:true,force:true});
  if(failed)process.exitCode=1;
}
