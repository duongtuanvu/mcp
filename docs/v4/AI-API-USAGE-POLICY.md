# AI API Usage & Cost Control Policy (LinSuMi V4)

Applies to **Cursor**, **Codex SDK**, **CLI**, **test runners**, **scripts**, and any agent working in `duongtuanvu/mcp` (including branch `v4`).

## Rule 1 — Avoid unnecessary API usage

- Do **not** use `OPENAI_API_KEY`, `CODEX_API_KEY`, or any paid LLM API unless truly required.
- Prefer **static analysis**, **unit tests**, **mocks**, **local tests**, and **direct HTTP/MCP** probes.
- Do not call a model to verify what code or deterministic tests can prove.
- Do not automatically re-run AI benchmarks or POC suites.
- Do not use AI APIs in normal CI pipelines.

## Rule 2 — Model restriction

When an OpenAI API call is unavoidable, use **only**:

- **`gpt-5.6-terra`**

Do not switch models (cheaper, default, or “better”) without explicit user approval. If the model is unavailable, **stop and report** — **no automatic fallback**.

## Rule 3 — Product Chat versus developer spikes

A signed-in user who selects their PC and sends a prompt authorizes that Chat or Resume job. The product runner starts Codex SDK immediately. It does **not** ask for a budget confirmation, a token or USD cap, or an approval id before consuming the API.

Developer and coding-agent work is different. Before **each** paid test or spike (`npm run p0:ai` and any script that calls the API outside a user Chat job), the agent must:

1. Explain the purpose of the run.
2. Explain why mocks or non-API methods are insufficient.
3. State the model (`gpt-5.6-terra`).
4. State limits: max input/output tokens, duration, and number of API calls/turns.
5. Give a **maximum estimated USD** cost.
6. **Ask the user and wait for clear confirmation.**

An API key in `.env` is **not** permission for a coding agent or script to spend. Spike approval applies only to that run, model, and budget — not to later runs, and not to product Chat.

## Rule 4 — Usage tracking, not a Chat budget gate

Product Chat and Resume must not construct `ApiBudgetTracker` or refuse to start because a budget approval is missing. `ApiBudgetTracker` remains the gate for developer spikes only.

On each Codex SDK `turn.completed`, accumulate only the counts the SDK actually reported: `input_tokens`, `output_tokens`, and `cached_input_tokens`. A missing field stays absent. Do not store a fake `0`. Persist the snapshot in the local job store before the job finishes, including when a later error fails the job. The PC Agent sends that snapshot on both success and failure. Cloudflare stores it in `ai_jobs.usage_json`. The Log tab shows `—` when a count was not reported.

Spike runners still **must refuse** to start without a valid, user-approved budget and must stop when those spike limits are hit.

## Rule 5 — No hidden API usage

- No automatic API retries on errors.
- No automatic model fallback.
- No silent benchmarks.
- No API usage on app startup.
- No token-heavy tests in pre-commit, build, CI, or startup.
- Never log API keys, bearer tokens, or secrets.
- Do not use the user’s API key to “self-verify” code changes without approval.

## Implementation (V4)

- Product Chat/Resume: `extensions/ai-runner-v4/lib/usage-tracker.mjs` records SDK token counts. No budget approval id.
- Phase 0: `npm run p0` runs **free** tests only; `npm run p0:ai` runs **paid** tests with `LINSUMI_P0_AI_APPROVAL` and `extensions/ai-runner-v4/lib/api-budget.mjs`.
- MCP tool exposure: production Gateway auto-discovery; optional developer allowlists via `extensions/ai-runner-v4/lib/mcp-tool-filter-proxy.mjs` (Codex SDK does not expose server-side tool filtering in 0.164.0).
- Pricing: `extensions/ai-runner-v4/lib/api-pricing.json` — update when OpenAI publishes rates; paid runs fail if pricing is missing or unconfirmed.

The production Anthropic runtime and its offline-only implementation tests are described in [DUAL-RUNTIME-IMPLEMENTATION.md](DUAL-RUNTIME-IMPLEMENTATION.md). Historical paid spike rules remain in effect; no live calls were authorized for this refactor.
