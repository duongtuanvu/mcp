# Offline/mock validation results

Base: `41aec7e868902686f42e26ee271c6c68606f19d5`. Host: Node `24.22.1`, Linux. No live AI requests, Windows installer execution, service operations, provisioning, Cloudflare deploy or remote D1 migration were performed.

| Suite | Original checkout | Final source |
|---|---|---|
| Full runner | 58 PASS, 2 FAIL, 1 SKIP (61 total) | 74 PASS, 2 FAIL, 1 SKIP (77 total) |
| Full Cloud | 79 PASS, 14 FAIL, 1 CANCELLED, 1 SKIP (95 total) | 83 PASS, 13 FAIL, 1 CANCELLED, 1 SKIP (98 total) |
| New Claude adapter/routing tests | Not present | 14/14 PASS |
| New extracted Codex SDK regression | Not present | 2/2 PASS |
| New signed dual-runtime WebSocket E2E | Not present | 3/3 PASS |
| Packaging static tests | 3/3 PASS | 7/7 PASS |
| Frontend unit / TypeScript / Vite build | Not rerun in original checkout | PASS |
| Actual Windows-target SDK dependency artifact | Not present | PASS: versions, closure, both native PE binaries; no execution |

The runner's conditional Python-bundle test was not executable without a real Windows Python bundle; it remains a reported skip. Cloud's pre-existing conditional skip is retained. No test was edited to skip a failure. All wildcard suites were actually run with a 30-second per-test deadline so the known unresolved WebSocket Promise is reported instead of hanging the validation indefinitely.

## Commands

```sh
node --test --test-timeout=30000 extensions/ai-runner-v4/tests/*.test.mjs extensions/ai-runner-v4/runtime/tests/*.test.mjs extensions/ai-runner-v4/spikes/tests/api-budget.test.mjs
node --test --test-timeout=30000 cloud-monitor/test/*.test.mjs
node --test packaging/release-hygiene.test.mjs packaging/dual-runtime.test.mjs
npm run test:frontend --prefix cloud-monitor
node packaging/stage-v4-source.mjs
```

Additional validation used `validateStageImports` on both runner source (including PoC) and staged release source, `node --check` on changed JavaScript modules, and `git diff --check`. A separate npm prefix resolved the exact lock with `--os=win32 --cpu=x64 --include=optional --ignore-scripts`; `stageAiRuntimes` staged its entire Windows SDK closure and `validateAiRuntimeBundle` inspected real binary files and metadata. This is not a complete EXE build or Windows runtime test.

## Unchanged runner baseline failures

- `extensions/ai-runner-v4/spikes/tests/api-budget.test.mjs`
- `extensions/ai-runner-v4/tests/api-budget.test.mjs`

Both budget suites also failed in the original checkout. They still expect approval/model budget behavior the baseline implementation no longer enforces. No budget/security change was made to force a green result.

## Unchanged Cloud baseline failures / timeout

- Admin PC route and details enforce Admin authorization; users only see their own status
- CloudJobTransport uses signed WS ticket and never polls /claim while idle
- React handles all V4 views and old JS controller is not loaded
- a raw secret is not accepted as an error code and MCP 404 is not stored as OpenAI 401
- account signup/login/password/recovery run under the actual Workers PBKDF2 ceiling
- dashboard receives the OpenAI auth code, stage, and usage without raw secrets
- device attach, cross-account isolation, one-time claim and recovery rotation
- health preserves null, reports unknown/degraded/failed/healthy/offline, and exposes Admin history
- latest health wins within the same second and Doctor phase remains updating
- recovery code: one-time, rotated, owner-bound and old sessions revoked
- replay, spoofed signature, altered fields, stale timestamp and old key rejected
- retention, per-device rate limit and scheduled pruning
- self-service first account from attested PC, single use and forced password change
- signed metadata-only reporter and cross-account read isolation

The WebSocket case is CANCELLED by its deadline because its Promise does not settle. Other failures are existing auth/credential/health fixtures and the old UI assertion; their source was not changed to force a PASS. The baseline log-ordering test `AI logs are owner-scoped, paginated, and keep usage after failure` failed in the original checkout but passed in the final run, so it is recorded as flaky rather than a fixed bug.

No final Cloud failure name is new compared with the original checkout. The two full-suite commands still exit nonzero because those baseline issues remain. Targeted new tests, affected model/workflow/job flows, Codex auth/lifecycle/CDP/reconnect regression and packaging checks passed. GitHub CI status must be read separately after publish; these are local validation results.

## Mock E2E coverage

Actual Worker request handlers, D1 SQL in memory, signed agent authentication, one-use WS ticket verification, WebSocket Hub ACK/dispatch/cancel, PC Agent admission, provider routing, local persistence and Cloud Monitor result/event endpoints execute. Only Workers' WebSocketPair/101 platform surface, the AI SDK execution and loopback Gateway responses are fixtures. No inference API is contacted.

Coverage includes OpenAI/Anthropic routing; Google rejection; active/inactive catalog models; Admin default/user override; immutable snapshot; forged browser selection ignored; ON/OFF; provider/model switching; same-session continuation; approved Cloud resume using the original snapshot after the user changes provider; both providers' workflows and cancellation; missing Anthropic key; secret redaction; retained usage/cache counters; and PC offline rejection without queueing a new Job.

## Not tested

- LIVE OPENAI: NOT TESTED — USER WILL TEST.
- LIVE ANTHROPIC: NOT TESTED — USER WILL TEST.
- REAL WINDOWS EXE: NOT TESTED — USER WILL TEST.
- REAL CLOUDFARE/PC E2E: NOT TESTED — USER WILL TEST.

Mock/static results alone do not establish Production Ready status.
