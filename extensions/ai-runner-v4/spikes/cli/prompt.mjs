#!/usr/bin/env node
/** Simple CLI: stream Codex turn events and MCP tool calls (no credential logging). */
import { loadSpikeEnv } from '../lib/env.mjs';
import {
  buildCodexClient,
  collectStreamEvents,
  defaultThreadOptions,
  resolveCodexModel,
} from '../../lib/codex-runtime.mjs';

loadSpikeEnv();

const prompt = process.argv.slice(2).join(' ').trim();
if (!prompt) {
  console.error('Usage: node cli/prompt.mjs "<prompt>"');
  process.exit(2);
}

if (process.env.LINSUMI_CLI_AI_APPROVED !== '1') {
  console.error('BLOCKED: CLI uses paid OpenAI API. Set LINSUMI_CLI_AI_APPROVED=1 after explicit user approval (see docs/v4/AI-API-USAGE-POLICY.md).');
  process.exit(4);
}

const ctx = await buildCodexClient();
if (!ctx.hasApiKey) {
  console.error('BLOCKED: set CODEX_API_KEY or OPENAI_API_KEY for Codex (not logged).');
  process.exit(3);
}

console.log(JSON.stringify({
  codexHome: ctx.codexHome,
  workspace: ctx.workspace,
  mcpUrl: ctx.mcpUrl,
  model: resolveCodexModel(),
  sandbox: defaultThreadOptions(ctx.workspace).sandboxMode,
}, null, 2));

const thread = ctx.codex.startThread(defaultThreadOptions(ctx.workspace));
const { events } = await thread.runStreamed(prompt);
const log = await collectStreamEvents(events);
console.log(JSON.stringify({ threadId: thread.id || log.threadId, ...log }, null, 2));

if (log.turnFailed || log.errors.length) process.exit(1);
