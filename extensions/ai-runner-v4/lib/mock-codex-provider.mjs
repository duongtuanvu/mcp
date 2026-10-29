import { randomUUID } from 'node:crypto';

export class MockCodexProvider {
  constructor(options = {}) {
    this.threads = new Map();
    this.failTurn = options.failTurn || false;
    this.failMessage = options.failMessage || 'MOCK_FAIL';
    this.usageBeforeFail = options.usageBeforeFail || null;
    this.delayMs = options.delayMs || 0;
    this.toolResult = options.toolResult || null;
    this.toolExecutor = options.toolExecutor || null;
    this.usagePerTurn = options.usagePerTurn || {
      input_tokens: 10,
      output_tokens: 5,
      cached_input_tokens: 0,
      cache_write_input_tokens: 0,
      reasoning_output_tokens: 0,
    };
  }

  startThread(options = {}) {
    const threadId = randomUUID();
    const record = { id: threadId, options, messages: [] };
    this.threads.set(threadId, record);
    return new MockThread(this, record);
  }

  resumeThread(threadId, options = {}) {
    let record = this.threads.get(threadId);
    if (!record) {
      record = { id: threadId, options, messages: [] };
      this.threads.set(threadId, record);
    }
    record.options = { ...record.options, ...options };
    return new MockThread(this, record);
  }
}

class MockThread {
  constructor(provider, record) {
    this.provider = provider;
    this.record = record;
  }

  get id() {
    return this.record.id;
  }

  async runStreamed(input, turnOptions = {}) {
    const events = this._events(input, turnOptions);
    return { events };
  }

  async *_events(input, turnOptions) {
    if (this.provider.delayMs) {
      await new Promise((r) => setTimeout(r, this.provider.delayMs));
    }
    if (turnOptions.signal?.aborted) {
      yield { type: 'turn.failed', error: { message: 'ABORTED' } };
      return;
    }
    yield { type: 'thread.started', thread_id: this.record.id };
    yield { type: 'turn.started' };
    const result = this.provider.toolExecutor ? await this.provider.toolExecutor({input,options:this.record.options,signal:turnOptions.signal}) : this.provider.toolResult;
    yield {
      type: 'item.completed',
      item: { type: 'mcp_tool_call', server: 'linsumi_local', tool: this.provider.toolExecutor ? 'folder_list' : 'gateway_status', status: result?.isError ? 'failed' : 'completed', result },
    };
    yield {
      type: 'item.completed',
      item: { type: 'agent_message', text: typeof input === 'string' ? `MOCK:${input.slice(0, 80)}` : 'MOCK' },
    };
    if (this.provider.failTurn) {
      if (this.provider.usageBeforeFail) yield { type: 'turn.completed', usage: { ...this.provider.usageBeforeFail } };
      yield { type: 'turn.failed', error: { message: this.provider.failMessage } };
      return;
    }
    yield { type: 'turn.completed', usage: { ...this.provider.usagePerTurn } };
  }
}
