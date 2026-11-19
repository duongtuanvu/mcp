import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { acquireSupervisorLock } from '../supervisor-lock.mjs';
import { agentStateDir, evaluateAgentHealth, verifyAgentReady } from '../../../packaging/verify-pc-agent.mjs';

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-supervisor-p0-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return { dir, lockFile: path.join(dir, 'supervisor.lock'), root: 'C:\\Program Files (x86)\\LinSuMi' };
}

test('only one live Supervisor can own the install', async t => {
  const args = await fixture(t);
  const first = await acquireSupervisorLock({ stateDir: args.dir, ...args });
  assert.equal(first.acquired, true);
  t.after(() => first.release());
  const second = await acquireSupervisorLock({ stateDir: args.dir, ...args });
  assert.equal(second.acquired, false);
  assert.equal(second.reason, 'already_running');
  await first.release();
  const third = await acquireSupervisorLock({ stateDir: args.dir, ...args });
  assert.equal(third.acquired, true);
  await third.release();
});

test('crash/reboot leftover PID lock never blocks an OS-released owner', async t => {
  const args = await fixture(t);
  await fs.writeFile(args.lockFile, JSON.stringify({pid:13332,token:'old'}));
  const first = await acquireSupervisorLock({ stateDir: args.dir, ...args,
    inspectLegacy: async () => ({Name:'node.exe',CommandLine:'node.exe some-other-script.mjs'}) });
  assert.equal(first.acquired, true);
  assert.equal(first.recoveredStaleLock, true);
  const newLock = JSON.parse(await fs.readFile(args.lockFile, 'utf8'));
  assert.equal(newLock.format, 'os-owned-v1');
  await first.release({preserveMetadata:true});
  const second = await acquireSupervisorLock({ stateDir: args.dir, ...args });
  assert.equal(second.acquired, true);
  assert.equal(second.recoveredStaleLock, true);
  await second.release();
});

test('live legacy supervisor is never replaced during EXE reinstall', async t => {
  const args = await fixture(t);
  await fs.writeFile(args.lockFile, JSON.stringify({pid:2222,token:'legacy'}));
  const first = await acquireSupervisorLock({ stateDir: args.dir, ...args,
    inspectLegacy: async () => ({Name:'node.exe', CommandLine:'"C:\\Program Files\\nodejs\\node.exe" "C:\\Program Files (x86)\\LinSuMi\\extensions\\hybrid\\v4-pc-agent.mjs"'}) });
  assert.equal(first.acquired, false);
  assert.equal(first.reason, 'legacy_running');
  assert.equal(JSON.parse(await fs.readFile(args.lockFile, 'utf8')).pid, 2222);
  const second = await acquireSupervisorLock({ stateDir: args.dir, ...args,
    inspectLegacy: async () => null });
  assert.equal(second.acquired, true);
  await second.release();
});

test('PID reuse, malformed metadata and simultaneous launchers recover safely', async t => {
  const args = await fixture(t);
  await fs.writeFile(args.lockFile, '{bad-json');
  const [a,b,c] = await Promise.all(Array.from({length:3}, () =>
    acquireSupervisorLock({stateDir:args.dir,...args})));
  const winners = [a,b,c].filter(x => x.acquired);
  assert.equal(winners.length, 1);
  assert.equal([a,b,c].filter(x=>!x.acquired).length,2);
  await winners[0].release();
});

test('installer rejects stale or missing health and only accepts live IPC + WebSocket', async () => {
  const now=Date.now(), since=now-10_000;
  const data={supervisorPid:101,agentPid:102,at:new Date(now-1000).toISOString(),
    healthy:true,cloudRequests:{websocketConnected:true}};
  const valid = {sinceMs:since,nowMs:now,isPidAlive:pid=>pid===101||pid===102};
  assert.equal(evaluateAgentHealth(data,valid),'READY');
  assert.equal(evaluateAgentHealth({...data,at:new Date(now-120_000).toISOString()},valid),'STARTING');
  assert.equal(evaluateAgentHealth({...data,supervisorPid:999},valid),'STARTING');
  assert.equal(evaluateAgentHealth({...data,healthy:false},valid),'STARTING');
  assert.equal(evaluateAgentHealth({...data,cloudRequests:{websocketConnected:false}},valid),'WAITING_FOR_CONNECTION');
  assert.equal(evaluateAgentHealth({...data,cloudRequests:null},valid),'WAITING_FOR_CONNECTION');
});

test('installer post-check distinguishes connected, disconnected and missing Agent',async t=>{
  const args=await fixture(t);
  const env={LOCALAPPDATA:args.dir};
  const state=agentStateDir(args.root,env);
  await fs.mkdir(state,{recursive:true});
  const health=path.join(state,'health.json');
  const base={supervisorPid:101,agentPid:102,at:new Date().toISOString(),healthy:true,
    cloudRequests:{websocketConnected:false}};
  await fs.writeFile(health,JSON.stringify(base));
  const opts={root:args.root,sinceMs:Date.now()-5000,timeoutMs:0,env,isPidAlive:()=>true};
  assert.equal(await verifyAgentReady(opts),'WAITING_FOR_CONNECTION');
  await fs.writeFile(health,JSON.stringify({...base,cloudRequests:{websocketConnected:true}}));
  assert.equal(await verifyAgentReady(opts),'READY');
  await fs.writeFile(health,JSON.stringify({...base,at:'2020-01-01T00:00:00Z'}));
  assert.equal(await verifyAgentReady(opts),'FAILED');
});
