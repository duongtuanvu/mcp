# LinSuMi V4 — Status and Decision Log

Date: 2026-10-28. Status: **P2/P3/P6 integration MVP on branch `v4`** (free tests only). Latest commit: **`a6188df`**.

## Delivered

- **P2:** `migration-ai-jobs.sql`, `ai-jobs-api.mjs`, device agent auth — test `ai-jobs-flow.test.mjs` **PASS**.
- **P3:** Dashboard AI Chat UI, event polling, PC client `pc-agent.mjs` → `LocalJobRunner`.
- **P6:** Opt-in `LINSUMI_V4_AGENT=1` startup hook (`v4-pc-agent.mjs`).
- **P1 fixes:** resume thread, fail incomplete Codex turns, stale lock cleanup.

## Real Codex E2E

**NOT RUN — PENDING USER APPROVAL** (`gpt-5.6-terra`, budget per `AI-API-USAGE-POLICY.md`).

## Readiness

See **`docs/v4/INTEGRATION-READINESS.md`**. **Not production-ready.**

## Free verification

```powershell
cd extensions\ai-runner-v4 && npm test
cd cloud-monitor && node --test test/ai-jobs-flow.test.mjs
```
