# LinSuMi V4 — Full Integration Readiness Report

Date: 2026-10-28. Branch: `v4`. Commit: **`a6188df`** (`feat(v4): P2 cloud jobs API, P3 dashboard chat and PC agent, P6 startup hook`).

## Summary

| Phase | Status | Free tests |
|-------|--------|------------|
| P0 | Security fixes shipped | Proxy + budget PASS |
| P1 | Local runner MVP | Job lifecycle PASS |
| P2 | D1 + Worker Jobs API | `cloud-monitor/test/ai-jobs-flow.test.mjs` PASS |
| P3 | Dashboard AI Chat + PC agent client | UI + `pc-agent.mjs` (mock Codex) |
| P6 | Startup hook (opt-in) | `LINSUMI_V4_AGENT=1` + `v4-pc-agent.mjs` |
| Real Codex E2E | **NOT RUN** | Pending user approval |

**Not production-ready** until real Codex E2E, staging deploy verification, and security review.

## End-to-end flow (implemented)

```text
Dashboard POST /api/ai/jobs
  → D1 ai_jobs (queued)
  → PC pc-agent.mjs (outbound HTTPS, device-signed)
  → POST /api/ai/agent/claim
  → LocalJobRunner (+ MockCodex or Codex w/ approval)
  → POST /api/ai/agent/events | complete | fail
  → Dashboard polls GET .../events
```

## Key paths

| Component | Path |
|-----------|------|
| D1 migration | `cloud-monitor/migration-ai-jobs.sql` |
| Worker routes | `cloud-monitor/src/ai-jobs-api.mjs` |
| Dashboard UI | `cloud-monitor/public/index.html`, `app.js` |
| PC client | `extensions/ai-runner-v4/client/pc-agent.mjs` |
| Local runner | `extensions/ai-runner-v4/lib/job-runner.mjs` |
| P6 hook | `extensions/hybrid/v4-pc-agent.mjs`, `user-startup.mjs` |

## P1 fixes in this delivery

- Codex **resume** uses `resumeThread` when `resumeRequested`.
- **completed** blocked when `turnFailed` or incomplete turn.
- **Stale run lock** cleanup on acquire.

## Free test verification (2026-10-28)

| Suite | Result |
|-------|--------|
| `extensions/ai-runner-v4` `npm test` | PASS |
| `cloud-monitor/test/ai-jobs-flow.test.mjs` | PASS |

## Known gaps

- Dashboard **approval** buttons not wired (API exists; agent rarely creates `ai_job_approvals` yet).
- USD/token budget still turn-boundary (SDK 0.164.0).
- Full PC↔Cloud loop E2E with **MockCodex** on a live staging Worker not automated in CI yet.
- Installer does not bundle Codex CLI binary — staging packaging doc only.
- Production D1 migration **not applied** (by policy).
- P4/P5 not implemented; reuse V2 MCP + Codex tools.

## Real Codex E2E

**PENDING USER APPROVAL** — model `gpt-5.6-terra` only, explicit budget JSON per `AI-API-USAGE-POLICY.md`.

## Commands (free)

```powershell
cd extensions\ai-runner-v4
npm test

cd cloud-monitor
node --test test/ai-jobs-flow.test.mjs

# Optional mock PC agent (requires device.json + LINSUMI_MONITOR_URL)
set LINSUMI_V4_AGENT=1
set LINSUMI_RUNNER_MOCK_CODEX=1
node extensions\ai-runner-v4\client\pc-agent.mjs
```
