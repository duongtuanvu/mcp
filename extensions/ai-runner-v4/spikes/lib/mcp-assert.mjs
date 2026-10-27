export function completedMcpCalls(log, predicate = () => true) {
  const bad = /Unknown tool|CDP_ATTACH_PENDING/i;
  return (log?.mcpToolCalls || []).filter(
    (c) => c.status === 'completed' && !bad.test(JSON.stringify(c.error || c.result || '')) && predicate(c),
  );
}

export function hasCompletedMcp(log, predicate) {
  return completedMcpCalls(log, predicate).length > 0;
}

export function sumUsage(logs) {
  let input = 0;
  let output = 0;
  let cached = 0;
  let cacheWrite = 0;
  let reasoning = 0;
  for (const log of logs) {
    const u = log?.usage || log;
    if (!u) continue;
    input += u.input_tokens || 0;
    output += u.output_tokens || 0;
    cached += u.cached_input_tokens || 0;
    cacheWrite += u.cache_write_input_tokens || 0;
    reasoning += u.reasoning_output_tokens || 0;
  }
  return {
    input_tokens: input,
    output_tokens: output,
    cached_input_tokens: cached,
    cache_write_input_tokens: cacheWrite,
    reasoning_output_tokens: reasoning,
    non_cached_input_tokens: Math.max(0, input - cached - cacheWrite),
  };
}
