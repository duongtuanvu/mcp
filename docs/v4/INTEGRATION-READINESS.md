# LinSuMi V4 — Integration readiness

Date: 2026-10-28. Branch `v4`; commits `bf91366`, `bbfb4e0`, `e494e1e` plus staging E2E harness (see [STATUS.md](STATUS.md)).

## Decision

**Free local E2E PASS. Free real Cloudflare staging E2E PASS (MockCodex). Real Codex E2E NOT_TESTED. Physical-phone staging NOT_TESTED. Production release BLOCKED.**

MockCodex replaces model turns only. Staging path uses real HTTPS Worker, real staging D1, real Dashboard, signed Windows PC Agent, Local Runner, and real LinSuMi MCP Gateway/Aggregator `folder_list` in isolated test mode (`MCP_GATEWAY_TEST_MODE`, not `D:\mcp` production).

```text
Dashboard (HTTPS staging workers.dev)
  → Cloudflare Worker STAGING + D1 STAGING
  → device-signed PC Agent (Windows)
  → Local AI Runner + MockCodexProvider
  → LinSuMi MCP Gateway (test port)
  → folder_list
  → events/result → D1 → Dashboard (refresh verified)
```

## What the free tests prove

| Result | Scenario | Evidence |
|---|---|---|
| PASS | Local browser login, PC select, prompt, real MCP, timeline, refresh | `npm run test:ai-ui` |
| PASS | Local security/recovery matrix | `npm test` / `ai-full-e2e.test.mjs` |
| PASS | Live staging Worker+D1, AI Jobs migration, deploy, HTTPS APIs | `npm run test:ai-staging`; Worker version `a4638323-e502-45e3-91da-1bdc134f8c11` |
| PASS | Staging Dashboard → signed Agent → MockCodex → real MCP → D1 → Dashboard | Same; sample job `1d9a4165-48a3-4034-a5ff-b0449831c3ff` |
| PASS | Staging cancel, resume+approval, lease expiry, replay, cross-user/PC deny | `test:ai-staging` security section |
| PASS | Staging desktop + mobile viewport Dashboard | `test:ai-staging`; disposable headless Chrome |
| NOT_TESTED | Physical phone on staging | Emulation only |
| NOT_TESTED | Paid Codex turn, real model cancel/resume/budget | [AI-API-USAGE-POLICY.md](AI-API-USAGE-POLICY.md) |
| PASS | Extracted V4 ZIP offline libraries + skills + doctor (Mock setup) | `packaging/test-v4.ps1`; SHA-256 `283add8d…` — [SKILL-LIBRARY-STABILIZATION-REPORT.md](SKILL-LIBRARY-STABILIZATION-REPORT.md) |
| PASS | Phase 7 auto-update + health (local Worker/D1) | `test/release-update-e2e.test.mjs` — [AUTO-UPDATE-HEALTH-REPORT.md](AUTO-UPDATE-HEALTH-REPORT.md) |
| NOT_TESTED | Staging Phase 7 rollout with live artifact URL | Apply `migration-release-health.sql` on staging D1 first |

Local D1 adapter and remote staging are both real code paths but different runtimes; staging PASS is not inferred from local PASS alone.

## Release gates

- **BLOCKED:** production deployment, full Inno/base installer, real Codex spend.
- **NOT_TESTED:** physical-phone staging, production D1 migration.
- Staging rollback: restore Monitor D1 from `cloud-monitor/.backups/staging-monitor-pre-ai-jobs-2026-10-28-0701.sql` via Wrangler import if needed; redeploy prior Worker version from Cloudflare dashboard if required.

Commands and evidence table: [STATUS.md](STATUS.md). Checklist: [CHECKLIST.md](CHECKLIST.md).
