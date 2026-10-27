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

## Rule 3 — Explicit user approval

Before **each** paid test run, the agent must:

1. Explain the purpose of the run.
2. Explain why mocks or non-API methods are insufficient.
3. State the model (`gpt-5.6-terra`).
4. State limits: max input/output tokens, duration, and number of API calls/turns.
5. Give a **maximum estimated USD** cost.
6. **Ask the user and wait for clear confirmation.**

An API key in `.env` is **not** permission to spend. Approval applies only to that run, model, and budget — not to later runs.

Scripts must not auto-call the API because a key is present.

## Rule 4 — Mandatory budget

Every API run requires an approved budget:

| Field | Required |
|--------|----------|
| Maximum input tokens | Yes |
| Maximum output tokens | Yes |
| Maximum estimated USD | Yes |
| Maximum API calls / turns | Yes |
| Maximum execution duration | Yes |

Runners **must refuse** to start without a valid, user-approved budget. Track usage before/after each call; **stop** when limits are hit. Do not describe soft estimates as hard caps if the SDK cannot enforce them — enforce limits in the **runner** and abort.

## Rule 5 — No hidden API usage

- No automatic API retries on errors.
- No automatic model fallback.
- No silent benchmarks.
- No API usage on app startup.
- No token-heavy tests in pre-commit, build, CI, or startup.
- Never log API keys, bearer tokens, or secrets.
- Do not use the user’s API key to “self-verify” code changes without approval.

## Implementation (V4)

- Phase 0: `npm run p0` runs **free** tests only; `npm run p0:ai` runs **paid** tests with `LINSUMI_P0_AI_APPROVAL` and `extensions/ai-runner-v4/lib/api-budget.mjs`.
- MCP tool exposure: **per-job allowlists** via `extensions/ai-runner-v4/spikes/lib/mcp-tool-filter-proxy.mjs` (Codex SDK does not expose server-side tool filtering in 0.164.0).
- Pricing: `extensions/ai-runner-v4/lib/api-pricing.json` — update when OpenAI publishes rates; paid runs fail if pricing is missing or unconfirmed.
