// Each Claude Agent SDK query() result reports only that call's tokens,
// including all subagents through modelUsage. Resume does not re-count earlier calls.
const number = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
export function modelUsageTotals(modelUsage) {
  if (!modelUsage || typeof modelUsage !== 'object') return null;
  const entries = Object.values(modelUsage);
  if (!entries.length) return null;
  return entries.reduce((out, item) => ({
    input_tokens: out.input_tokens + number(item?.inputTokens),
    output_tokens: out.output_tokens + number(item?.outputTokens),
    cached_input_tokens: out.cached_input_tokens + number(item?.cacheReadInputTokens),
    cache_creation_input_tokens: out.cache_creation_input_tokens + number(item?.cacheCreationInputTokens),
  }), { input_tokens: 0, output_tokens: 0, cached_input_tokens: 0, cache_creation_input_tokens: 0 });
}
export async function deltaAndRecordClaudeUsage({ modelUsage }) {
  return modelUsageTotals(modelUsage);
}
