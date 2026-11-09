# LinSuMi V4 — Codex SDK Local-Agent Architecture

Status: **Phase 1 local runner MVP on branch `v4`** (2026-10-27). Cloud job API and Dashboard integration remain design targets.

## 1. Product rule — Admin managed, user setup-and-use only

**Mandatory LinSuMi rule: Admin quản lý mọi thành phần kỹ thuật; user chỉ Setup và sử dụng.**

- **Admin:** manages and publishes approved software releases, built-in Skills, libraries, Codex/runtime versions, technical configuration, security policies, rollout and rollback.
- **End user:** installs LinSuMi once, signs in, selects an authorized PC and uses AI/remote functions; never manually installs Python/Node packages, edits Skills, maintains MCP settings or performs technical upgrades.
- **Auto-update (Phase 7):** Admin publishes Ed25519-signed release manifests to Monitor D1; artifacts are hosted at HTTPS URLs (R2 or approved CDN — **BLOCKED** for new billable buckets without approval). The PC Agent checks rollout policy, downloads offline-verified patch/full ZIPs, applies via `update-helper.mjs` when no active job, runs Capability Doctor, rolls back on failure, and reports redacted health to D1. User Dashboard shows simple readiness; Admin sees per-PC version/update state when `MONITOR_ADMIN_USERNAMES` / release admin key is configured.
- **Built-in Skills (Admin):** `skill-packs/manifest.json` lists all 10 skills with per-skill semver and SHA-256 file integrity. `skill-installer.mjs` provisions only into LinSuMi workspace/CODEX_HOME; repairs corrupt built-ins; respects user-owned skill dirs. Skills-only releases use `updateType: skills` + patch apply with file backup/rollback before `provision-all.mjs` and Doctor. Details: [SKILL-MANIFEST-REPORT.md](SKILL-MANIFEST-REPORT.md).
- **UI/health:** users see only simple actionable status; admin sees detailed per-PC diagnostics. No technical Capability Doctor workflow for end users.
- **Safety:** user consent for personal browser/desktop control and sensitive actions still applies. Never embed shared API secrets in a distributed installer.

## 2. Decision

Replace the experimental ChatGPT-Web/hidden-Chrome AI execution path with a **local Codex SDK provider**, while preserving existing MCP/GUI/Cloud Monitor infrastructure. The dashboard continues to be hosted on Cloudflare Workers; **a per-PC Cloudflare Tunnel is NOT needed for Codex-to-local-MCP calls**. Keep V2 tunnel, provisioning, OAuth, and provider-agnostic remote MCP as an independent optional legacy capability; do not remove or reconfigure them in V4.

For off-LAN mobile use, the PC initiates outbound authenticated HTTPS requests to the Monitor API to obtain jobs and report events. Do not expose the PC's private port publicly and do not have browsers directly call `localhost` on remote machines.

## 2. Verified baseline from main (not v3)

- `cloud-monitor/src/worker.mjs`: isolated account and session auth, D1, setup/device/screen/activity APIs; no AI job execution routes. `cloud-monitor/public/app.js` has an AI tab for current activity, not a chat/job runtime.
- `cloud-monitor/src/device-api.mjs`, `monitor-security.mjs`: owner-bound PC records, signed ECDSA P-256 identity proofs, replay-resistant request IDs, credential generations. Reuse the proven trust model without giving browser cookies to a PC.
- `cloud-monitor/src/screen-api.mjs`, `screen-hub.mjs`, `client/screen-agent.mjs`: consented on-demand screen streaming. This is read-only and is NOT a general-purpose job transport.
- `extensions/hybrid/service-host.mjs`: Windows Session 0 / LocalService core. `extensions/hybrid/user-startup.mjs` launches GUI agent, localhost control dashboard, screen agent in an interactive user session.
- `mcp-gateway/server.mjs`, `gui-bridge.mjs`: authenticated localhost MCP Streamable HTTP gateway, aggregator and conditional desktop/browser bridge. Gateway port is configured (typically 8386), not assumed fixed.
- `mcp-aggregator/server.mjs`, `browser.mjs`, `desktop-mcp/provider.py`: file/database/git/terminal and conditional Windows desktop/personal Chrome tools; desktop/browser need signed-in interactive Windows session and existing consent.
- `mcp-local/src/server.ts`: file/workspace/terminal/Postgres tool registration. Current shell is not a hard security sandbox and can bypass restrictions of other tools.
- `packaging/stage-builder.mjs`, Windows installer: source staging explicitly omits secrets, binaries and node_modules; any SDK/runtime shipping needs a new verified dependency packaging step.

## 3. Proposed runtime topology

```mermaid
flowchart TB
  U[User mobile/web LinSuMi Dashboard] -->|authenticated HTTPS| W[Cloud Monitor Worker]
  W <--> D[(Monitor D1: owned devices / Jobs / leases / event summaries)]
  W -->|job status and redacted events| U
  subgraph PC[Selected customer PC]
    R[Interactive User-session AI Job Runner]
    C[Codex TypeScript SDK + bundled local CLI runtime]
    M[Local authenticated MCP Gateway / aggregator]
    G[GUI Bridge: Desktop and Browser when signed in and consented]
    E[Excel Engine / validators]
    R --> C
    C -->|127.0.0.1:configured_port ; MCP auth| M
    C -->|sandboxed shell / workspace| E
    M --> G
    M --> E
  end
  R <-->|outbound HTTPS, device proof, scoped lease, polling/events| W
  C -->|model requests over outbound HTTPS| O[OpenAI Codex model service]
```

Codex SDK runs locally. On Windows it launches the Codex CLI runtime subprocess, so bundle and pin both SDK and correct Windows CLI binary. A local Codex process calls OpenAI model services online; this design is NOT offline inference. The SDK is an agent client, not a built-in personal desktop/browser MCP.

## 4. Trust and dispatch boundaries

1. Browser logs in via existing Monitor session. `POST /api/ai/jobs` checks a fully configured user, same-origin/CSRF, ownership and device status; **deviceId is resolved server-side** from `monitor_devices`. User-provided prompt text cannot change routing.
2. D1 stores a durable job record and bounded event metadata; the agent running on the selected PC obtains a scoped short lease using signed existing device identity and a replay-protected nonce, bound to device ID + credential generation. Use atomic claim fencing (lease generation) to prevent duplicate executions.
3. Only that device can read the job payload and send heartbeats/completion. Every job/event/cancel/approval mutation rechecks owner/device scope and generation.
4. Runner is started by the user-session startup for initial MVP: GUI tools remain available only in that session. Locked/logged-out/offline cases must be reported accurately. Do not run GUI automation in Session 0 or silently unlock Windows. Headless file jobs as a separate least-privilege service mode are deferred.
5. Codex is configured per installation with a private `CODEX_HOME`, isolated per-job workspace, explicit MCP server config and constrained environment. Never reuse or overwrite the developer's global `~/.codex`, personal Chrome profile, `D:\mcp`, production service or OpenAI credentials.
6. Use local MCP auth via existing gateway credential or a separately scoped internal token; do not bypass authentication. Use actual discovered gateway port. Never publish the GUI Bridge or Core loopback secrets.
7. Native shell execution requires OS ACLs, sandbox and process-level boundaries; blocking a named MCP delete tool is NOT a security boundary if shell remains unrestricted. Restrict high-risk operations, data exfiltration and destructive changes with real runtime policy + approvals.

## 5. Implemented components (Phase 1 local)

- `extensions/ai-runner-v4/lib/job-runner.mjs` — local supervisor (no Cloudflare in P1).
- `extensions/ai-runner-v4/lib/codex-provider.mjs` — Codex SDK threads/streams; single agent loop.
- `extensions/ai-runner-v4/lib/job-store.mjs` — JSON persistence, events, run lock.
- `extensions/ai-runner-v4/lib/mcp-tool-filter-proxy.mjs` — MCP allowlist enforcement before upstream calls.
- `extensions/ai-runner-v4/lib/usage-tracker.mjs` — product Chat/Resume token totals from `turn.completed`. No budget gate and no invented zeros.
- `extensions/ai-runner-v4/lib/api-budget.mjs` — developer spike approval and turn budget enforcement only (`p0:ai`).
- `GET /api/ai/logs` — authenticated, current-account job log with pagination. Usage is `ai_jobs.usage_json`.
- `extensions/ai-runner-v4/cli/runner.mjs` — local CLI.
- `extensions/ai-runner-v4/client/pc-agent.mjs` + `cloud-transport.mjs`: device-signed outbound claim/heartbeat/events.
- Still planned: richer approval UX, Excel validators.
- `cloud-monitor/src/ai-jobs-api.mjs`: user and device endpoints; `cloud-monitor/migration-ai-jobs.sql`: `ai_jobs`, `ai_job_events`, `ai_agent_sessions`, `ai_job_approvals` (lease fields on `ai_jobs`).
- `cloud-monitor/public/app.js` and UI assets: one prompt box, selected owned PC, job list, safe timeline, final response, cancel/approval action, offline/lock/error states. Retain current Home/Activity/Live/Settings UX.
- `extensions/hybrid/user-startup.mjs` and installer/packaging changes: guarded per-user Runner launch, PID-specific shutdown/restart, install/remove/rollback without touching V2 services.
- Future `extensions/ai-runner-v4/excel/`: workbook inspection, calculation, artifact checks and deterministic financial validation (a separately testable layer).

## 6. Proposed API contract (to finalize before implementation)

Browser, authenticated account session:
- `POST /api/ai/jobs` { deviceId, prompt, idempotencyKey }; returns jobId/status.
- `GET /api/ai/jobs/:id`, `GET /api/ai/jobs/:id/events?after=<sequence>`, `POST /api/ai/jobs/:id/cancel`.
- `POST /api/ai/jobs/:id/approvals/:approvalId` (decision, one-time approval nonce). Always verify ownership, job state and permission for that action.

Device, authenticated with P-256 signed proof and short-lived device-scoped lease:
- `POST /api/ai/agent/session` (signed proof; returns short-lived scoped lease).
- `POST /api/ai/agent/claim` (atomic claim with lease/fencing, returns only jobs for authenticated provisionDeviceId).
- `POST /api/ai/agent/jobs/:id/heartbeat`, `.../events`, `.../complete` or `.../fail`.
- Cancellation acknowledged by agent, enforced through Codex SDK abort signal plus process cleanup. Lease expiry alone does not prove a running process was killed.

For MVP use outbound HTTPS polling and dashboard event polling; design sequence-numbered events and idempotency for future SSE / Durable Object push. Do not repurpose read-only screen hub to send commands. Do not store screenshots, file contents, raw shell output, prompts with embedded secrets or browser keystrokes in activity logs. If job prompt must transit cloud, set explicit encryption/retention, bounded request size, and document the remaining cloud visibility; large files remain on PC.

## 7. Codex SDK contract

Use `@openai/codex-sdk` (Node 18+ SDK, but follow project's Node 20+ target), pin compatible package versions and bundle Windows runtime. `new Codex({ apiKey, config, env })`; `startThread({workingDirectory, sandboxMode, approvalPolicy, skipGitRepoCheck})`; `runStreamed()`, retain `thread.id`, `resumeThread()`; keep `finalResponse`/turn completion semantics and detect failures. `mcp_servers.linsumi_local.url` points to actual loopback Gateway; token from nonlogged secret environment, not strings in config source. Test the supported SDK version against this project's MCP streamable HTTP endpoint.

Auth options: start with **per-installation BYOK** for isolated test only; use Windows DPAPI/ACL for secrets. Later design centralized billing/auth broker without embedding a shared provider API key in distributable installers. ChatGPT Plus/individual login is not a tenant-shared commercial credential. Protect `CODEX_HOME` and persisted sessions.

For mobile approvals and rich interactive thread control, assess Codex App Server after SDK proof-of-concept. SDK's `approvalPolicy` does not itself implement an end-to-end remote human approval UI. Do not configure blanket `danger-full-access` / `never` for production.

## 8. Isolation, rollout, and acceptance

No deletion/rewrite of `main`, V2 tunnels, V3 branch, `D:\mcp` or personal Chrome. All code isolated on `v4`; any migration additive and tested on staging D1 before release. Run tests under isolated local folder and dedicated port, identify/kill ONLY owned PIDs, preserve original PC services.

Acceptance requires: device-scoped lease authentication/replay tests, cross-tenant/cross-device denial, no duplicate execution on retries, network loss resume, crash recovery, explicit cancel, approval refusal and expiry, redacted logs, strict error transitions, real SDK + local MCP file/terminal tool call, Desktop/Browser conditional GUI test, restart/reinstall rollback, and an Excel accounting file comparison with deterministic validators. No claim of PASS without recorded evidence.
