import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { resolveInstallationPaths } from '../runtime/paths.mjs';
import { buildLinSuMiPythonEnv } from '../runtime/python-env.mjs';
import { gatewayMcpUrl } from './gateway.mjs';
import { claudeError, classifyClaudeError } from './claude-errors.mjs';
import { ClaudeEventAdapter, claudeModelTotals, claudeUsage, usageDifference } from './claude-events.mjs';

export const CLAUDE_SDK_VERSION = '0.3.316';
const require = createRequire(import.meta.url);
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NATIVE_TOOLS = ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash', 'PowerShell'];

export function resolveClaudeBinary(platform = process.platform, arch = process.arch) {
  try {
    return require.resolve(`@anthropic-ai/claude-agent-sdk-${platform}-${arch}/${platform === 'win32' ? 'claude.exe' : 'claude'}`);
  } catch { throw claudeError('CLAUDE_RUNTIME_MISSING'); }
}

// Key is owned by the PC's signed-in user environment, never a Cloudflare job,
// model-sync secret or personal-account OAuth login. No global env mutation.
export function loadAnthropicAuth(env = process.env) {
  const key = typeof env.ANTHROPIC_API_KEY === 'string' ? env.ANTHROPIC_API_KEY.trim() : '';
  if (!key || /^(?:test|placeholder|changeme|your[-_].*|sk-xxx+)$/i.test(key))
    throw claudeError('ANTHROPIC_API_KEY_MISSING');
  return key;
}

async function transcriptExists(configDir, id) {
  const projects = path.join(configDir, 'projects');
  for (const entry of await fs.readdir(projects, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const file = path.join(projects, entry.name, `${id}.jsonl`);
    const stat = await fs.lstat(file).catch(() => null);
    if (stat?.isFile() && !stat.isSymbolicLink() && stat.size > 0) return true;
  }
  return false;
}

async function readBinding(configDir, id) {
  if (!SESSION_ID.test(id)) throw claudeError('CLAUDE_RESUME_UNSAFE');
  try { return JSON.parse(await fs.readFile(path.join(configDir, 'linsumi-sessions', `${id}.json`), 'utf8')); }
  catch { throw claudeError('CLAUDE_RESUME_UNSAFE'); }
}
async function writeBinding(configDir, id, value) {
  if (!SESSION_ID.test(id)) throw claudeError('CLAUDE_SESSION_MISMATCH');
  const dir = path.join(configDir, 'linsumi-sessions');
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, `${id}.json`), temp = `${dest}.${randomUUID()}.tmp`;
  try { await fs.writeFile(temp, JSON.stringify(value), { mode: 0o600 }); await fs.rename(temp, dest); }
  finally { await fs.unlink(temp).catch(() => {}); }
}

export class ClaudeProvider {
  constructor(options = {}) { this.options = options; this.eventFormat = 'linsumi'; }

  preflight() { loadAnthropicAuth(this.options.env || process.env); }

  async createContext({ workspace, gatewayPort, gatewayToken, remoteToolsEnabled = true, model, installRoot, apiKey = null }) {
    if (!/^claude-[a-zA-Z0-9._:-]{1,121}$/.test(model || '')) throw claudeError('CLAUDE_MODEL_UNSUPPORTED');
    const sourceEnv = this.options.env || process.env;
    const key = apiKey ? loadAnthropicAuth({...sourceEnv,ANTHROPIC_API_KEY:apiKey}) : loadAnthropicAuth(sourceEnv);
    const paths = resolveInstallationPaths({ workspace, installRoot });
    const configDir = this.options.configDir || path.join(paths.installRoot, 'runtime', 'claude-home');
    const executable = (this.options.resolveBinary || resolveClaudeBinary)();
    await fs.access(executable).catch(() => { throw claudeError('CLAUDE_RUNTIME_MISSING'); });
    // Import is lazy: missing Claude dependencies/credentials cannot stop Codex.
    const sdk = this.options.sdk || await import('@anthropic-ai/claude-agent-sdk');
    if (typeof sdk.query !== 'function') throw claudeError('CLAUDE_RUNTIME_MISSING');
    if (remoteToolsEnabled && !gatewayToken) throw claudeError('CLAUDE_MCP_UNAVAILABLE');
    await fs.mkdir(configDir, { recursive: true });
    const pythonEnv = buildLinSuMiPythonEnv({ ...paths, baseEnv: sourceEnv });
    const env = Object.fromEntries(Object.keys(process.env).map(name => [name, undefined]));
    // Explicitly scoped subprocess environment, preserving platform TLS/proxy trust.
    for (const name of ['SystemRoot','WINDIR','COMSPEC','PATHEXT','USERPROFILE','LOCALAPPDATA','APPDATA','HOME',
      'HTTP_PROXY','HTTPS_PROXY','NO_PROXY','http_proxy','https_proxy','no_proxy','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE'])
      if (sourceEnv[name] !== undefined) env[name] = sourceEnv[name];
    Object.assign(env, pythonEnv, { CODEX_HOME: undefined, ANTHROPIC_API_KEY: key,
      CLAUDE_CONFIG_DIR: configDir, CLAUDE_CODE_USE_POWERSHELL_TOOL: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' });
    await fs.mkdir(env.TEMP, { recursive: true });
    const active = new Set();
    const mcpServers = remoteToolsEnabled ? { linsumi_local: {
      type: 'http', url: gatewayMcpUrl(gatewayPort), headers: { Authorization: `Bearer ${gatewayToken}` }, alwaysLoad: true,
    } } : {};
    const redact = value => {
      if (value === undefined) return value;
      let text = JSON.stringify(value);
      for (const secret of [key, gatewayToken].filter(Boolean))
        text = text.split(JSON.stringify(secret).slice(1,-1)).join('[REDACTED]');
      return JSON.parse(text);
    };
    return { workspace: paths.workspace, model, configDir, remoteToolsEnabled, sdk, active, redact,
      queryOptions: { model, cwd: paths.workspace, env, pathToClaudeCodeExecutable: executable,
        persistSession: true, includePartialMessages: true, verbatimPrompts: true,
        settingSources: [], strictMcpConfig: true, mcpServers,
        tools: NATIVE_TOOLS, permissionMode: 'default',
        allowedTools: remoteToolsEnabled ? ['mcp__linsumi_local__*'] : [],
        // Gateway tools retain their existing preview/execute/observation policy.
        // Native operations needing approval fail closed; never enable bypass.
        canUseTool: async () => ({ behavior: 'deny', message: 'CLAUDE_PERMISSION_REQUIRED: use the LinSuMi gateway approval flow.' }),
        systemPrompt: { type: 'preset', preset: 'claude_code', append:
          'You are the LinSuMi PC agent. Follow the supplied workflow exactly. Stop on failed or unverifiable steps. Never claim an action succeeded without tool evidence. Use the LinSuMi MCP gateway for PC actions that require approval.' },
      },
      async close() {
        try {
          for (const execution of active) { execution.controller.abort(); try { execution.query.close?.(); } catch {} }
        } finally {
          active.clear(); env.ANTHROPIC_API_KEY = undefined;
          if (mcpServers.linsumi_local) delete mcpServers.linsumi_local.headers;
        }
      },
    };
  }

  resumeThread(context, id) { return { id }; }

  async runTurn({ context, prompt, thread = null, signal, onEvent = async () => {} }) {
    const ctx = context, resumeId = thread?.id || null;
    let binding = null;
    if (resumeId) {
      binding = await readBinding(ctx.configDir, resumeId);
      if (binding.provider !== 'anthropic' || binding.model !== ctx.model || binding.workspace !== ctx.workspace)
        throw claudeError('CLAUDE_SESSION_MISMATCH');
      if (binding.unsafe || !await (this.options.sessionExists || transcriptExists)(ctx.configDir, resumeId))
        throw claudeError('CLAUDE_RESUME_UNSAFE');
    }
    const baseline = binding?.modelTotals || null;
    const controller = new AbortController();
    let query, execution, usageReported = false, permissionDenied = false;
    const adapter = new ClaudeEventAdapter();
    const cancel = () => { controller.abort(); query?.close?.(); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      if (signal?.aborted) throw claudeError('JOB_CANCELLED');
      // Mark before dispatch: a process crash must never silently replay a turn.
      if (binding) await writeBinding(ctx.configDir, resumeId, { ...binding, unsafe: true });
      query = ctx.sdk.query({ prompt, options: { ...ctx.queryOptions, abortController: controller,
        canUseTool: async (...args) => { permissionDenied = true; return ctx.queryOptions.canUseTool(...args); },
        ...(resumeId ? { resume: resumeId } : {}) } });
      execution = { controller, query }; ctx.active.add(execution);
      for await (const message of query) {
        if (signal?.aborted) throw claudeError('JOB_CANCELLED');
        if (message.session_id && resumeId && message.session_id !== resumeId) throw claudeError('CLAUDE_SESSION_MISMATCH');
        for (const event of adapter.accept(message)) {
          if (event.type === 'session.started') {
            if (!SESSION_ID.test(event.sessionId)) throw claudeError('CLAUDE_SESSION_MISMATCH');
            binding = { provider: 'anthropic', model: ctx.model, workspace: ctx.workspace, modelTotals: baseline, unsafe: true };
            await writeBinding(ctx.configDir, event.sessionId, binding);
            if (ctx.remoteToolsEnabled) {
              const servers = await query.mcpServerStatus();
              if (!servers.some(server => server.name === 'linsumi_local' && server.status === 'connected'))
                throw claudeError('CLAUDE_MCP_UNAVAILABLE');
            }
          }
          await onEvent(ctx.redact(event));
        }
      }
      if (signal?.aborted) throw claudeError('JOB_CANCELLED');
      const result = adapter.result;
      const totals = claudeModelTotals(result?.modelUsage);
      // modelUsage is cumulative INCLUDING resumed history in this SDK version.
      // Missing prior totals cannot be treated as zero; use real per-turn usage.
      const usage = totals && (!resumeId || baseline) ? usageDifference(totals, baseline) : claudeUsage(result?.usage);
      if (usage) { await onEvent({ type: 'usage.reported', usage }); usageReported = true; }
      if (result?.usage?.cache_creation_input_tokens !== undefined)
        await onEvent({ type: 'usage.detail', cacheCreationInputTokens: result.usage.cache_creation_input_tokens });
      if (adapter.sessionId && binding) await writeBinding(ctx.configDir, adapter.sessionId,
        { ...binding, modelTotals: totals, unsafe: !result || adapter.pendingTools > 0 });
      const failure = (permissionDenied ? claudeError('CLAUDE_PERMISSION_REQUIRED') : null) || adapter.failure || (!result || !adapter.sessionId || adapter.pendingTools ? claudeError('CLAUDE_TURN_INCOMPLETE') : null);
      return { thread: adapter.sessionId ? { id: adapter.sessionId } : null, threadId: adapter.sessionId,
        log: { finalResponse: ctx.redact(adapter.finalResponse), turnCompleted: Boolean(result), turnFailed: failure,
          mcpToolCalls: ctx.redact(adapter.mcpToolCalls), usage } };
    } catch (error) {
      // No automatic retry, new-session fallback, or original-prompt replay.
      throw signal?.aborted ? claudeError('JOB_CANCELLED') : classifyClaudeError(error);
    } finally {
      signal?.removeEventListener('abort', cancel);
      try {
        if (!usageReported && adapter.partialUsage) await onEvent({ type: 'usage.reported', usage: adapter.partialUsage });
      } finally {
        controller.abort();
        try { query?.close?.(); }
        finally { try { await query?.return?.(); } finally { if (execution) ctx.active.delete(execution); } }
      }
    }
  }
}
