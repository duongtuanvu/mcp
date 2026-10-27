# LinSuMi V4 — Implementation Checklist

Branch `v4`; base `main@08b1196db430bcda7c78aa99ee7e67a062032b3a`; document-only plan created 2026-10-27. `[ ]` means NOT VERIFIED. Update only against real commits and test evidence.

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
- [x] P0.6 Test invalid MCP token and SDK cancellation/resume. (wrong token **free PASS**; cancel/resume/sandbox Codex in **paid** suite only)
- [ ] P0.7 Desktop/Browser GUI test when user signed in. (**BLOCKED** — `GUI_AGENT_NO_DESKTOP_TOOLS`; browser CDP/consent; direct probes in free suite)
- [x] P0.8 Write POC report with test environment, commit SHA, PASS/BLOCKED evidence. (`docs/v4/PHASE-0-POC.md`)
- [x] P0.9 AI API usage policy + README links. (`docs/v4/AI-API-USAGE-POLICY.md`)
- [x] P0.10 Split free vs paid Phase 0 (`npm run p0` vs `p0:ai`) and budget module (`api-budget.mjs`, `test:budget`)
- [x] P0.11 MCP tool allowlists / filter proxy to reduce Codex input tokens (profiles per test)
- [x] P0.12 Deterministic sandbox deny tests (MCP + terminal) without Codex

## P1 — local Runner

- [x] P1.1 CodexProvider + mock provider, SDK pin, streamed events (`lib/codex-provider.mjs`, `lib/mock-codex-provider.mjs`).
- [x] P1.2 Job state machine + persistent store + run lock (`lib/job-store.mjs`, `lib/state-machine.mjs`, `lib/job-runner.mjs`).
- [ ] P1.3 Thread persist/resume with paid approval re-check (resume path stubbed; needs E2E).
- [x] P1.4 Per-job workspace + MCP allowlist via filter proxy + tool profiles (no AI router).
- [x] P1.5 Event schema + redaction (`lib/runner-events.mjs`, `lib/sanitize.mjs`).
- [x] P1.6 Cancel via AbortController; run lock prevents duplicate execution (free tests).
- [x] P1.7 Deterministic post-verify + `needs_review` (`lib/verification.mjs`); no separate AI verifier.
- [x] P1 CLI local interface (`cli/runner.mjs`, `npm run runner`).
- [ ] P1 acceptance sign-off — blocked on paid Codex E2E + production gateway alignment + GUI C/D.

## P2 — Cloud Jobs

- [x] P2.1 Additive D1 migration `migration-ai-jobs.sql` (staging-only apply; rollback = drop new tables).
- [x] P2.2 Browser Jobs API + device agent API (`ai-jobs-api.mjs`).
- [x] P2.3 Device-signed agent session + session token (`ai-agent-protocol.mjs`).
- [x] P2.4 Atomic claim + lease generation + heartbeat (`ai-jobs-flow.test.mjs`).
- [ ] P2.5 Production quotas/retention tuning and prompt encryption at rest (deferred).
- [x] P2.6 Cross-user deny in `ai-jobs-flow.test.mjs` (expand replay suite later).
- [ ] P2.7 Full Monitor regression in CI (run `npm test` in cloud-monitor locally).

## P3 — Dashboard and PC client

- [x] P3.1 `client/pc-agent.mjs` + `cloud-transport.mjs` (poll, backoff, heartbeat).
- [x] P3.2 Opt-in `LINSUMI_V4_AGENT=1` via `hybrid/user-startup.mjs` (no default on D:\\mcp).
- [x] P3.3 AI Chat tab — prompt, PC select, timeline poll, cancel (`app.js`).
- [ ] P3.4 Staging phone E2E with live Worker (not production).
- [ ] P3.5 Cancel race / offline reconnect automated tests.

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

- [ ] P6.1 Pin Codex SDK + CLI in installer artifact (documented; full MSI pending).
- [x] P6.2 Opt-in V4 agent via hybrid startup (`LINSUMI_V4_AGENT=1`); no duplicate runner process by default.
- [x] P6.3 `D:\\mcp` production guards unchanged in hybrid scripts.
- [ ] P6.4 Windows 10/11 locked-session / sleep / mobile matrix.
- [ ] P6.5 Staging installer acceptance + rollback sign-off.

## Evidence rule

Each completed checkbox needs `docs/v4/STATUS.md` entry with date, exact commit SHA, Windows setup, command/test IDs, expected vs observed result and known limitations. Do not count mock-only unit tests as live Codex/MCP E2E. Do not perform production migrations or deployments while plan is being reviewed.
