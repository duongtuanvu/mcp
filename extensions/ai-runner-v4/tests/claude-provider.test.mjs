import test from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ClaudeProvider, loadAnthropicAuth } from '../lib/claude-provider.mjs';
import { ClaudeEventAdapter, claudeUsage, usageDifference } from '../lib/claude-events.mjs';
import { ProviderRouter } from '../lib/provider-router.mjs';
import { CodexProvider } from '../lib/codex-provider.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { PcAgent } from '../client/pc-agent-core.mjs';
import { mockClaudeSdk } from './claude-fixture.mjs';

const model = 'claude-fixture-selected';
const key = 'fixture-anthropic-credential-for-unit-tests';
const token = 'fixture-gateway-credential-for-unit-tests';
async function fixture(t, config = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-claude-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const mock = mockClaudeSdk(config);
  const provider = new ClaudeProvider({ sdk: mock.sdk, env: { ANTHROPIC_API_KEY: key },
    configDir: path.join(dir, 'claude-home'), resolveBinary: () => process.execPath, sessionExists: async () => true });
  const context = await provider.createContext({ workspace: path.join(dir, 'ws'), installRoot: dir,
    model, gatewayPort: 8386, gatewayToken: token, remoteToolsEnabled: true });
  t.after(() => context.close());
  return { dir, mock, provider, context };
}

test('provider routing is explicit and never falls back', () => {
  const router = new ProviderRouter();
  assert.ok(router.resolve('openai', 'gpt-5.6-terra') instanceof CodexProvider);
  assert.ok(router.resolve('anthropic', model) instanceof ClaudeProvider);
  assert.throws(() => router.resolve('google', 'gemini-fixture'), /PROVIDER_RUNTIME_UNSUPPORTED/);
  assert.throws(() => router.resolve('anthropic', 'gpt-5.6-terra'), /CLAUDE_MODEL_UNSUPPORTED/);
  assert.throws(() => loadAnthropicAuth({}), /ANTHROPIC_API_KEY_MISSING/);
  assert.ok(new ProviderRouter().resolve('openai') instanceof CodexProvider, 'missing Claude key cannot block Codex');
});

test('query uses selected model, workspace, isolated API auth, MCP Bearer and safe permissions', async t => {
  const f = await fixture(t);
  const events = [];
  const result = await f.provider.runTurn({ context: f.context, prompt: 'Workflow: step one', onEvent: e => events.push(e) });
  const options = f.mock.calls[0].options;
  assert.equal(options.model, model); assert.equal(options.cwd, path.join(f.dir, 'ws'));
  assert.equal(f.mock.calls[0].prompt, 'Workflow: step one');
  assert.equal(options.env.ANTHROPIC_API_KEY, key);
  assert.equal(options.env.OPENAI_API_KEY, undefined); assert.equal(options.env.CLAUDE_CODE_OAUTH_TOKEN, undefined);
  assert.equal(options.mcpServers.linsumi_local.headers.Authorization, `Bearer ${token}`);
  assert.equal(options.strictMcpConfig, true); assert.deepEqual(options.settingSources, []);
  assert.equal(options.permissionMode, 'default'); assert.equal(options.allowDangerouslySkipPermissions, undefined);
  assert.equal((await options.canUseTool('Bash', {})).behavior, 'deny');
  assert.equal(result.threadId, events.find(e => e.type === 'session.started').sessionId);
  assert.equal(result.log.finalResponse, 'Hello Claude'); assert.equal(result.log.turnFailed, null);
  assert.deepEqual(result.log.usage, { input_tokens: 16, output_tokens: 5, cached_input_tokens: 4 });
  assert.ok(events.some(e => e.type === 'assistant.delta'));
  assert.equal(events.find(e => e.type === 'tool.started').item.tool, 'gateway_status');
  assert.equal(events.find(e => e.type === 'tool.completed').item.status, 'completed');
  assert.ok(f.mock.closed); assert.equal(f.mock.cleaned, 1); assert.equal(f.context.active.size, 0);
});

test('resume uses SDK session ID, subtracts persisted lifetime usage, rejects missing/unsafe/different model', async t => {
  const f = await fixture(t);
  const first = await f.provider.runTurn({ context: f.context, prompt: 'first' });
  const second = await f.provider.runTurn({ context: f.context, prompt: 'next', thread: first.thread });
  assert.equal(second.threadId, first.threadId);
  assert.equal(f.mock.calls[1].options.resume, first.threadId);
  assert.deepEqual(second.log.usage, first.log.usage, 'previous session usage is not counted twice');
  await assert.rejects(f.provider.runTurn({ context: { ...f.context, model: 'claude-different' }, thread: first.thread, prompt: 'no' }), /CLAUDE_SESSION_MISMATCH/);
  await assert.rejects(f.provider.runTurn({ context: f.context, thread: { id: 'unknown' }, prompt: 'no' }), /CLAUDE_RESUME_UNSAFE/);
  const binding = path.join(f.context.configDir, 'linsumi-sessions', `${first.threadId}.json`);
  await fs.writeFile(binding, JSON.stringify({ ...JSON.parse(await fs.readFile(binding)), unsafe: true }));
  await assert.rejects(f.provider.runTurn({ context: f.context, thread: first.thread, prompt: 'no' }), /CLAUDE_RESUME_UNSAFE/);
  assert.equal(f.mock.calls.length, 2, 'unsafe resumes never dispatch query');
});

test('PC OFF registers no remote MCP; native tools are distinct and keep SDK permission checks', async t => {
  const f = await fixture(t);
  const context = await f.provider.createContext({ workspace: path.join(f.dir, 'off'), installRoot: f.dir, model, remoteToolsEnabled: false });
  await f.provider.runTurn({ context, prompt: 'offline' });
  const options = f.mock.calls[0].options;
  assert.deepEqual(options.mcpServers, {}); assert.deepEqual(options.allowedTools, []);
  assert.ok(options.tools.includes('Read')); assert.ok(!options.tools.includes('WebSearch'));
  await context.close();
});

test('cancel stops execution, retains real partial usage and always cleans query resources', async t => {
  const f = await fixture(t, { waitForCancel: true });
  const controller = new AbortController(), events = [];
  const pending = f.provider.runTurn({ context: f.context, prompt: 'cancel', signal: controller.signal,
    onEvent: e => { events.push(e); if (e.type === 'assistant.message') controller.abort(); } });
  await assert.rejects(pending, /JOB_CANCELLED/);
  assert.equal(f.mock.calls[0].options.abortController.signal.aborted, true);
  assert.ok(events.some(e => e.type === 'usage.reported' && e.usage.input_tokens === 16));
  assert.equal(f.mock.cleaned, 1); assert.ok(f.mock.closed); assert.equal(f.context.active.size, 0);
});

test('SDK errors and callbacks cannot bypass cleanup or expose credentials', async t => {
  const f = await fixture(t, { throwAfterAssistant: `401 ${key} Bearer ${token}` });
  await assert.rejects(f.provider.runTurn({ context: f.context, prompt: 'fail' }), error => error.message === 'ANTHROPIC_AUTH_FAILED');
  assert.equal(f.mock.cleaned, 1); assert.ok(f.mock.closed);
  const g = await fixture(t);
  await assert.rejects(g.provider.runTurn({ context: g.context, prompt: 'callback', onEvent: () => { throw Error('callback'); } }));
  assert.equal(g.mock.cleaned, 1); assert.ok(g.mock.closed);
});

test('tool logs redact exact runtime credentials; missing keys fail the job without fallback', async t => {
  const f = await fixture(t, { params: { apiKey: key }, toolText: `Bearer ${token} ${key}` });
  const runner = new LocalJobRunner({ dataDir: path.join(f.dir, 'runner'), useMock: true, claudeProvider: f.provider });
  await runner.init();
  const job = await runner.createJob({ prompt: 'hello', workspace: path.join(f.dir, 'ws'), aiProvider: 'anthropic', model });
  // No real Gateway probe; context/query are injected but the production Claude adapter executes.
  f.provider.createContext = async () => f.context;
  const server = http.createServer((req,res) => { res.writeHead(200, {'content-type':'application/json'}); res.end('{}'); });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const done = await runner.runJob(job.jobId, { gatewayPort:server.address().port,gatewayToken:token });
  assert.equal(done.state, 'completed');
  const trace = await fs.readFile(path.join(runner.store.jobsDir, job.jobId, 'tool-trace.jsonl'), 'utf8');
  assert.ok(trace.includes('gateway_status')); assert.ok(trace.includes('[REDACTED]'));
  assert.ok(!trace.includes(key)); assert.ok(!trace.includes(token));
  const noKey = new LocalJobRunner({ dataDir: path.join(f.dir, 'missing'), useMock: true, claudeProvider: new ClaudeProvider({ env: {} }) });
  await noKey.init();
  const missing = await noKey.createJob({ prompt: 'no fallback', workspace: path.join(f.dir, 'missing-ws'), aiProvider: 'anthropic', model, remoteToolsEnabled: false });
  await assert.rejects(noKey.runJob(missing.jobId), /ANTHROPIC_API_KEY_MISSING/);
  assert.equal(noKey.getJob(missing.jobId).errorCode, 'ANTHROPIC_API_KEY_MISSING');
  assert.equal(noKey.getJob(missing.jobId).state, 'failed');
});

test('incomplete turns, permission denials and unavailable MCP do not complete successfully', async t => {
  for (const config of [{ noResult: true }, { pendingTool: true }, { permissionDenied: true }, { fail: true }]) {
    const f = await fixture(t, config);
    const result = await f.provider.runTurn({ context: f.context, prompt: 'verify' });
    assert.ok(result.log.turnFailed); assert.ok(f.mock.closed);
  }
  const f = await fixture(t, { mcpFailed: true });
  await assert.rejects(f.provider.runTurn({ context: f.context, prompt: 'no tools' }), /CLAUDE_MCP_UNAVAILABLE/);
  assert.ok(f.mock.closed);
});

test('adapter separates native tools, deduplicates assistant usage and never invents IDs/tokens', () => {
  const adapter = new ClaudeEventAdapter();
  assert.equal(adapter.sessionId, null); assert.equal(adapter.partialUsage, null);
  const message = { type: 'assistant', message: { id: 'same-message', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a' } }], usage: { input_tokens: 3 } } };
  assert.equal(adapter.accept(message)[0].item.type, 'native_tool_call'); adapter.accept(message);
  assert.deepEqual(adapter.partialUsage, { input_tokens: 3 });
  const result = { type:'user', message:{content:[{type:'tool_result',tool_use_id:'t1',is_error:true,content:'failed'}]} };
  assert.equal(adapter.accept(result)[0].item.status,'failed');
  assert.equal(adapter.accept(result).length,0);
  assert.equal(claudeUsage({}), null); assert.equal(usageDifference({ input_tokens: 3 }, { input_tokens: 5 }), null);
});

test('missing usage stays null; pre-aborted queries and missing transcripts never dispatch',async t=>{
  const f=await fixture(t,{noUsage:true,noModelUsage:true});
  const done=await f.provider.runTurn({context:f.context,prompt:'unknown usage'});
  assert.equal(done.log.usage,null);
  const controller=new AbortController();controller.abort();
  await assert.rejects(f.provider.runTurn({context:f.context,prompt:'no',signal:controller.signal}),/JOB_CANCELLED/);
  f.provider.options.sessionExists=async()=>false;
  await assert.rejects(f.provider.runTurn({context:f.context,prompt:'no',thread:done.thread}),/CLAUDE_RESUME_UNSAFE/);
  assert.equal(f.mock.calls.length,1);
});

test('a mismatched SDK resume session is closed without starting a fallback session',async t=>{
  const f=await fixture(t);
  const done=await f.provider.runTurn({context:f.context,prompt:'first'});
  f.mock.config.wrongSession=true;
  await assert.rejects(f.provider.runTurn({context:f.context,prompt:'continue',thread:done.thread}),/CLAUDE_SESSION_MISMATCH/);
  assert.equal(f.mock.calls.length,2);assert.equal(f.mock.calls[1].options.resume,done.threadId);
  assert.equal(f.mock.cleaned,2);assert.equal(f.context.active.size,0);
});

test('signed PC admission rejects unsupported providers, immutable snapshot changes and lost resume state',async t=>{
  const f=await fixture(t), dataDir=path.join(f.dir,'admission');
  const runner=new LocalJobRunner({dataDir,useMock:true});await runner.init();
  const finals=[];
  const transport={agentPost:async()=>({status:'running'})};
  const agent=new PcAgent({runner,transport,dataDir});
  agent.finish=async(id,generation,final)=>finals.push(final);
  const job=await runner.createJob({prompt:'original',workspace:path.join(dataDir,'ws'),aiProvider:'openai',model:'gpt-5.6-terra'});
  await agent.runCloudJob({jobId:job.jobId,prompt:'original',leaseGeneration:1,aiProvider:'anthropic',model,remoteToolsEnabled:false});
  assert.equal(finals.at(-1).errorCode,'CLOUD_JOB_MODEL_MISMATCH');
  assert.equal(runner.getJob(job.jobId).aiProvider,'openai');assert.equal(runner.getJob(job.jobId).model,'gpt-5.6-terra');
  await agent.runCloudJob({jobId:job.jobId,leaseGeneration:1,aiProvider:'google',model:'gemini-fixture'});
  assert.equal(finals.at(-1).errorCode,'PROVIDER_RUNTIME_UNSUPPORTED');
  const id='f0000000-0000-4000-8000-000000000001';
  await agent.runCloudJob({jobId:id,prompt:'do not replay',leaseGeneration:1,aiProvider:'anthropic',model,resumeRequested:true});
  assert.equal(finals.at(-1).errorCode,'RESUME_LOCAL_STATE_MISSING');
  assert.equal(runner.getJob(id).state,'needs_review');assert.equal(f.mock.calls.length,0);
});

test('Codex cannot resume a local Claude session or a session from another model',async t=>{
  const f=await fixture(t);
  const runner=new LocalJobRunner({dataDir:path.join(f.dir,'ownership'),useMock:true});await runner.init();
  const old=await runner.createJob({prompt:'earlier',workspace:path.join(f.dir,'ws'),aiProvider:'anthropic',model});
  await runner.store.updateJob(old.jobId,{threadId:'f0000000-0000-4000-8000-000000000002',state:'completed'});
  const next=await runner.createJob({prompt:'wrong provider',workspace:path.join(f.dir,'ws'),aiProvider:'openai',model:'gpt-5.6-terra',continuationThreadId:runner.getJob(old.jobId).threadId});
  await assert.rejects(runner.runJob(next.jobId),/SESSION_PROVIDER_MODEL_MISMATCH/);
  assert.equal(runner.getJob(next.jobId).state,'failed');assert.equal(runner.mockProvider.threads.size,0);
});

test('existing --mock mode cannot accidentally execute live Claude even when a PC key is present',async t=>{
  const f=await fixture(t);
  const runner=new LocalJobRunner({dataDir:path.join(f.dir,'no-live-mock'),useMock:true,
    claudeProvider:new ClaudeProvider({env:{ANTHROPIC_API_KEY:key}})});
  await runner.init();
  const job=await runner.createJob({prompt:'no live traffic',workspace:path.join(f.dir,'ws'),aiProvider:'anthropic',model,remoteToolsEnabled:false});
  await assert.rejects(runner.runJob(job.jobId),/CLAUDE_MOCK_SDK_REQUIRED/);
  assert.equal(runner.getJob(job.jobId).errorCode,'CLAUDE_MOCK_SDK_REQUIRED');
});
