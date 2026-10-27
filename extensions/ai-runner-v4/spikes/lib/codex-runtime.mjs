import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Codex } from '@openai/codex-sdk';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE } from './paths.mjs';
import { gatewayMcpUrl, gatewayPortForRoot, readGatewayToken } from './gateway.mjs';
import { resolveLinsumiRoot } from './paths.mjs';

export const MCP_BEARER_ENV = 'LINSUMI_MCP_GATEWAY_BEARER';

export async function ensurePocLayout({
  codexHome = DEFAULT_CODEX_HOME,
  workspace = DEFAULT_WORKSPACE,
} = {}) {
  await fsp.mkdir(codexHome, { recursive: true });
  await fsp.mkdir(workspace, { recursive: true });
  await fsp.mkdir(path.join(workspace, 'agent-tests'), { recursive: true });
  return { codexHome, workspace };
}

export function resolveApiKey() {
  return process.env.CODEX_API_KEY || process.env.OPENAI_API_KEY || null;
}

export async function buildCodexClient(options = {}) {
  const root = resolveLinsumiRoot();
  const port = options.port ?? gatewayPortForRoot(root);
  const gatewayToken = options.gatewayToken ?? await readGatewayToken(root);
  const codexHome = options.codexHome ?? DEFAULT_CODEX_HOME;
  const workspace = options.workspace ?? DEFAULT_WORKSPACE;
  await ensurePocLayout({ codexHome, workspace });

  const apiKey = options.apiKey ?? resolveApiKey();
  const env = {
    SystemRoot: process.env.SystemRoot || 'C:\\Windows',
    SystemDrive: process.env.SystemDrive || 'C:',
    TEMP: process.env.TEMP || path.join(codexHome, 'tmp'),
    TMP: process.env.TMP || path.join(codexHome, 'tmp'),
    PATH: process.env.PATH || '',
    CODEX_HOME: codexHome,
    [MCP_BEARER_ENV]: gatewayToken,
  };
  await fsp.mkdir(env.TEMP, { recursive: true });

  const mcpUrl = gatewayMcpUrl(port);
  const codex = new Codex({
    apiKey: apiKey || undefined,
    env,
    config: {
      mcp_servers: {
        linsumi_local: {
          url: mcpUrl,
          bearer_token_env_var: MCP_BEARER_ENV,
          enabled: true,
        },
      },
    },
  });

  return {
    codex,
    codexHome,
    workspace,
    port,
    mcpUrl,
    hasApiKey: Boolean(apiKey),
  };
}

export function defaultThreadOptions(workspace) {
  return {
    workingDirectory: workspace,
    skipGitRepoCheck: true,
    sandboxMode: 'workspace-write',
    approvalPolicy: 'on-request',
    networkAccessEnabled: false,
    webSearchMode: 'disabled',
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

export async function runCodexTurn(codex, workspace, prompt, turnOptions = {}) {
  const thread = codex.startThread(defaultThreadOptions(workspace));
  const { events } = await thread.runStreamed(prompt, turnOptions);
  const log = await collectStreamEvents(events);
  return { thread, log };
}
