// Separate Claude Agent SDK integration. Codex paths remain untouched.
import path from 'node:path';
import { loadAnthropicApiKey } from './anthropic-auth.mjs';
import { deltaAndRecordClaudeUsage } from './claude-usage.mjs';

export const CLAUDE_MODEL = 'claude-sonnet-5-5';
const SERVER = 'linsumi_local';
const PREFIX = 'mcp__' + SERVER + '__';
const BLOCKED_BUILTINS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep',
  'WebFetch', 'WebSearch', 'NotebookEdit', 'Task', 'Computer'];
const BROWSER_POLICY = [
  'LinSuMi browser policy: use the existing personal Chrome/Edge profile only. Never use an isolated or Playwright profile.',
  'Use LinSuMi Browser/Desktop MCP tools for browsing and desktop actions. CDP consent must be verified with the returned native UI action; never guess screen coordinates.',
  'If CDP_ALLOW_REQUIRED is returned, invoke desktop__Act with the exact expectedAction, retry the original browser tool once, then verify. Do not repeat a failing browser call indefinitely.'
].join(' ');

function safeMcpName(raw) {
  return typeof raw === 'string' && raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : null;
}
function isFailure(value) {
  return value?.is_error === true || value?.isError === true ||
    (typeof value?.content === 'string' && /^(error|failed):/i.test(value.content));
}
export class ClaudeProvider {
  constructor({ queryFn = null } = {}) { this.queryFn = queryFn; }

  async runTurn({ prompt, sessionId = null, workspace, gatewayPort, gatewayToken, installRoot, dataDir, signal, onEvent = async () => {} }) {
    const key = await loadAnthropicApiKey(installRoot);
    if (!gatewayToken) throw Error('GATEWAY_TOKEN_UNAVAILABLE');
    const query = this.queryFn || (await import('@anthropic-ai/claude-agent-sdk')).query;
    const controller = new AbortController();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', () => controller.abort(), { once: true });
    const env = { ...process.env, OPENAI_API_KEY: undefined, CODEX_API_KEY: undefined,
      ANTHROPIC_API_KEY: key, CLAUDE_AGENT_SDK_CLIENT_APP: 'LinSuMiV4' };
    const activeTools = new Map();
    const mcpToolCalls = [];
    let threadId = sessionId, finalResponse = '', turnCompleted = false, turnFailed = null;
    const stream = query({
      prompt: BROWSER_POLICY + '\n\nUser task:\n' + prompt,
      options: {
        model: CLAUDE_MODEL, cwd: path.resolve(workspace),
        resume: sessionId || undefined, abortController: controller,
        env, settingSources: ['project'], strictMcpConfig: true,
        mcpServers: { [SERVER]: { type: 'http',
          url: 'http://127.0.0.1:' + gatewayPort + '/mcp',
          headers: { Authorization: 'Bearer ' + gatewayToken } } },
        tools: ['Skill'],
        allowedTools: [PREFIX + '*', 'Skill'], disallowedTools: BLOCKED_BUILTINS,
        permissionMode: 'dontAsk',
        systemPrompt: { type: 'preset', preset: 'claude_code',
          append: 'Use only approved LinSuMi MCP tools for all host file, terminal, browser, and desktop interactions.' },
      }
    });
    try {
      for await (const message of stream) {
        if (controller.signal.aborted) throw Error('JOB_CANCELLED');
        if (message.session_id && !threadId) {
          threadId = message.session_id;
          await onEvent({ type: 'thread.started', thread_id: threadId });
        }
        if (message.type === 'assistant') {
          for (const block of message.message?.content || []) {
            if (block.type === 'tool_use') {
              const tool = safeMcpName(block.name);
              if (!tool) continue;
              const call = { server: SERVER, tool, status: 'in_progress',
                arguments: JSON.stringify(block.input || {}) };
              activeTools.set(block.id, call);
              await onEvent({ type: 'item.started', item: { type: 'mcp_tool_call', ...call } });
            } else if (block.type === 'text' && block.text) {
              finalResponse = block.text;
              await onEvent({ type: 'item.completed', item: { type: 'agent_message', text: block.text } });
            }
          }
        }
        if (message.type === 'user') {
          const blocks = Array.isArray(message.message?.content) ? message.message.content : [];
          for (const block of blocks) {
            if (block.type !== 'tool_result') continue;
            const call = activeTools.get(block.tool_use_id);
            if (!call) continue;
            const failed = isFailure(block);
            const complete = { ...call, status: failed ? 'failed' : 'completed',
              result: block.content, error: failed ? { message: 'MCP_TOOL_FAILED' } : null };
            mcpToolCalls.push(complete);
            activeTools.delete(block.tool_use_id);
            await onEvent({ type: 'item.completed', item: { type: 'mcp_tool_call', ...complete } });
          }
        }
        if (message.type === 'result') {
          threadId = message.session_id || threadId;
          turnCompleted = message.subtype === 'success' && !message.is_error;
          turnFailed = turnCompleted ? null : (message.errors?.join('; ') || message.subtype || 'CLAUDE_RESULT_FAILED');
          if (turnCompleted) finalResponse = message.result ?? finalResponse;
          const counts = await deltaAndRecordClaudeUsage({
            dataDir, sessionId: threadId, resumed: Boolean(sessionId), modelUsage: message.modelUsage
          });
          if (counts) await onEvent({ type: 'turn.completed', usage: counts });
          if (turnCompleted) await onEvent({ type: 'item.completed',
            item: { type: 'agent_message', text: finalResponse } });
        }
      }
    } finally { stream.close?.(); }
    return { threadId, log: { finalResponse, turnCompleted, turnFailed, mcpToolCalls } };
  }
}
