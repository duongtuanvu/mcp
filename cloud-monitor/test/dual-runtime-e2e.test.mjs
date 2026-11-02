import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import worker from '../src/worker.mjs';
import { AiConnectionHub } from '../src/ai-connection-hub.mjs';
import { makeEnv, seedUser, seedDevice, req, origin } from './live-fixture.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { PcAgent } from '../../extensions/ai-runner-v4/client/pc-agent-core.mjs';
import { LocalJobRunner } from '../../extensions/ai-runner-v4/lib/job-runner.mjs';
import { ClaudeProvider } from '../../extensions/ai-runner-v4/lib/claude-provider.mjs';
import { mockClaudeSdk } from '../../extensions/ai-runner-v4/tests/claude-fixture.mjs';

// In-memory Workers WebSocketPair/101 shim. Actual Worker ticket verification,
// Hub ACK/dispatch, signed agent HTTP, D1 SQL and runtime adapters all execute.
function websocketPlatform(t, env) {
  const originals = { WebSocket: globalThis.WebSocket, WebSocketPair: globalThis.WebSocketPair, Response: globalThis.Response };
  const sockets = { agent: [], viewer: [] }, received = [];
  let hub;
  class Peer {
    readyState = 1; pending = [];
    send(data) { if (this.other.receiver) queueMicrotask(() => this.other.receiver(data)); else this.other.pending.push(data); }
    serializeAttachment(value) { this.attachment = value; }
    deserializeAttachment() { return this.attachment; }
    close() { this.readyState = this.other.readyState = 3; this.other.onclose?.(); }
  }
  globalThis.WebSocketPair = class {
    constructor() { const client = new Peer(), server = new Peer(); client.other = server; server.other = client; return { 0:client, 1:server }; }
  };
  globalThis.Response = class extends originals.Response {
    constructor(body, init) {
      super(body, init?.status === 101 ? { status:200 } : init);
      if (init?.status === 101) { Object.defineProperty(this,'status',{value:101}); this.webSocket = init.webSocket; }
    }
  };
  hub = new AiConnectionHub({ getWebSockets: tag => sockets[tag], acceptWebSocket: (ws,tags) => {
    sockets[tags[0]].push(ws); ws.receiver = data => { void hub.webSocketMessage(ws,data); };
  } });
  env.AI_CONNECTION_HUB = { idFromName:id=>id, get:()=>({fetch:(url,options)=>hub.fetch(url instanceof Request ? url : new Request(url,options))}) };
  const viewer = { readyState:1, send:data=>received.push(JSON.parse(data)), deserializeAttachment:()=>({role:'viewer'}) };
  sockets.viewer.push(viewer);
  globalThis.WebSocket = class {
    static OPEN = 1; readyState = 0; handlers = new Map();
    constructor(url) {
      const endpoint = url.replace(/^wss:/,'https:');
      void worker.fetch(new Request(endpoint,{headers:{Upgrade:'websocket'}}),env).then(response=>{
        assert.equal(response.status,101,'signed one-use WS ticket must upgrade through Worker');
        this.peer=response.webSocket; this.peer.receiver=data=>this.emit('message',{data});
        this.peer.onclose=()=>{this.readyState=3;this.emit('close',{code:1000});};
        this.readyState=1; this.emit('open');
        for(const data of this.peer.pending.splice(0))this.emit('message',{data});
      }).catch(error=>{this.emit('error',error);});
    }
    addEventListener(name,cb) { this.handlers.set(name,cb); }
    emit(name,value) { this.handlers.get(name)?.(value); }
    send(data) { this.peer.send(data); }
    close() { this.readyState=3; if(this.peer)this.peer.close(); this.emit('close',{code:1000}); }
  };
  t.after(()=>Object.assign(globalThis, originals));
  return { hub, sockets, received };
}

async function setup(t) {
  const env = makeEnv(); env.LINSUMI_TEST_TRACE_ERROR='1';
  for(const file of ['migration-chat-history.sql','migration-ai-websocket.sql'])
    env.DB.sqlite.exec(await fs.readFile(new URL('../'+file,import.meta.url),'utf8'));
  const user=seedUser(env,'dualruntime'), pc=seedDevice(env,user);
  for(const model of ['claude-selected-fixture','claude-other-fixture'])
    env.DB.sqlite.prepare('INSERT INTO ai_models(provider,model,display_name,updated_at) VALUES(?,?,?,?)').run('anthropic',model,model,1);
  for(const model of ['claude-selected-fixture','claude-other-fixture'])
    env.DB.sqlite.prepare("INSERT INTO ai_model_prices(provider,model,input_usd_per_million,output_usd_per_million,cache_read_usd_per_million,pricing_source,pricing_updated_at) VALUES('anthropic',?,3,15,0.3,'test-fixture',1)").run(model);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-dual-e2e-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const platform=websocketPlatform(t,env), mock=mockClaudeSdk();
  const key='fixture-local-anthropic-secret-only', token='fixture-local-gateway-secret-only';
  const claude=new ClaudeProvider({sdk:mock.sdk,env:{ANTHROPIC_API_KEY:key},configDir:path.join(dir,'claude-home'),
    resolveBinary:()=>process.execPath,sessionExists:async()=>true});
  const runner=new LocalJobRunner({dataDir:dir,useMock:true,claudeProvider:claude}); await runner.init();
  const server=http.createServer((request,response)=>{response.writeHead(200,{'content-type':'application/json'});response.end('{}');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const run=runner.runJob.bind(runner);
  runner.runJob=(id)=>run(id,{gatewayPort:server.address().port,gatewayToken:token});
  const transport=new CloudJobTransport({monitorBaseUrl:origin,identity:{deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem},
    fetchFn:(url,options)=>worker.fetch(new Request(url,options),env)});
  const agent=new PcAgent({runner,transport,dataDir:dir,heartbeatMs:1000});
  const inflight=new Set(), runCloud=agent.runCloudJob.bind(agent);
  agent.runCloudJob=job=>{const pending=runCloud(job);inflight.add(pending);pending.finally(()=>inflight.delete(pending)).catch(()=>{});return pending;};
  let connected;
  const ready=new Promise(resolve=>connected=resolve);
  const socket=transport.openJobSocket({onConnected:connected,onJob:id=>agent.acceptPushedJob(id),onCancel:id=>runner.cancelJob(id)});
  await ready;
  t.after(async()=>{await Promise.allSettled([...inflight]);transport.liveSocket?.close();await socket;});
  const call=(route,body,method='POST')=>req(env,route,{method,body,cookie:user.cookie,headers:{origin}});
  const select=async(provider,model)=>{const response=await call('/api/ai/models/selection',{provider,model},'PUT');assert.equal(response.status,200);};
  const create=async(body={})=>{
    const response=await call('/api/ai/jobs',{deviceId:pc.logicalDeviceId,prompt:'hello',idempotencyKey:randomUUID(),...body});
    assert.equal(response.status,201,JSON.stringify(await response.clone().json()));return response.json();
  };
  const completed=async id=>{
    for(let i=0;i<500;i++){
      const row=env.DB.sqlite.prepare('SELECT * FROM ai_jobs WHERE id=?').get(id);
      if(['completed','failed','needs_review','cancelled'].includes(row?.status)){
        await Promise.allSettled([...inflight]);return env.DB.sqlite.prepare('SELECT * FROM ai_jobs WHERE id=?').get(id);
      }
      await new Promise(resolve=>setTimeout(resolve,5));
    }
    throw Error('MOCK_JOB_DID_NOT_FINISH:'+id);
  };
  return {env,user,pc,runner,agent,transport,platform,mock,dir,key,token,call,select,create,completed};
}

test('Chat → Worker snapshot → WebSocket → signed Agent → both runtimes → Monitor; provider/model continuation and ON/OFF',async t=>{
  const f=await setup(t);
  // New users inherit Admin default; frontend model fields cannot override it.
  const first=await f.create({aiProvider:'anthropic',model:'claude-browser-forged',desktopBrowserEnabled:true});
  const openai=await f.completed(first.jobId); assert.equal(openai.status,'completed'); assert.equal(openai.ai_provider,'openai');
  assert.equal(openai.ai_model,'gpt-5.6-terra'); assert.equal(f.mock.calls.length,0);
  await f.select('anthropic','claude-selected-fixture');
  const second=await f.create({conversationId:first.conversationId}); const claude=await f.completed(second.jobId);
  assert.equal(claude.status,'completed');assert.equal(claude.ai_provider,'anthropic');assert.notEqual(claude.thread_id,openai.thread_id);
  assert.equal(f.mock.calls.at(-1).options.resume,undefined);
  assert.deepEqual(f.mock.calls.at(-1).options.mcpServers,{},'PC OFF has no remote MCP');
  assert.deepEqual(JSON.parse(claude.usage_json),{input_tokens:16,output_tokens:5,cached_input_tokens:4});
  const third=await f.create({conversationId:first.conversationId});const continued=await f.completed(third.jobId);
  assert.equal(continued.status,'completed');assert.equal(continued.thread_id,claude.thread_id);
  assert.equal(f.mock.calls.at(-1).options.resume,claude.thread_id);
  assert.deepEqual(JSON.parse(continued.usage_json),JSON.parse(claude.usage_json),'resumed lifetime tokens are not billed twice to a job');
  await f.select('anthropic','claude-other-fixture');
  const fourth=await f.create({conversationId:first.conversationId,desktopBrowserEnabled:true});const changed=await f.completed(fourth.jobId);
  assert.equal(changed.status,'completed');assert.notEqual(changed.thread_id,claude.thread_id);
  assert.equal(f.mock.calls.at(-1).options.model,'claude-other-fixture');assert.equal(f.mock.calls.at(-1).options.resume,undefined);
  assert.equal(f.mock.calls.at(-1).options.mcpServers.linsumi_local.type,'http');
  const history=await f.call('/api/ai/conversations/'+first.conversationId,undefined,'GET');
  const data=await history.json();assert.equal(history.status,200);assert.equal(data.turns.length,4);
  assert.ok(f.platform.received.some(e=>e.type==='job.completed'));
  const events=f.runner.getEvents(fourth.jobId);assert.ok(events.some(e=>e.type==='tool.completed'));
  assert.ok(events.some(e=>e.type==='usage.updated'));
  const all=JSON.stringify(events);assert.ok(!all.includes(f.key));assert.ok(!all.includes(f.token));
  await f.select('openai','gpt-5.6-terra');
  const fifth=await f.create({conversationId:first.conversationId});const switched=await f.completed(fifth.jobId);
  assert.equal(switched.status,'completed');assert.notEqual(switched.thread_id,claude.thread_id);
  f.runner.mockProvider.delayMs=200;
  const cancel=await f.create({prompt:'cancel Codex through WebSocket'});
  for(let i=0;i<200&&!f.runner.activeControllers.has(cancel.jobId);i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal((await f.call('/api/ai/jobs/'+cancel.jobId+'/cancel',{})).status,200);
  assert.equal((await f.completed(cancel.jobId)).status,'cancelled');
  f.transport.liveSocket.close();
  const before=f.env.DB.sqlite.prepare('SELECT COUNT(*) n FROM ai_jobs').get().n;
  const offline=await f.call('/api/ai/jobs',{deviceId:f.pc.logicalDeviceId,prompt:'never queue offline'});
  assert.equal(offline.status,409);assert.equal((await offline.json()).error,'pc_offline');
  assert.equal(f.env.DB.sqlite.prepare('SELECT COUNT(*) n FROM ai_jobs').get().n,before);

});

test('Claude workflow snapshot, cancellation via WebSocket, missing key and retry never replay original prompt',async t=>{
  const f=await setup(t);await f.select('anthropic','claude-selected-fixture');
  const workflow=await f.call('/api/ai/workflows',{name:'Verify file',slug:'verify-file',description:'1. Read evidence\n2. Verify result; STOP if uncertain',enabled:true});
  assert.equal(workflow.status,201);
  const job=await f.create({prompt:'@verify-file this evidence'});const done=await f.completed(job.jobId);
  assert.equal(done.status,'completed');assert.ok(done.workflow_snapshot.includes('Read evidence'));
  assert.match(f.mock.calls.at(-1).prompt,/Read evidence/);assert.match(f.mock.calls.at(-1).prompt,/STOP/);
  await f.select('openai','gpt-5.6-terra');
  const codexWorkflow=await f.create({prompt:'@verify-file for Codex'});
  assert.equal((await f.completed(codexWorkflow.jobId)).status,'completed');
  assert.match(f.runner.getJob(codexWorkflow.jobId).prompt,/Read evidence/);
  await f.select('anthropic','claude-selected-fixture');

  f.mock.config.fail=true;
  const failed=await f.create({prompt:'side effects must not repeat'});const fail=await f.completed(failed.jobId);
  assert.equal(fail.status,'failed');assert.ok(fail.thread_id);
  f.mock.config.fail=false;
  assert.equal((await f.call('/api/ai/jobs/'+failed.jobId+'/resume',{})).status,409,'resume still requires existing approval flow');
  const approval=await f.call('/api/ai/jobs/'+failed.jobId+'/resume-request',{});
  assert.equal(approval.status,201);const {approvalId}=await approval.json();
  assert.equal((await f.call('/api/ai/jobs/'+failed.jobId+'/approvals/'+approvalId,{decision:'approve'})).status,200);
  await f.select('openai','gpt-5.6-terra');
  assert.equal((await f.call('/api/ai/jobs/'+failed.jobId+'/resume',{})).status,200);
  const resumed=await f.completed(failed.jobId);assert.equal(resumed.status,'completed');
  assert.equal(resumed.thread_id,fail.thread_id);assert.match(f.mock.calls.at(-1).prompt,/do not repeat completed side effects/);
  assert.equal(f.mock.calls.at(-1).options.model,'claude-selected-fixture','resume uses job snapshot despite changed user provider');
  await f.select('anthropic','claude-selected-fixture');
  f.mock.config.waitForCancel=true;
  const cancel=await f.create({prompt:'wait for cancellation'});
  for(let i=0;i<200&&!f.runner.getJob(cancel.jobId)?.threadId;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal((await f.call('/api/ai/jobs/'+cancel.jobId+'/cancel',{})).status,200);
  const cancelled=await f.completed(cancel.jobId);assert.equal(cancelled.status,'cancelled');
  assert.ok(f.mock.calls.at(-1).options.abortController.signal.aborted);
  f.mock.config.waitForCancel=false;
  f.runner.providerRouter.providers.anthropic=new ClaudeProvider({env:{}});
  const missing=await f.create();const error=await f.completed(missing.jobId);
  assert.equal(error.status,'failed');assert.equal(error.error_code,'ANTHROPIC_API_KEY_MISSING');
});

test('server rejects inactive and Google models; selected and default snapshots are authoritative',async t=>{
  const f=await setup(t);
  await f.select('anthropic','claude-selected-fixture');
  f.env.DB.sqlite.prepare("UPDATE ai_models SET enabled=0 WHERE provider='anthropic'").run();
  assert.equal((await f.call('/api/ai/jobs',{deviceId:f.pc.logicalDeviceId,prompt:'disabled'})).status,409);
  f.env.DB.sqlite.prepare("UPDATE ai_models SET enabled=1 WHERE provider='anthropic'").run();
  f.env.DB.sqlite.prepare("INSERT INTO ai_models(provider,model,display_name,updated_at) VALUES('google','gemini-fixture','fixture',1)").run();
  await f.select('google','gemini-fixture');
  const google=await f.call('/api/ai/jobs',{deviceId:f.pc.logicalDeviceId,prompt:'unsupported'});
  assert.equal(google.status,409);assert.equal((await google.json()).error,'provider_runtime_unavailable');
  assert.equal(f.mock.calls.length,0);
  f.env.DB.sqlite.prepare("UPDATE ai_global_default SET provider='anthropic',model='claude-selected-fixture' WHERE singleton=1").run();
  await f.select(null,null);
  const selected=await f.create();
  await f.select('anthropic','claude-other-fixture');
  const snapshot=await f.completed(selected.jobId);
  assert.equal(snapshot.status,'completed');assert.equal(snapshot.ai_model,'claude-selected-fixture','snapshot survives subsequent user selection');
  assert.equal(f.mock.calls.at(-1).options.model,'claude-selected-fixture');
});
