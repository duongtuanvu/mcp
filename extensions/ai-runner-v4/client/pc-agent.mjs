#!/usr/bin/env node
import { loadDeviceIdentity } from './agent-sign.mjs';
import { CloudJobTransport } from './cloud-transport.mjs';
import { PcAgent } from './pc-agent-core.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const monitorUrl = process.env.LINSUMI_MONITOR_URL || process.env.MONITOR_URL;
if (!monitorUrl) throw new Error('LINSUMI_MONITOR_URL_REQUIRED');
const installRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
if (installRoot.toLowerCase() === 'd:\\mcp') throw new Error('PROTECTED_PRODUCTION_ROOT');
process.env.LINSUMI_MCP_ROOT = installRoot;
const identity = await loadDeviceIdentity(installRoot);
const transport = new CloudJobTransport({ monitorBaseUrl: monitorUrl, identity });
const dataDir = process.env.LINSUMI_RUNNER_DATA_DIR || path.join(installRoot, 'runtime', 'v4-agent', 'runner');
const runner = new LocalJobRunner({ dataDir, installRoot, useMock: process.env.LINSUMI_RUNNER_MOCK_CODEX === '1' || process.argv.includes('--mock') });
await runner.init();
setInterval(() => process.send?.({ kind: 'health' }), 15000).unref();
await new PcAgent({
  runner,
  transport,
  dataDir,
  installRoot,
  updateChannel: process.env.LINSUMI_UPDATE_CHANNEL || 'stable',
  pollMs: Number(process.env.LINSUMI_AGENT_POLL_MS || 4000),
  onHealth: () => process.send?.({ kind: 'health' }),
  onUpdateCommitted: () => process.exit(0),
}).loop();
