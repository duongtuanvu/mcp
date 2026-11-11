import { classifyClaudeError } from './claude-errors.mjs';
import { redactSecrets } from './sanitize.mjs';

const count = n => Number.isSafeInteger(n) && n >= 0;

function extractClaudeToolError(content, structured) {
  const parts = Array.isArray(content)
    ? content.map(x => (typeof x?.text === 'string' ? x.text : '')).filter(Boolean).join('\n')
    : typeof content === 'string' ? content : '';
  const raw = redactSecrets(parts || (typeof structured === 'string' ? structured : JSON.stringify(structured || ''))).trim();
  const exitMatch = raw.match(/exited with code (\d+)|exit code[:\s]+(\d+)/i);
  const exitCode = exitMatch ? Number(exitMatch[1] ?? exitMatch[2]) : (Number.isInteger(structured?.exitCode) ? structured.exitCode : null);
  return {
    code: 'CLAUDE_TOOL_FAILED',
    message: 'CLAUDE_TOOL_FAILED',
    exitCode,
    detail: raw ? raw.slice(0, 400) : null,
  };
}

// Anthropic's input_tokens excludes cache reads/writes. LinSuMi's input_tokens
// is total input; cached_input_tokens is its cache-read subset, as with Codex.
export function claudeUsage(raw, camelCase = false) {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw[camelCase ? 'inputTokens' : 'input_tokens'];
  const output = raw[camelCase ? 'outputTokens' : 'output_tokens'];
  const read = raw[camelCase ? 'cacheReadInputTokens' : 'cache_read_input_tokens'];
  const write = raw[camelCase ? 'cacheCreationInputTokens' : 'cache_creation_input_tokens'];
  const usage = {};
  if (count(input)) usage.input_tokens = input + (count(read) ? read : 0) + (count(write) ? write : 0);
  if (count(output)) usage.output_tokens = output;
  if (count(read)) usage.cached_input_tokens = read;
  return Object.keys(usage).length ? usage : null;
}

export function claudeModelTotals(models) {
  if (!models || !Object.keys(models).length) return null;
  const totals = {};
  for (const raw of Object.values(models)) {
    const usage = claudeUsage(raw, true);
    for (const [field, value] of Object.entries(usage || {})) totals[field] = (totals[field] || 0) + value;
  }
  return Object.keys(totals).length ? totals : null;
}

export function usageDifference(latest, baseline) {
  if (!latest) return null;
  const delta = {};
  for (const [key, value] of Object.entries(latest)) {
    if (baseline && !count(baseline[key])) continue; // cannot infer a missing baseline
    if (value < (baseline?.[key] || 0)) return null; // reset / incompatible transcript
    delta[key] = value - (baseline?.[key] || 0);
  }
  return Object.keys(delta).length ? delta : null;
}

// This adapter consumes Claude wire messages and emits LinSuMi semantic events.
// It never fabricates Codex thread/turn events. Only MCP tool records share the
// existing internal tool shape used by tracing and CDP verification.
export class ClaudeEventAdapter {
  constructor() {
    this.sessionId = null;
    this.calls = new Map();
    this.completedCalls = new Set();
    this.messages = new Set();
    this.assistantUsage = new Map();
    this.result = null;
    this.finalResponse = '';
    this.failure = null;
    this.mcpToolCalls = [];
  }

  accept(message) {
    const events = [];
    if (message.type === 'system' && message.subtype === 'init') {
      if (typeof message.session_id === 'string' && message.session_id) {
        this.sessionId = message.session_id;
        events.push({ type: 'session.started', sessionId: this.sessionId });
      }
    } else if (message.type === 'stream_event' && !message.parent_tool_use_id) {
      const delta = message.event?.delta;
      if (delta?.type === 'text_delta' && typeof delta.text === 'string')
        events.push({ type: 'assistant.delta', text: delta.text });
    } else if (message.type === 'assistant') {
      if (message.error) this.failure = classifyClaudeError(message.error);
      const id = message.message?.id || message.uuid;
      if (!message.parent_tool_use_id && id && message.message?.usage)
        this.assistantUsage.set(id, claudeUsage(message.message.usage));
      for (const block of message.message?.content || []) {
        if (block.type === 'text' && !message.parent_tool_use_id) {
          const key = `${id}:${block.text}`;
          if (this.messages.has(key)) continue;
          this.messages.add(key);
          this.finalResponse = block.text;
          events.push({ type: 'assistant.message', text: block.text });
        } else if (block.type === 'tool_use' && block.id && !this.calls.has(block.id)) {
          const remote = block.name?.startsWith('mcp__linsumi_local__');
          const item = { id: block.id, type: remote ? 'mcp_tool_call' : 'native_tool_call',
            server: remote ? 'linsumi_local' : null,
            tool: remote ? block.name.slice('mcp__linsumi_local__'.length) : block.name,
            arguments: block.input, status: 'in_progress' };
          this.calls.set(block.id, item);
          events.push({ type: 'tool.started', item });
        }
      }
    } else if (message.type === 'user') {
      for (const block of Array.isArray(message.message?.content) ? message.message.content : []) {
        const call = this.calls.get(block.tool_use_id);
        if (block.type !== 'tool_result' || !call || this.completedCalls.has(block.tool_use_id)) continue;
        this.completedCalls.add(block.tool_use_id);
        const content = typeof block.content === 'string' ? [{ type: 'text', text: block.content }] : block.content;
        const item = { ...call, status: block.is_error ? 'failed' : 'completed',
          error: block.is_error ? extractClaudeToolError(content, message.tool_use_result) : null,
          result: { content: content || [], structuredContent: message.tool_use_result ?? null } };
        if (call.type === 'mcp_tool_call') this.mcpToolCalls.push(item);
        events.push({ type: 'tool.completed', item });
      }
    } else if (message.type === 'result') {
      this.result = message;
      if (message.subtype !== 'success' || message.is_error)
        this.failure = classifyClaudeError((message.errors || []).join(' ') || message.result || message.subtype);
      if (message.permission_denials?.length) this.failure = classifyClaudeError({ code: 'CLAUDE_PERMISSION_REQUIRED' });
      if (typeof message.result === 'string' && !message.is_error) this.finalResponse = message.result;
    }
    return events;
  }

  get pendingTools() { return this.calls.size - this.completedCalls.size; }
  get partialUsage() {
    const total = {};
    for (const usage of this.assistantUsage.values())
      for (const [key, value] of Object.entries(usage || {})) total[key] = (total[key] || 0) + value;
    return Object.keys(total).length ? total : null;
  }
}
