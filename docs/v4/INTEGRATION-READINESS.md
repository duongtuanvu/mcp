# LinSuMi V4 — Integration readiness

Date: 2026-10-28. Branch `v4`; implementation commits `bf91366b58e3b5015953ab3e2bf69287009b7b41`, `bbfb4e0`.

## Decision

**Free local E2E PASS. Real Codex E2E NOT_TESTED. Staging deployment NOT_TESTED. Production release BLOCKED.** The free path uses MockCodexProvider only for model turns; the Dashboard, Worker route, D1 adapter, signed PC Agent, Local Runner and LinSuMi MCP Gateway/Aggregator/Local tool are real implementations. The browser and Gateway run in isolated local test modes. No OpenAI API request was made.

```text
Dashboard login / PC select / prompt
  → local HTTP Worker + SQLite D1 adapter
  → device-signed claim + lease
  → PC Agent → Local Runner → MockCodexProvider
  → real Gateway → Aggregator → Local MCP folder_list
  → durable events + result → Worker/D1
  → Dashboard status/timeline/result (including refresh)
```

## What the free tests prove

| Result | Scenario | Evidence |
|---|---|---|
| PASS | Browser login, PC selection, prompt, real MCP call, result, timeline, refresh | `cloud-monitor/test/ai-browser-e2e.mjs`; `npm run test:ai-ui`; `realMcpCalls=1`. |
| PASS | Cross-user and cross-PC isolation, signed claim and replay rejection | `cloud-monitor/test/ai-full-e2e.test.mjs`; `npm test`. |
| PASS | Dashboard cancel while running, across heartbeat outage, and after local completion | `ai-full-e2e.test.mjs`; both cloud and local cancellation states asserted where applicable. |
| PASS | Resume same thread with review approval; failed turn does not silently complete | `ai-full-e2e.test.mjs` and `job-lifecycle.test.mjs`; mock provider refuses `startThread` on resume. |
| PASS | Session expiration, reconnect, duplicate claim, expired lease, crash recovery, event dedupe/ordering | `ai-full-e2e.test.mjs`; stale complete rejected, unknown execution becomes `needs_review`. |
| PASS | Event send failure cannot discard final result; events survive crash past execution lease | `ai-full-e2e.test.mjs`; delivery-only lease uploads stored events without restarting work. |
| PASS | Unknown tool and `CDP_ATTACH_PENDING` cannot pass tool assertion | `tests/assertions.test.mjs`, runner regression and P0 assertion code. |
| PASS | V4 Windows ZIP extraction and mock-mode supervisor behavior | `packaging/test-v4.ps1`; exact ZIP hash in `STATUS.md`. |

The Node D1 adapter uses SQLite with the repository migration and invokes the actual Worker `fetch` handler. It is not the Cloudflare deployment runtime. The browser test launches disposable headless Chrome and never attaches to a personal profile. The MCP call is a read-only `folder_list`; Desktop/Browser GUI and Excel tools were not revalidated.

## Root causes and fixes

1. **Cancel ignored:** PC Agent discarded heartbeat `cancelRequested`; runner state writes could race. The agent now aborts through `cancelJob`, serializes local writes and reports `cancelled`. Worker conditional completion checks both lease and cancel flag.
2. **Resume invalid:** `failed → queued` and `needs_review → queued` were missing, and the prior test accepted response text without proving thread reuse. Transitions and regression checks now require the same thread ID; a continuation prompt avoids repeating completed side effects. Real-mode budget approval is bound to the job ID and cumulative usage.
3. **Duplicate execution:** Worker requeued stale leases; completion/failure lacked lease compare-and-set, and local locks were removed by age. Expired execution now enters review, all agent mutations verify lease/owner, and lock cleanup verifies PID ownership.
4. **Session expiration:** cached device session was never refreshed. Transport checks expiry and retries once only after a rejected invalid session; credentials remain local and token is never logged.
5. **Events:** in-memory PC buffer lost progress on crash and blocked final result on send failure. Local JSONL plus durable acknowledgement, Worker source sequence/dedupe and a terminal delivery-only lease provide retry without replaying side effects. Dashboard accumulates events by sequence across polls and restores after refresh.
6. **Packaging:** V4 startup was opt-in detached spawn with no process ownership; existing source ZIP omitted SDK/CLI runtime. The new supervisor owns a PID lock, restarts unhealthy children, and the V4 package includes the pinned SDK/CLI. Full base installer acceptance remains pending.

## Release gates

- **BLOCKED:** full installer EXE and clean Windows login/reboot/upgrade. Inno Setup 6 was not installed here; isolated ZIP mock setup passed. A dedicated staging provisioner/Monitor is required for full setup, and V2's fixed `linhsumi.io.vn` provision hostname needs staging alignment.
- **NOT_TESTED:** live Cloudflare Worker/D1 migration and staging phone flow. Production D1 and credentials were not changed.
- **NOT_TESTED:** paid `gpt-5.6-terra` Codex turn, real cancel/resume, budget usage and full tool execution. A project key is not spend authorization. See [API usage policy](AI-API-USAGE-POLICY.md).
- **FAIL in broader legacy installer suite:** three unrelated Windows test harness failures are recorded in [STATUS.md](STATUS.md); they are not represented as V4 PASS.

Commands and the complete Windows evidence are in [STATUS.md](STATUS.md); implementation state is tracked in [CHECKLIST.md](CHECKLIST.md).
