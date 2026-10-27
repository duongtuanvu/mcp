# LinSuMi V4 — Status and Decision Log

Date: 2026-10-27. Status: **P0 security fixes + Phase 1 local runner (MVP)**.

## Latest delivery (branch `v4`)

| Area | Status |
|------|--------|
| **P0-FIX-01** MCP filter proxy | **Fixed** — allowlist before upstream `tools/call`; proxy auth token; batch rejected; tests in `extensions/ai-runner-v4/tests/mcp-tool-filter-proxy.test.mjs` |
| **P0-FIX-02** API budget | **Enhanced** — preflight `reserveForTurn`, `consumeCodexStreamWithBudget`, approval expiry, resume guards; tests in `tests/api-budget.test.mjs` |
| **P1** Local runner | **MVP** — `JobStore`, `LocalJobRunner`, `CodexProvider`, `MockCodexProvider`, CLI `cli/runner.mjs` |
| Free tests | `cd extensions/ai-runner-v4 && npm test` — **PASS** (proxy, budget, job lifecycle) |
| Free P0 gateway | `cd spikes && npm run p0:free` — direct MCP **PASS**; sandbox outside-write probes **FAIL** on this PC (MCP layer permissive); Codex paid tests **BLOCKED** by policy |
| Real Codex E2E | **PENDING USER APPROVAL** (not run in this delivery) |

## Runtime architecture (implemented)

```text
CLI runner → LocalJobRunner → CodexProvider (or Mock) → MCP filter proxy → Gateway (discovered port/token)
          → job.json + events.jsonl under LINSUMI_RUNNER_DATA_DIR
```

Model: **`gpt-5.6-terra` only** (enforced in `codex-runtime` / approval parser).

## Known limits

- Budget: enforced at **Codex turn** boundaries; no SDK hook for intra-turn model hops (`BUDGET_ENFORCEMENT_NOTE` in `api-budget.mjs`).
- USD cap requires verified `api-pricing.json` + `LINSUMI_API_PRICING_VERIFIED=1`.
- Desktop/browser still depend on hybrid GUI + consent (unchanged from Phase 0).
- Cloudflare / Dashboard job API: **not in Phase 1**.

## Commands

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4
npm test
npm run runner -- run "task" --mock
```

Paid: `spikes/npm run p0:ai` with `LINSUMI_P0_AI_APPROVAL` JSON only after explicit user approval.
