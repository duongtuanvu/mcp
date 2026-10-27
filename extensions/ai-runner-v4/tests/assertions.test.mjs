import assert from 'node:assert/strict';
import { completedMcpCalls } from '../spikes/lib/mcp-assert.mjs';

for (const message of ['Unknown tool: desktop__Health', 'CDP_ATTACH_PENDING']) {
  const log = { mcpToolCalls: [{ tool: 'browser__Open', status: 'completed', result: { content: [{ type: 'text', text: message }] } }] };
  assert.equal(completedMcpCalls(log).length, 0, message);
}
assert.equal(completedMcpCalls({ mcpToolCalls: [{ tool: 'gateway_status', status: 'completed', result: { content: [{ type: 'text', text: 'ready' }] } }] }).length, 1);
console.log(JSON.stringify({ ok: true, suite: 'assertions' }));
