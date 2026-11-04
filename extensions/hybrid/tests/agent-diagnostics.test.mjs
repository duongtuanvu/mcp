import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {PassThrough} from 'node:stream';
import {
 createAgentDiagnostics, redactDiagnostic, captureAgentStderr,
 formatDiagnosticStderrLine, AGENT_LOG_ARCHIVES, AGENT_LOG_MAX_BYTES,
} from '../agent-diagnostics.mjs';

async function fixture(t,opts={}) {
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-agent-logs-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 return createAgentDiagnostics(dir,opts);
}

test('diagnostic output redacts API keys, authorization, and suspicious fields',async t=>{
 const log=await fixture(t);
 await log.write('agent.crash',{
  pid:100,stage:'runner.init',errorCode:'ERR_MODULE_NOT_FOUND',
  prompt:'private customer order',secret:'sk-test-example-key-abcdef123456',
  message:'Bearer abcdef-secret should not be present',
  extra:{nested:'user content'},
 });
 const data=await fs.readFile(log.file,'utf8');
 const item=JSON.parse(data);
 assert.equal(item.event,'agent.crash');
 assert.equal(item.pid,100);
 assert.equal(item.stage,'runner.init');
 assert.equal(item.prompt,'[REDACTED]');
 assert.equal(item.secret,'[REDACTED]');
 assert.equal(item.message,'[REDACTED_AUTH] should not be present');
 assert.ok(!data.includes('private customer order'));
 assert.ok(!data.includes('abcdef-secret'));
 assert.ok(!data.includes('sk-test-example'));
 assert.equal(item.extra,undefined);
 assert.equal(AGENT_LOG_MAX_BYTES,1048576);
 assert.equal(AGENT_LOG_ARCHIVES,3);
});

test('raw stderr is reduced to error classes, error codes and stack function names',async t=>{
 const log=await fixture(t);
 const input=new PassThrough();
 captureAgentStderr(input,log,321);
 input.write("Error [ERR_MODULE_NOT_FOUND]: Cannot find 'sk-test-key-123456789'\n");
 input.write("    at async ModuleJob.run (node:internal/modules/esm/module_job:234:25)\n");
 input.write("private prompt: transfer sensitive report to user@example.com\n");
 input.end("TypeError: secret contents hidden\n");
 await new Promise(resolve=>input.once('end',resolve));
 await log.flush();
 const lines=(await fs.readFile(log.file,'utf8')).trim().split('\n').map(JSON.parse);
 assert.ok(lines.some(x=>x.frame==='Error:ERR_MODULE_NOT_FOUND'));
 assert.ok(lines.some(x=>x.frame==='at:ModuleJob.run'));
 assert.ok(lines.some(x=>x.frame==='TypeError'));
 assert.ok(!JSON.stringify(lines).includes('secret contents'));
 assert.ok(!JSON.stringify(lines).includes('transfer sensitive'));
 assert.equal(formatDiagnosticStderrLine('this is a user prompt'),null);
});

test('rotates bounded JSONL with a finite number of archived files',async t=>{
 const log=await fixture(t,{maxBytes:1024,archives:2});
 for(let i=0;i<220;i++)await log.write('agent.exit',{pid:i,code:1,stage:'runner.init',reason:'ERR_MODULE_NOT_FOUND'});
 const dir=path.dirname(log.file),entries=await fs.readdir(dir);
 assert.ok(entries.includes('agent-supervisor.jsonl'));
 assert.ok(entries.includes('agent-supervisor.jsonl.1'));
 assert.ok(entries.includes('agent-supervisor.jsonl.2'));
 assert.ok(!entries.includes('agent-supervisor.jsonl.3'));
 for(const name of entries){
  const stat=await fs.stat(path.join(dir,name));
  assert.ok(stat.size<=1024,name+' exceeded bound');
 }
});

test('diagnostic filesystem errors do not prevent Agent startup',async t=>{
 const log=await fixture(t);
 await fs.mkdir(path.dirname(log.file),{recursive:true});
 await fs.mkdir(log.file);
 await log.write('supervisor.start',{pid:1});
 await log.flush();
 assert.ok(true,'write failure is swallowed by logger');
});

test('supervisor and Windows-logon launcher use per-user logs and preserve IPC',async()=>{
 const root=new URL('../../../',import.meta.url);
 const read=relative=>fs.readFile(new URL(relative,root),'utf8');
 const supervisor=await read('extensions/hybrid/v4-pc-agent.mjs');
 const launcher=await read('extensions/hybrid/user-startup.mjs');
 const child=await read('extensions/ai-runner-v4/client/pc-agent.mjs');
 assert.match(supervisor,/stdio: \['ignore', 'ignore', 'pipe', 'ipc'\]/);
 assert.match(supervisor,/captureAgentStderr\(child.stderr/);
 assert.match(supervisor,/agent\.restart_scheduled/);
 assert.match(supervisor,/agent\.exit/);
 assert.match(supervisor,/lastAgentExit/);
 assert.match(supervisor,/lastAgentStage/);
 assert.match(launcher,/agent-launcher\.jsonl/);
 assert.match(launcher,/launcher\.supervisor_spawn/);
 for(const stage of ['bootstrap','identity.ready','transport.start','auth.ready','runner.init','runner.ready','agent.loop'])
  assert.ok(child.includes("reportStage('"+stage+"')"),'missing stage '+stage);
});
