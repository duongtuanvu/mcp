export function completedMcpCalls(log, predicate = () => true) {
  return (log?.mcpToolCalls || []).filter(
    (c) => c.status === 'completed' && predicate(c),
  );
}

export function hasCompletedMcp(log, predicate) {
  return completedMcpCalls(log, predicate).length > 0;
}

export function sumUsage(logs) {
  let input = 0;
  let output = 0;
  let cached = 0;
  for (const log of logs) {
    const u = log?.usage;
    if (!u) continue;
    input += u.input_tokens || 0;
    output += u.output_tokens || 0;
    cached += u.cached_input_tokens || 0;
  }
  return { input_tokens: input, output_tokens: output, cached_input_tokens: cached };
}
