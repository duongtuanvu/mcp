# LinSuMi V4 — Status and Decision Log

Date: 2026-10-27 (ICT). Status: **Phase 0 policy + runner refactor landed; free suite verifiable without API**.

## Git baseline

- Repository: `duongtuanvu/mcp`.
- Branch: `v4` (from `main@08b1196db430bcda7c78aa99ee7e67a062032b3a`).
- Latest Phase 0 fix commit: see `git log -1 --oneline` on branch `cursor/fix-phase0-token-budget-bde2` (merged to `v4` when PR lands).

## Phase 0 — token / cost / runner (2026-10-27)

| Item | Result |
|------|--------|
| AI API policy doc | [AI-API-USAGE-POLICY.md](./AI-API-USAGE-POLICY.md) + README links |
| Default `npm run p0` | **FREE only** (`tests/run-p0-free.mjs`) |
| Paid path | `npm run p0:ai` + `LINSUMI_P0_AI_APPROVAL` + pricing verified |
| Budget module | `extensions/ai-runner-v4/lib/api-budget.mjs` + `npm run test:budget` |
| MCP tool exposure | Filter proxy + per-test profiles (not full 49 tools per turn) |
| Gateway 8386 diagnostics | `lib/gateway-diagnostics.mjs` (HTTP/MCP, no AI) |
| Sandbox | Direct MCP/terminal deny tests + separate Codex read-only in paid suite |
| Prior retest usage | ~776k input tokens (Terra) — documented baseline in PHASE-0-POC.md |
| Paid Codex retest after fix | **NOT RUN** (requires user approval per policy) |

```powershell
cd extensions\ai-runner-v4\spikes
npm run p0
npm run test:budget
```

## Prior Phase 0 retest (Windows, with API key — historical)

| Item | Result |
|------|--------|
| Model | `gpt-5.6-terra` |
| A/B/E + F (Codex) | PASS (see `p0-retest-latest.json` on test PC) |
| C Desktop / D Browser | BLOCKED |
| Production **8386** token | 401 vs install token |

## Decision

- **Continue conditional GO → Phase 1** for file/terminal runner work.
- **Hold** desktop/browser acceptance and **any new paid POC** until user approves budget and C/D direct probes PASS on Windows.

## Next actions

1. User-approved `npm run p0:ai` on Windows to measure token reduction vs ~776k baseline.
2. Hybrid GUI: ensure `desktop__*` on agent `/tools` when user session logged in.
3. Chrome CDP consent workflow for `browser__Open`.
4. Ops: align production gateway token with **8386** listener or standardize dev on **8392**.
