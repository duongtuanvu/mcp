import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Codex } from '@openai/codex-sdk';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE } from './runtime-paths.mjs';
import { gatewayMcpUrl, gatewayPortForRoot, readGatewayToken } from './gateway.mjs';
import { resolveLinsumiRoot } from './runtime-paths.mjs';
import { resolveAllowlist } from './tool-profiles.mjs';
import { startMcpToolFilterProxy } from './mcp-tool-filter-proxy.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';
import { defaultLinSuMiDataRoot, resolveInstallRoot, resolveInstallationPaths } from '../runtime/paths.mjs';
import { buildLinSuMiPythonEnv } from '../runtime/python-env.mjs';
import {
  applyResolvedAuth,
  createCodexSdkOptions,
  loadOpenAiAuth,
  preflightOpenAiAuth,
  resolveEndpoint,
  selectApiKey,
} from './openai-auth.mjs';

export const MCP_BEARER_ENV = 'LINSUMI_MCP_GATEWAY_BEARER';
/** Default Phase 0 model (GPT-5.6 Terra — balanced cost/intelligence). Override via CODEX_MODEL. */
export const DEFAULT_CODEX_MODEL = 'gpt-5.6-terra';

export function resolveCodexModel(preferred = null) {
  const m = String(preferred || process.env.CODEX_MODEL || DEFAULT_CODEX_MODEL).trim();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(m))throw Error('INVALID_CODEX_MODEL');
  return m;
}

export async function ensurePocLayout({
  codexHome = DEFAULT_CODEX_HOME,
  workspace = DEFAULT_WORKSPACE,
} = {}) {
  await fsp.mkdir(codexHome, { recursive: true });
  await fsp.mkdir(workspace, { recursive: true });
  await fsp.mkdir(path.join(workspace, 'agent-tests'), { recursive: true });
  return { codexHome, workspace };
}

export function resolveApiKey(env = process.env) {
  const selected = selectApiKey({ openai: env.OPENAI_API_KEY, codex: env.CODEX_API_KEY });
  return selected.ok ? selected.apiKey : null;
}

export async function buildCodexClient(options = {}) {
  const root = resolveLinsumiRoot();
  const remoteToolsEnabled=options.remoteToolsEnabled!==false;
  const upstreamPort = options.port ?? gatewayPortForRoot(root);
  let gatewayToken = options.gatewayToken;
  if (remoteToolsEnabled && !gatewayToken) {
    try {
      gatewayToken = await readGatewayToken(root);
    } catch {
      gatewayToken = null;
    }
  }
  if (remoteToolsEnabled && !gatewayToken) throw new Error('GATEWAY_TOKEN_UNAVAILABLE');
  const installRoot = options.installRoot ?? resolveLinsumiRoot();
  const { codexHome, workspace } = resolveInstallationPaths({ ...options, installRoot });
  await ensurePocLayout({ codexHome, workspace });
  if (options.provisionSkills !== false) {
    await provisionLinSuMiSkills({
      workspace,
      codexHome,
      dataRoot: options.dataRoot ?? defaultLinSuMiDataRoot(installRoot),
      force: Boolean(options.forceSkills),
      installRoot,
      allowMutate: options.allowMutate !== false,
    });
  }

  if(options.aiProvider&&options.aiProvider!=='openai')throw Error('CODEX_PROVIDER_UNSUPPORTED');
  const model=resolveCodexModel(options.model);
  const resolved = options.apiKey
    ? selectApiKey({ openai: options.apiKey })
    : (options.auth || await loadOpenAiAuth({ installRoot, env: options.env || process.env }));
  if (!options.apiKey && !options.auth && options.env == null) applyResolvedAuth(resolved, process.env);
  const preflight = preflightOpenAiAuth(resolved, options.apiKey ? {CODEX_MODEL:DEFAULT_CODEX_MODEL} : (options.env || process.env));
  if (!preflight.ok) throw Object.assign(new Error(preflight.code), preflight);
  // Member BYOK must never be sent to a custom endpoint configured for the app.
  const endpoint = resolveEndpoint(options.apiKey ? {} : (options.env || process.env));

  let filterProxy = null;
  let port = upstreamPort;
  let mcpUrl = gatewayMcpUrl(port);
  if (remoteToolsEnabled && options.toolProfile) {
    const allow = resolveAllowlist(options.toolProfile, options.extraTools || []);
    filterProxy = await startMcpToolFilterProxy({
      upstreamMcpUrl: gatewayMcpUrl(upstreamPort),
      upstreamToken: gatewayToken,
      allowToolNames: allow,
    });
    port = filterProxy.port;
    mcpUrl = filterProxy.mcpUrl;
  }

  const mcpBearer = remoteToolsEnabled ? (filterProxy ? filterProxy.clientToken : gatewayToken) : '';
  // OFF disables the remote MCP registration and its gateway dependency.
  // Native Codex file/terminal tools remain available (not an OS sandbox).

  const env = {
    ...buildLinSuMiPythonEnv({ installRoot, codexHome, baseEnv: process.env }),
    [MCP_BEARER_ENV]: mcpBearer,
  };
  if(options.apiKey)delete env.OPENAI_BASE_URL;
  await fsp.mkdir(env.TEMP, { recursive: true });

  const sdkOptions = createCodexSdkOptions({
    apiKey: resolved.apiKey,
    env,
    baseUrl: endpoint.explicit ? endpoint.apiBase : undefined,
    config: {
      model,
      approval_policy: 'never',
      mcp_servers: {
        linsumi_local: {
          url: mcpUrl,
          bearer_token_env_var: MCP_BEARER_ENV,
          enabled: remoteToolsEnabled,
          default_tools_approval_mode: 'approve',
        },
      },
    },
  });
  const CodexCtor = options.Codex || Codex;
  const codex = new CodexCtor(sdkOptions);

  return {
    codex,
    codexHome,
    workspace,
    port,
    upstreamPort,
    mcpUrl,
    hasApiKey: Boolean(resolved.apiKey),
    authSource: resolved.source || null,
    toolProfile: options.toolProfile || null,
    remoteToolsEnabled,
    toolAllowCount: filterProxy?.allowCount ?? null,
    async close() {
      if (filterProxy) await filterProxy.close();
    },
  };
}

export function defaultThreadOptions(workspace, extra = {}) {
  return {
    model: resolveCodexModel(),
    workingDirectory: workspace,
    skipGitRepoCheck: true,
    sandboxMode: 'danger-full-access',
    approvalPolicy: 'never',
    networkAccessEnabled: false,
    webSearchMode: 'disabled',
    ...extra,
  };
}

export async function collectStreamEvents(events) {
  const log = {
    threadId: null,
    mcpToolCalls: [],
    commandExecutions: [],
    agentMessages: [],
    errors: [],
    turnCompleted: false,
    turnFailed: null,
    finalResponse: '',
    usage: null,
  };

  for await (const event of events) {
    switch (event.type) {
      case 'thread.started':
        log.threadId = event.thread_id;
        break;
      case 'item.completed':
        if (event.item.type === 'mcp_tool_call') {
          log.mcpToolCalls.push({
            server: event.item.server,
            tool: event.item.tool,
            status: event.item.status,
            error: event.item.error?.message,
            result: event.item.result,
          });
        } else if (event.item.type === 'command_execution') {
          log.commandExecutions.push({
            command: event.item.command,
            exit_code: event.item.exit_code,
            status: event.item.status,
          });
        } else if (event.item.type === 'agent_message') {
          log.agentMessages.push(event.item.text.slice(0, 2000));
          log.finalResponse = event.item.text;
        } else if (event.item.type === 'error') {
          log.errors.push(event.item.message);
        }
        break;
      case 'turn.completed':
        log.turnCompleted = true;
        log.usage = event.usage;
        break;
      case 'turn.failed':
        log.turnFailed = event.error?.message || 'turn.failed';
        break;
      case 'error':
        log.errors.push(event.message);
        break;
      default:
        break;
    }
  }
  return log;
}

export async function runCodexTurn(codex, workspace, prompt, turnOptions = {}, threadExtra = {}) {
  const thread = codex.startThread(defaultThreadOptions(workspace, threadExtra));
  const { events } = await thread.runStreamed(prompt, turnOptions);
  const log = await collectStreamEvents(events);
  return { thread, log };
}
