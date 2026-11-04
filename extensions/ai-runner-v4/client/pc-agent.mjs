#!/usr/bin/env node
import { loadDeviceIdentity } from './agent-sign.mjs';
import { CloudJobTransport } from './cloud-transport.mjs';
import { PcAgent } from './pc-agent-core.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockCodexProvider } from '../lib/mock-codex-provider.mjs';
import { mockMcpSmokeExecutor } from './mock-mcp-smoke.mjs';
import { applyResolvedAuth, loadOpenAiAuth } from '../lib/openai-auth.mjs';

const reportStage = stage => {
  try { process.send?.({ kind: 'diagnostic', stage }); } catch { /* Supervisor may be shutting down. */ }
};
reportStage('bootstrap');
const monitorUrl = process.env.LINSUMI_MONITOR_URL || process.env.MONITOR_URL;
if (!monitorUrl) throw new Error('LINSUMI_MONITOR_URL_REQUIRED');
const installRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (installRoot.toLowerCase() === 'd:\\mcp') throw new Error('PROTECTED_PRODUCTION_ROOT');
process.env.LINSUMI_MCP_ROOT = installRoot;
const identity = await loadDeviceIdentity(installRoot);
reportStage('identity.ready');
reportStage('transport.start');
const transport = new CloudJobTransport({
  monitorBaseUrl: monitorUrl,
  identity,
  maxRequestsPerMinute: Number(process.env.LINSUMI_AGENT_HTTP_BUDGET_PER_MINUTE || 0),
});
const dataDir = process.env.LINSUMI_RUNNER_DATA_DIR || path.join(installRoot, 'runtime', 'v4-agent', 'runner');
const useMock=process.env.LINSUMI_RUNNER_MOCK_CODEX === '1' || process.argv.includes('--mock');
if (!useMock) {
  const openAiAuth = await loadOpenAiAuth({ installRoot });
  applyResolvedAuth(openAiAuth, process.env);
}
reportStage('auth.ready');
const smoke=useMock&&process.env.LINSUMI_MOCK_MCP_SMOKE==='1';
const delay=Number(process.env.LINSUMI_MOCK_DELAY_MS||0);
if(useMock&&(!Number.isFinite(delay)||delay<0||delay>60000))throw Error('INVALID_MOCK_DELAY');
const runner = new LocalJobRunner({ dataDir, installRoot, useMock, provisionSkillsInMock:smoke, mockProvider:useMock?new MockCodexProvider({delayMs:delay,failTurn:process.env.LINSUMI_MOCK_FAIL_TURN==='1',...(smoke?{toolExecutor:mockMcpSmokeExecutor(installRoot)}:{})}):undefined });
reportStage('runner.init');
await runner.init();
reportStage('runner.ready');
setInterval(() => process.send?.({ kind: 'health', cloudRequests: transport.requestStats() }), 15000).unref();
reportStage('agent.loop');
await new PcAgent({
  runner,
  transport,
  dataDir,
  installRoot,
  updateChannel: process.env.LINSUMI_UPDATE_CHANNEL || 'stable',
  pollMs: Number(process.env.LINSUMI_AGENT_POLL_MS || 4000),
  heartbeatMs:Number(process.env.LINSUMI_AGENT_HEARTBEAT_MS||30000),
  maxIdlePollMs:Number(process.env.LINSUMI_AGENT_MAX_IDLE_POLL_MS||60000),
  onHealth: () => process.send?.({ kind: 'health', cloudRequests: transport.requestStats() }),
  onUpdateCommitted: () => process.exit(0),
}).loop();
