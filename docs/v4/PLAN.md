# LinSuMi V4 — Codex SDK Integration Plan

Branch `v4` — **P0/P1 shipped; P2/P3/P6 integration MVP at `a6188df`** (free tests). Staging D1 migration and production Worker deploy remain manual. See `docs/v4/INTEGRATION-READINESS.md`.

## Product goals

1. Customer: one-click Windows Setup; login existing LinSuMi Cloud Monitor; select **owned PC** from phone; prompt; observe AI execution; approve exceptional actions; receive verified output.
2. AI: Codex SDK/runtime installed *with* LinSuMi on PC, authenticated separately against OpenAI; use local MCP/terminal/files/GUI only within allowed OS permissions.
3. No per-PC Cloudflare Tunnel requirement **for V4 AI execution**. Continue Cloudflare-hosted Dashboard/Worker/D1 and outbound device HTTPS job polling. Preserve V2 remote MCP tunnel as optional independent feature.
4. File/Excel/finance: actual calculation, workbook integrity and deterministic validators, not merely persuasive text or success-shaped JSON.
5. No hidden ChatGPT Web automation, shared ChatGPT account, separate VPS, router forwarding or global developer Codex session.

## Phase 0 — baseline and local SDK spike (FIRST)

Targets: `extensions/ai-runner-v4/spikes/` with isolated files; read current `main` implementation, list exact tools, validate actual gateway port and tool auth, confirm which tools require interactive GUI session.

Implementation/test:
- Node 20+ sandbox folder, pin `@openai/codex-sdk` and bundled Codex CLI runtime; verify Windows x64 binary, launch, stream events, abort and persisted thread resume on physical PC.
- Provide dedicated test API key from developer environment OR opt-in local Codex auth; never ship working shared credentials. Establish isolated `CODEX_HOME`, named `CODEX_API_KEY` only for owned test process and bounded workspace.
- Read-only model prompt -> call localhost MCP `tools/list` and one harmless permitted file read; verify MCP tool output by event and side effects, not textual claims.
- Test terminal and file creation ONLY in test workspace; verify file bytes and metadata. Confirm account/quota/cost and whether user session or Windows Service can access required files.
- Test Desktop/Browser bridge separately in signed-in interactive Windows session; verify it reports unavailable while logged out/locked rather than falsely succeeding.
- Verify local MCP HTTP auth mechanism, port discovery and compatibility with Codex MCP client. Do not downgrade gateway auth.
- Compare `sandboxMode=read-only` vs `workspace-write`; test that dangerous shell operations are actually denied by OS/sandbox/ACL, NOT solely by agent prompt.
- Record exact SDK/CLI versions, tests, screenshots if necessary, latency, tokens and limitations. Keep all results as `POC/UNKNOWN` until verified on PC.

Gate P0: actual Codex SDK + local MCP call PASS; forced wrong token denied; no impact on `D:\mcp`/production.

## Phase 1 — local AI Runner (no Cloud job yet)

Files: `extensions/ai-runner-v4/{runner,codex-provider,workspace,event-filter,approval-policy,job-store}.mjs` + tests.

- Job lifecycle `queued -> claimed -> starting -> running -> waiting_approval -> verifying -> completed|failed|cancelled|needs_review`; finite allowed transitions and monotonic event sequence.
- Stable per-job execution identity, deterministic sanitized path, isolated workspace, allowlisted tool/profile environment, one active GUI-controller job per device, bounded number of safe file jobs.
- Codex `startThread/runStreamed/resumeThread`; handle turn completed/failed, process death, provider/network/auth errors, offline, quota, Windows lock/logout, per-job time/tokens/cost budgets, abort with bounded hard-stop cleanup.
- Retain user-session `CODEX_HOME` and use per-job directories under protected runtime. No mutation of the user's existing Codex settings.
- Implement a read-only `inspection` step, optional `plan` step for complex jobs, execution, postcondition verifier, limited repair/replan retries. Do not assert Codex always runs an explicit plan/validator without orchestrating those stages.
- Distinguish tool permission/sandbox approval from LinSuMi application-level approval; no blanket elevated terminal/full disk writes.

Gate P1: local fake job + real Codex test, streaming, cancel and resume PASS with artifact checks and no collisions.

## Phase 2 — Cloud Monitor Job API and device authentication

Files: additive `cloud-monitor/migration-ai-jobs.sql`, `src/ai-jobs-api.mjs`, `src/worker.mjs`, tests.

- Browser POST/GET/cancel/approve routes strictly use current `getSession`, credential-change guard, exact Origin/CSRF, `monitor_devices.owner_user_id` ownership check and validation. No cross-account job reads.
- Device handshake reuses `verifyDeviceRequest` from `src/monitor-security.mjs`, binding device identity + credential generation. Signed nonce request -> scoped expiring device session -> polling `claim`.
- Atomic claim and fencing token, TTL heartbeat and stale claim recovery. Idempotency keys, single-writer terminal state, retries/backoff, ordered sequenced events. A device can only claim jobs addressed to its own Monitor device ID.
- Limit job request size, concurrent jobs and event count; quotas for account/device. Protect prompts/payload and metadata with explicit encryption/retention design and scrub secrets before writing events; avoid putting full file payloads into D1.
- Design explicit approval object, one-time decision and expiry with owner verification. Treat refusal/cancel as terminal or recovery transitions. Device verifies received command/approval belongs to its own job and lease.
- Separate staging Worker & staging D1 migrations before any production deployment. Preserve existing screen and read-only activity routes and test suite.

Gate P2: multi-user, multi-PC adversarial tests; replay/cross-device/cross-owner denied, duplicate job not executed, expiration & recovery correct.

## Phase 3 — Outbound PC client + Dashboard UX

Files: `extensions/ai-runner-v4/client/pc-agent.mjs`, `extensions/hybrid/v4-pc-agent.mjs` + `user-startup.mjs` (guarded), `cloud-monitor/public/{app.js,index.html,style.css}`.

- User-session Runner initiates authenticated outbound HTTPS to Cloud Monitor (no inbound connection). Use bounded polling with exponential backoff and device heartbeats; new connection is a separate capability, **not** screen viewing/GUI control by the cloud.
- Dashboard AI tab gains composer, selected owned PC, task statuses, sanitized event feed, cancel and approval interactions, final response/artifact manifest.
- UI distinguishes PC online, GUI signed-out, screen locked, model auth missing, quota exceeded, job offline and verified failure. Do not conflate Screen Live status with AI availability.
- Job event polling first; SSE/DO live transport can be optimized later. Dashboard must not show raw terminal output, passwords, hidden reasoning or unrestricted file contents.
- Cancellation must reach running Codex via abort and cleanup; "cancel_requested" distinct from "cancelled".
- Local installer restart/upgrade ensures one Runner per installation/session, no duplicate Job polling, PID-specific cleanup, no changes to old V2 services or unrelated Chrome processes.

Gate P3: physical mobile-to-PC2 task from authenticated Dashboard using staging, progress/cancel/approval visible, original Monitor Home/Live/Activity/Settings regression PASS.

## Phase 4 — desktop/browser/permissions and real file workflows

- Verify Codex can use existing desktop__/browser__ tools via Gateway/GUI Bridge with personal Chrome consent; no background GUI when logged out or locked. Explicit on-device consent for remote-control effects.
- Introduce safe policy per tool and OS restrictions (read/list common; write only permitted directories; destructive actions and sensitive external effects require approval). Guard native shell as strongly as MCP.
- Set concurrency: one exclusive GUI lease per PC, reject/requeue conflicting job; file jobs can have bounded parallelism only when independent and audited.
- Prepare reusable tool/skill descriptors with hard cap on outputs and clear feedback to agent when GUI unavailable.
- Run security testing on prompt-injection via workbook cells, path traversal, shell bypass, tool escalation, stale approval, data exfil and arbitrary browser actions.

Gate P4: real Desktop/Browser E2E with consent, permission boundary, locked Windows and malicious-input tests.

## Phase 5 — Excel / finance quality

- Inspect workbook (sheets, formulas, named ranges, charts/styles, calculation mode) before editing; snapshot original; operate on temp copy then atomic export.
- Use Python openpyxl/pandas when appropriate, Excel COM or licensed/available recalculation engine on Windows where warranted; prove values recalculate and preserve unsupported workbook features before overwriting.
- Add deterministic financial validators: debit/credit match, balance sheet identity, opening + movements = closing, report cross-ties, decimals and rounding, workbook integrity, relevant formulas and cash-flow consistency. Apply correct chart of accounts and applicable accounting standard; flag unknown mappings instead of inventing entries.
- Validation result `PASS|FAIL|UNKNOWN` with evidence. Replan on `FAIL` with concrete errors and max retry budget; stop for human review on `UNKNOWN` or unresolved differences; never silently alter source postings to force balance.
- Benchmark same real (sanitized) workbooks on ChatGPT Web, Codex SDK local, and optionally Responses/Agents API, comparing correctness, tool traces, elapsed time, API cost and formatting fidelity. Do not claim parity until evaluated.

Gate P5: golden files and accepted accounting invariants PASS, reproducible report attached.

## Skill pack governance (Admin, shipped)

- Master manifest at `extensions/ai-runner-v4/skill-packs/manifest.json` with per-skill semver and SHA-256 over all pack files; build/validate in CI or release script (`skills:manifest:*`).
- Installer reads manifest only; auto repair for built-ins; user-owned skill directories under LinSuMi paths are never overwritten.
- Phase 7 `updateType: skills` delivers signed patch ZIP; helper backs up and rolls back file bytes; PC runs `provision-all.mjs` then Doctor. Report: [SKILL-MANIFEST-REPORT.md](SKILL-MANIFEST-REPORT.md).

## Phase 6 — packaging, release and rollback

- Bundle pinned SDK + correct Codex Windows runtime binary in installer (review license and install path); verify checksum/signature, architecture, Node 20+, CLI subprocess, Python dependencies. `packaging/stage-builder.mjs` currently omits node_modules/binaries; update release builder, not just source stage.
- V4 ZIP must include `skill-packs/manifest.json` validated at setup time.
- One-click Setup installs GUI Runner auto-start and management; explicit BYOK credential setup or authorized enterprise broker, DPAPI/current-user ACL, revoke/rotate, no key in logs or package.
- Isolated staged Windows installation; preserve existing gateway, original project folder, Cloud Monitor deployment and optional V2 tunnel. Feature flag `LINSUMI_V4_CODEX_ENABLED` until E2E qualified.
- Rollback disables Runner, stops ONLY its owned processes, reverts UI/API use safely, leaves existing D1/Monitor data backwards compatible; migration additive and idempotent.
- Verify Windows 10 and 11, signed-in / locked / logged out, startup, sleep/network reconnect, provider outage, installer rerun, upgrade/remove, mobile browser.

Gate P6: packaging smoke + clean-PC acceptance + no-regression suite + documented rollback PASS; only then production rollout.

## Non-goals for V4 MVP

No ChatGPT Web stealth/headless login, no reimplementation of Codex reasoning, no multi-agent farm, no unrestricted native shell, no PC direct internet port, no model provider key embedded in installers, no silent cross-user desktop control, no cloud-stored screenshots or arbitrary full file uploads through D1.

## Work convention

Keep `docs/v4/CHECKLIST.md` and `docs/v4/STATUS.md` current. Only mark PASS with actual command, environment, tested SHA, proof, and failure/limit. No tests were run merely by preparing this plan.
