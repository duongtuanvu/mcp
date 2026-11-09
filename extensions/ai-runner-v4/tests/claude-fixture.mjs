import { randomUUID } from 'node:crypto';

// No SDK subprocess, credential lookup, fetch, login or model request.
export function mockClaudeSdk(config = {}) {
  const calls = [], sessions = new Map();
  let closed = 0, cleaned = 0;
  const sdk = { query({ prompt, options }) {
    calls.push({ prompt, options });
    const id = config.wrongSession ? randomUUID() : options.resume || randomUUID();
    const turn = sessions.get(id) || 0;
    sessions.set(id, turn + 1);
    const messages = async function* () {
      try {
        if (config.initError) throw Error(config.initError);
        yield { type: 'system', subtype: 'init', session_id: id, model: options.model,
          mcp_servers: options.mcpServers.linsumi_local ? [{ name: 'linsumi_local', status: 'connected' }] : [] };
        if (config.onStart) await config.onStart({ prompt, options });
        yield { type: 'stream_event', session_id: id, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello ' } } };
        const tool = { type: 'tool_use', id: randomUUID(), name: 'mcp__linsumi_local__gateway_status', input: config.params || {} };
        const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 4, cache_creation_input_tokens: 2 };
        yield { type: 'assistant', session_id: id, uuid: randomUUID(), message: { id: randomUUID(),
          content: [...(options.mcpServers.linsumi_local ? [tool] : []), { type: 'text', text: 'Hello Claude' }], usage:config.noUsage?undefined:usage } };
        if (config.waitForCancel) await new Promise(resolve => {
          if (options.abortController.signal.aborted) resolve();
          else options.abortController.signal.addEventListener('abort', resolve, { once: true });
        });
        if (options.abortController.signal.aborted) throw Object.assign(Error('aborted'), { name: 'AbortError' });
        if (config.throwAfterAssistant) throw Error(config.throwAfterAssistant);
        if (options.mcpServers.linsumi_local && !config.pendingTool)
          yield { type: 'user', session_id: id, message: { content: [{ type: 'tool_result', tool_use_id: tool.id,
            content: config.toolText || 'gateway ready', is_error: config.toolError === true }] } };
        if (config.noResult) return;
        yield { type: 'result', session_id: id, subtype: config.fail ? 'error_during_execution' : 'success',
          is_error: Boolean(config.fail), errors: config.fail ? ['invalid_request'] : [], result: 'Hello Claude', usage:config.noUsage?undefined:usage,
          ...(config.noModelUsage ? {} : { modelUsage: { [options.model]: {
            inputTokens: 10 * (turn + 1), outputTokens: 5 * (turn + 1),
            cacheReadInputTokens: 4 * (turn + 1), cacheCreationInputTokens: 2 * (turn + 1),
          } } }), permission_denials: config.permissionDenied ? [{ tool_name: 'Write' }] : [] };
      } finally { cleaned++; }
    };
    const iterator = messages();
    iterator.close = () => { closed++; options.abortController.abort(); };
    iterator.mcpServerStatus = async () => [{ name: 'linsumi_local', status: config.mcpFailed ? 'failed' : 'connected' }];
    return iterator;
  } };
  return { sdk, calls, config, sessions, get closed() { return closed; }, get cleaned() { return cleaned; } };
}
