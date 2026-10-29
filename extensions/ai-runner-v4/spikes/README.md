# LinSuMi V4 — Codex SDK Phase 0 spike

Isolated Node 20+ POC: `@openai/codex-sdk@0.164.0` + loopback MCP Gateway (Bearer auth, Streamable HTTP).

**Policy:** [docs/v4/AI-API-USAGE-POLICY.md](../../../docs/v4/AI-API-USAGE-POLICY.md) — `npm run p0` does **not** call OpenAI.

## Layout

- `lib/` — gateway discovery, Codex client wiring, **MCP tool filter proxy**, direct MCP helpers, optional POC gateway on port **8392**
- `cli/prompt.mjs` — one-shot Codex prompt (uses API key — manual only)
- `tests/run-p0-free.mjs` — free Phase 0 suite → `p0-free-latest.json`
- `tests/run-p0-ai.mjs` — paid Codex tests (approval + budget required)
- `tests/run-p0.mjs` — alias to free suite

## Environment

| Variable | Purpose |
|----------|---------|
| `CODEX_API_KEY` or `OPENAI_API_KEY` | Codex model auth (never logged) |
| `CODEX_MODEL` | Model id (default **`gpt-5.6-terra`**) |
| `LINSUMI_MCP_ROOT` | Install root for production gateway token (default probes `D:\mcp`) |
| `LINSUMI_CODEX_HOME` | Isolated Codex home (default `C:\LinSuMi-Test\codex-home-v4-poc`) |
| `LINSUMI_CODEX_WORKSPACE` | Agent workspace (default `C:\LinSuMi-Test\codex-poc-workspace`) |

Copy `.env.example` to `.env` locally; `npm run p0` / `npm run cli` load it automatically. Do not commit secrets.

## Commands

```powershell
cd extensions\ai-runner-v4\spikes
npm install
npm run p0
npm run test:budget
# Paid Codex path (user approval required):
# $env:LINSUMI_API_PRICING_VERIFIED="1"
# $env:LINSUMI_P0_AI_APPROVAL='{"purpose":"p0-ai-retest","model":"gpt-5.6-terra","budget":{"maxInputTokens":120000,"maxOutputTokens":8000,"maxUsd":2,"maxApiCalls":12,"maxDurationMs":900000}}'
# npm run p0:ai
npm run cli -- "List MCP tools and read one file under the workspace"
```

**Note:** If production gateway on `8386` rejects the on-disk install token, the POC starts or reuses an **isolated** gateway on **8392** from this repo checkout (`MCP_GATEWAY_TEST_MODE=1`). Requires `npm install` in `mcp-local/` and `mcp-aggregator/` (browser tools need `playwright-core`).

### Token optimization

Codex SDK 0.164.0 does not support server-side MCP tool filtering. Each paid turn uses a **loopback MCP filter proxy** (`lib/mcp-tool-filter-proxy.mjs`) with a **per-test allowlist** (`lib/tool-profiles.mjs`) so the model sees ~4–12 tools instead of ~49, and **fresh threads per test** to avoid context bloat. Usage is tracked per turn in `lib/api-budget.mjs`.

## Sandbox defaults (Codex threads)

- `model`: `gpt-5.6-terra` unless `CODEX_MODEL` is set
- `sandboxMode`: `danger-full-access` (V4 full-access testing; Windows account permissions still apply)
- `approvalPolicy`: `never` (MCP pre-approved via `default_tools_approval_mode: approve` on `linsumi_local`)
- `webSearchMode`: `disabled`
- MCP token via `LINSUMI_MCP_GATEWAY_BEARER` env (not inline in config)
