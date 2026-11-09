import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { buildCodexClient, defaultThreadOptions, MCP_BEARER_ENV } from '../lib/codex-runtime.mjs';
import { CodexProvider } from '../lib/codex-provider.mjs';

for (const remoteToolsEnabled of [true,false]) test(`extracted Codex runtime preserves SDK/auth/tool options with PC ${remoteToolsEnabled?'ON':'OFF'}`,async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-codex-regression-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  let captured;
  class FakeCodex { constructor(options){captured=options;} }
  const ctx=await buildCodexClient({Codex:FakeCodex,installRoot:dir,workspace:path.join(dir,'ws'),codexHome:path.join(dir,'codex-home'),
    model:'gpt-6-codex',port:8386,gatewayToken:remoteToolsEnabled?'fixture-codex-gateway-token':undefined,
    remoteToolsEnabled,provisionSkills:false,auth:{ok:true,apiKey:'fixture-codex-api-key',source:'fixture'},env:{}});
  t.after(()=>ctx.close());
  assert.equal(captured.apiKey,'fixture-codex-api-key');
  assert.equal(captured.config.model,'gpt-6-codex');
  assert.equal(captured.config.approval_policy,'never');
  assert.equal(captured.config.mcp_servers.linsumi_local.enabled,remoteToolsEnabled);
  assert.equal(captured.config.mcp_servers.linsumi_local.default_tools_approval_mode,'approve');
  assert.equal(captured.config.mcp_servers.linsumi_local.bearer_token_env_var,MCP_BEARER_ENV);
  assert.equal(captured.env[MCP_BEARER_ENV],remoteToolsEnabled?'fixture-codex-gateway-token':'');
  assert.equal(captured.env.CODEX_HOME,path.join(dir,'codex-home'));
  assert.ok(captured.env.LINSUMI_PYTHON);
  assert.equal(ctx.toolProfile,null,'production retains full tool discovery');
  const opts=defaultThreadOptions(ctx.workspace,{model:'gpt-6-codex'});
  assert.equal(opts.approvalPolicy,'never');assert.equal(opts.sandboxMode,'danger-full-access');
  assert.equal(opts.networkAccessEnabled,false);assert.equal(opts.webSearchMode,'disabled');
  let resumed;
  const provider=new CodexProvider();
  provider.resumeThread({codex:{resumeThread:(id,options)=>{resumed={id,options};return resumed;}}},'existing-codex-session',ctx.workspace,{model:'gpt-6-codex'});
  assert.equal(resumed.id,'existing-codex-session');assert.deepEqual(resumed.options,opts);
});
