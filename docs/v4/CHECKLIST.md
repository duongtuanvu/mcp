# LinSuMi V4 — Implementation Checklist

Branch `v4`; base `main@08b1196db430bcda7c78aa99ee7e67a062032b3a`; document-only plan created 2026-10-27. `[ ]` means NOT VERIFIED. Update only against real commits and test evidence.

Stabilization: `bf91366`, `bbfb4e0`, `e494e1e` on Windows x64 / Node v26.5.0. **Full Free E2E PASS locally and on real Cloudflare staging** (`npm run test:ai-staging`, MockCodex). **Real Codex and physical-phone staging NOT_TESTED.** Details: [STATUS.md](STATUS.md).

## Foundation

- [x] F0.1 Read current `main` tree and critical Cloud Monitor / Gateway / GUI / Installer files.
- [x] F0.2 Create new `v4` branch at exact `main` SHA without changing main.
- [x] F0.3 Write initial Architecture, Plan, Checklist, Status documents.
- [x] F0.4 Record clean Windows test PC environment and baseline test commands/results. (`docs/v4/PHASE-0-POC.md`, Node v26.5.0, report JSON)

## P0 — isolated Codex SDK proof

- [x] P0.1 Pin SDK/runtime versions, isolated install, and validate Windows binary launches. (`@openai/codex-sdk@0.164.0`, CLI 0.164.0)
- [x] P0.2 Set isolated `CODEX_HOME`, BYOK test credential and safe workspace; test no secret exposure. (`.env` auto-load; key present; not logged)
- [x] P0.3 Discover real gateway port and authenticate to local HTTP MCP. (POC **8392** PASS; prod **8386** token mismatch documented + `gateway-diagnostics`)
- [x] P0.4 SDK tool list + MCP call verified from real model/tool event. (historical paid retest; re-verify via `npm run p0:ai` after approval)
- [x] P0.5 Test file creation and terminal with bytes/exit codes checked in sandbox workspace. (direct MCP A/B in **free** suite)
- [ ] P0.6 Revalidate SDK cancellation/resume with paid approval. Wrong token **free PASS**; assertion strengthened, but paid Codex test **NOT_TESTED** in this delivery.
- [ ] P0.7 Desktop/Browser GUI test when user signed in. (**BLOCKED** — `GUI_AGENT_NO_DESKTOP_TOOLS`; browser CDP/consent; direct probes in free suite)
- [x] P0.8 Write POC report with test environment, commit SHA, PASS/BLOCKED evidence. (`docs/v4/PHASE-0-POC.md`)
- [x] P0.9 AI API usage policy + README links. (`docs/v4/AI-API-USAGE-POLICY.md`)
- [x] P0.10 Split free vs paid Phase 0 (`npm run p0` vs `p0:ai`) and budget module (`api-budget.mjs`, `test:budget`)
- [x] P0.11 MCP tool allowlists / filter proxy to reduce Codex input tokens (profiles per test)
- [x] P0.12 Deterministic sandbox deny tests (MCP + terminal) without Codex

## P1 — local Runner

- [x] P1.1 CodexProvider + mock provider, SDK pin, streamed events (`lib/codex-provider.mjs`, `lib/mock-codex-provider.mjs`).
- [x] P1.2 Job state machine + persistent store + run lock (`lib/job-store.mjs`, `lib/state-machine.mjs`, `lib/job-runner.mjs`).
- [ ] P1.3 Thread persist/resume with paid approval re-check. Local/mock same-thread resume **PASS**; real Codex **NOT_TESTED**.
- [x] P1.4 Per-job workspace + MCP allowlist via filter proxy + tool profiles (no AI router).
- [x] P1.5 Event schema + redaction (`lib/runner-events.mjs`, `lib/sanitize.mjs`).
- [x] P1.6 Cancel via AbortController; local state remains `cancelled`, and PID-owned run lock prevents duplicate execution (free regression tests).
- [x] P1.7 Deterministic post-verify + `needs_review` (`lib/verification.mjs`); no separate AI verifier.
- [x] P1 CLI local interface (`cli/runner.mjs`, `npm run runner`).
- [ ] P1 acceptance sign-off — blocked on paid Codex E2E + production gateway alignment + GUI C/D.

## P2 — Cloud Jobs

- [x] P2.1 Additive D1 migration `migration-ai-jobs.sql` (staging-only apply; rollback = drop new tables).
- [x] P2.2 Browser Jobs API + device agent API (`ai-jobs-api.mjs`).
- [x] P2.3 Device-signed agent session + session token (`ai-agent-protocol.mjs`).
- [x] P2.4 Atomic claim, lease generation and heartbeat; stale events/completion/failure rejected and expired execution moved to `needs_review` (`ai-full-e2e.test.mjs`).
- [ ] P2.5 Production quotas/retention tuning and prompt encryption at rest (deferred).
- [x] P2.6 Cross-user/cross-PC deny and signed-request replay protection (`ai-full-e2e.test.mjs`).
- [ ] P2.7 Full Monitor regression in CI. Local `cloud-monitor npm test` **33 PASS**; CI gate remains to be configured.

## P3 — Dashboard and PC client

- [x] P3.1 `client/pc-agent.mjs` + `cloud-transport.mjs` (poll, backoff, heartbeat).
- [x] P3.2 Opt-in `LINSUMI_V4_AGENT=1` via `hybrid/user-startup.mjs` (no default on D:\\mcp).
- [x] P3.3 AI Chat tab — prompt, PC select, timeline poll, cancel (`app.js`).
- [x] P3.4 Staging Dashboard E2E with live Worker (mobile viewport; physical phone NOT_TESTED). (`npm run test:ai-staging`, 2026-10-28)
- [x] P3.5 Cancel race, session expiration, offline reconnect, crash recovery, event ordering and duplicate execution automated in the free E2E suite.
- [x] P3.6 Browser Free E2E including real MCP read-only tool and refresh: `npm run test:ai-ui` **PASS** with disposable headless Chrome.

## P4 — Tool/GUI security

- [ ] P4.1 Confirm desktop__/browser__ discovery and live behavior with consent.
- [ ] P4.2 Enforce native shell/file permissions independently of MCP tool names.
- [ ] P4.3 One GUI-controller lease per PC; no cross-job interference.
- [ ] P4.4 Windows lock/logout/personal profile boundaries.
- [ ] P4.5 Malicious prompts, path traversal and secret exfiltration negative tests.

## P5 — Excel/finance

- [ ] P5.1 Workbook snapshot/integrity and preserved formulas/charts/formatting.
- [ ] P5.2 Tested recalculation engine and meaningful numerical checks.
- [ ] P5.3 Debit/credit, balance sheet, rollforward and report cross-tie validators.
- [ ] P5.4 PASS/FAIL/UNKNOWN reports; capped repair loop and manual review fallback.
- [ ] P5.5 Golden accounting benchmark vs ChatGPT Web and Codex SDK with evidence.

## P6 — install/release

- [x] P6.1 Pin SDK + compatible Windows CLI `0.164.0` in V4 ZIP; extracted CLI `--version` **PASS**. Inno EXE **BLOCKED** (compiler absent).
- [x] P6.2 Persisted V4 startup config and single-instance supervisor with health/restart; isolated Windows package smoke **PASS**. Actual user login/reboot **NOT_TESTED**.
- [x] P6.3 `D:\\mcp` production guards unchanged in hybrid scripts.
- [ ] P6.4 Windows 10/11 locked-session / sleep / mobile matrix.
- [ ] P6.5 Full staging installer acceptance + rollback sign-off. Extracted ZIP mock setup/uninstall **PASS**; base provisioning/service/UAC/reboot **NOT_TESTED**.

## V4 stabilization gates

- [x] S1 Full free local browser E2E: Dashboard → Worker/D1 adapter → PC Agent → Local Runner → MockCodexProvider → real Gateway/Aggregator/Local MCP → Dashboard.
- [x] S2 Cancel, same-thread resume, lease expiry, duplicate claim, session refresh, replay rejection, event acknowledgement and crash/reconnect regressions.
- [x] S3 Isolated Windows ZIP built, scanned and extracted; supervisor single-instance/recovery and uninstall smoke passed.
- [x] S4 Staging D1 migration (`migration-ai-jobs.sql`), live Worker deploy, signed device + Windows PC Agent + MockCodex MCP E2E (**PASS** 2026-10-28). Physical phone **NOT_TESTED**.
- [ ] S5 Real Codex `gpt-5.6-terra` E2E (**NOT_TESTED**, needs explicit paid API approval and budget).
- [ ] S6 Clean Windows full base installer, login/reboot, upgrade/rollback and Inno EXE (**NOT_TESTED/BLOCKED**).
- [x] S7 Skill/library stabilization: V4 ZIP includes runtime source + bundled Python; offline bootstrap; doctor fail-closed; extracted ZIP E2E (**PASS** — [SKILL-LIBRARY-STABILIZATION-REPORT.md](SKILL-LIBRARY-STABILIZATION-REPORT.md)).
- [x] S7c Master skill manifest: build/validate/verify tooling, manifest-driven installer, doctor integrity, Phase 7 `skills` patch rollback, free regression tests (**PASS** local — [SKILL-MANIFEST-REPORT.md](SKILL-MANIFEST-REPORT.md); staging skills-only download E2E **NOT_TESTED**).
- [ ] S7b Dashboard shows live capability state for selected PC (**PARTIAL** — user status via health API; admin list when `MONITOR_ADMIN_USERNAMES` set).
- [ ] P7.1 Signed release manifest + admin publish API (**PASS** — `test/release-update-e2e.test.mjs`).
- [ ] P7.2 PC auto update check/download/apply/rollback patch (**PASS** local; full ZIP **NOT_TESTED**).
- [ ] P7.3 Device-signed health reporting + user Dashboard status (**PASS** local API).
- [ ] P7.4 Staging Worker + D1 migration + live artifact E2E (**NOT_TESTED** — no staging deploy this pass).
- [ ] P7.5 R2 / approved artifact CDN (**BLOCKED** — requires approval).

## Evidence rule

Each completed checkbox needs `docs/v4/STATUS.md` entry with date, exact commit SHA, Windows setup, command/test IDs, expected vs observed result and known limitations. Do not count mock-only unit tests as live Codex/MCP E2E. Do not perform production migrations or deployments while plan is being reviewed.
