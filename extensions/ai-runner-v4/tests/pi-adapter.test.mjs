import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PiProvider } from '../lib/pi-provider.mjs';

function fakePi() {
 const calls={prompts:[],keys:[],active:0,dispose:0,configs:[]};
 const sdk={
   ModelRuntime:{async create(){return {
     async setRuntimeApiKey(provider,key){calls.keys.push({provider,key});},
     getModel(provider,model){return {provider,id:model};}
   };}},
   SettingsManager:{inMemory(){return {}}},
   SessionManager:{
     create(_cwd,dir){return {id:randomUUID(),dir};},
     open(file){return {id:path.basename(file,'.jsonl'),dir:path.dirname(file)};}
   },
   DefaultResourceLoader:class {
     constructor(options){calls.configs.push(options);}
     async reload(){}
   },
   createMcpExtension(options){calls.mcpConfig=options.loadConfig();return ()=>{};},
   async createAgentSession({sessionManager}){
     const id=sessionManager.id,file=path.join(sessionManager.dir,id+'.jsonl');
     let listener=()=>{};
     const session={
       sessionId:id,sessionFile:file,
       async bindExtensions(){},
       subscribe(fn){listener=fn;return ()=>{listener=()=>{}}},
       async prompt(prompt){
         calls.prompts.push(prompt);
         await fs.writeFile(file,'mock transcript');
         listener({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Hi'}});
         listener({type:'tool_execution_start',toolCallId:'tool-1',toolName:'mcp__linsumi_local__gateway_status',args:{}});
         listener({type:'tool_execution_end',toolCallId:'tool-1',isError:false,result:{content:[{type:'text',text:'ok'}]}});
         listener({type:'message_end',message:{role:'assistant',id:'msg-'+calls.prompts.length,
           content:[{type:'text',text:'Hello'}],stopReason:'stop',
           usage:{input:10,output:4,cacheRead:2,cacheWrite:1,cost:{total:0.0001}}}});
         listener({type:'agent_settled',aborted:false});
       },
       async waitForIdle(){},
       async abort(){},
       dispose(){calls.dispose++;}
     };
     return {session};
   }
 };
 return {sdk,calls};
}

test('Pi adapter preserves local model selection, tool traces, per-call usage and safe resume',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-'));
 try{
   const {sdk,calls}=fakePi();
   const provider=new PiProvider({sdk,keys:{openai:'fake-api-key'}});
   const workspace=path.join(root,'ws');
   await fs.mkdir(workspace,{recursive:true});
   const ctx=await provider.createContext({
      workspace,installRoot:root,model:'gpt-6',aiProvider:'openai',
      remoteToolsEnabled:true,gatewayPort:8386,gatewayToken:'test-secret-bearer'
   });
   assert.equal(calls.mcpConfig.servers[0].name,'linsumi_local');
   assert.equal(calls.mcpConfig.servers[0].config.exposure,'direct');
   assert.equal(calls.configs[0].noExtensions,true);
   const events=[];
   const first=await provider.runTurn({context:ctx,prompt:'Hello',onEvent:e=>events.push(e)});
   assert.equal(first.log.turnCompleted,true);
   assert.equal(first.log.mcpToolCalls.length,1);
   assert.equal(first.log.finalResponse,'Hello');
   assert.equal(events.find(e=>e.type==='usage.call').usage.input_tokens,13);
   assert.equal(events.find(e=>e.type==='usage.reported').usage.cached_input_tokens,2);
   assert.equal(calls.keys[0].provider,'openai');
   assert.ok(!JSON.stringify(events).includes('fake-api-key'));
   const second=await provider.runTurn({context:ctx,thread:provider.resumeThread(ctx,first.threadId),
     prompt:'Continue',onEvent:e=>events.push(e)});
   assert.equal(second.threadId,first.threadId);
   assert.equal(calls.prompts.length,2);
   assert.equal(calls.dispose,2);
   await ctx.close();
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('Pi adapter with PC toggle OFF exposes no gateway extensions and does not replay after abort',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-off-'));
 try{
   const {sdk,calls}=fakePi();
   const provider=new PiProvider({sdk,keys:{anthropic:'fake-key'}});
   const ctx=await provider.createContext({workspace:root,installRoot:root,model:'claude-sonnet-4-5',
      aiProvider:'anthropic',remoteToolsEnabled:false});
   assert.equal(calls.configs[0].extensionFactories.length,0);
   const ctrl=new AbortController();ctrl.abort();
   await assert.rejects(()=>provider.runTurn({context:ctx,prompt:'unsafe',signal:ctrl.signal}),
     /JOB_CANCELLED/);
   assert.equal(calls.prompts.length,0);
   await ctx.close();
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('Pinned Pi SDK constructs a real local Gemini model context without calling its API',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-sdk-'));
 let ctx;
 try{
   const provider=new PiProvider({keys:{google:'offline-test-api-key'}});
   ctx=await provider.createContext({workspace:root,installRoot:root,model:'gemini-2.5-flash',
     aiProvider:'google',remoteToolsEnabled:false});
   assert.equal(ctx.selected.provider,'google');
   assert.equal(ctx.selected.id,'gemini-2.5-flash');
 }finally{
   await ctx?.close();
   await fs.rm(root,{recursive:true,force:true});
 }
});
