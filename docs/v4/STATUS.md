# LinSuMi V4 — Status and decision log

Date: 2026-10-28 (Asia/Bangkok). Branch: `v4`. Implementation commits: `bf91366b58e3b5015953ab3e2bf69287009b7b41`, `bbfb4e0`.

## Current decision

**Full Free E2E: PASS in the local Worker/D1 emulator. Real Codex E2E: NOT_TESTED. Production readiness: BLOCKED.** No staging or production migration/deployment was run, and no OpenAI API request was used for verification.

The visual test uses a disposable headless Chrome profile. It logs in through the Dashboard, selects a registered PC, submits a prompt, runs the signed PC Agent and Local Runner with MockCodexProvider, calls the real LinSuMi Gateway/Aggregator/Local MCP `folder_list` tool, then checks the Dashboard status, timeline and result before and after refresh.

## Evidence on Windows

Environment: Windows `win32/x64`, Node `v26.5.0`, PowerShell, branch `v4`. All test fixtures used an in-memory SQLite D1 adapter or disposable directories. No test changed `D:\mcp`.

| Status | Command / test | Expected and observed |
|---|---|---|
| PASS | `cd extensions/ai-runner-v4; npm test` | Proxy, budget, tool assertions, cancel/resume/lock regression all pass. |
| PASS | `cd cloud-monitor; npm test` | 33 Worker/Monitor tests pass, including `ai-full-e2e.test.mjs`. |
| PASS | `cd cloud-monitor; npm run test:ai-ui` | Browser → Worker/D1 → signed Agent → Runner → MockCodex → real MCP → browser. `realMcpCalls=1`; result and timeline survive refresh. |
| PASS | `powershell.exe -File packaging/build-v4.ps1` | V4 ZIP built with SDK/CLI `0.164.0`, GUI/Monitor/Gateway, no secrets or runtime data. |
| PASS | `powershell.exe -File packaging/test-v4.ps1` | ZIP checksum, independent extraction, mock setup, CLI `--version`, single-instance supervisor, child restart and uninstall. ZIP SHA-256: `7423d65a71a0c360a7eed0b024edf49bb1520305fe3ceac4e9a6db5a5b7bdc62`. |
| FAIL | Broad legacy `node --test installer/test/*.test.mjs` equivalent (eight named files) | 24 pass, 3 fail, 4 skip. `desktop-provider.test.mjs` imports missing `desktopRuntimeConfig`; `installer.test.mjs` cannot spawn `python3` on this Windows host; `operations.test.mjs` cannot spawn `npm` (uses Unix executable name). These are not counted as V4 package PASS. |
| NOT_TESTED | Inno Setup EXE, full V2 base setup, Windows login/reboot/upgrade on clean PC | Inno Setup compiler absent; full base setup would require a dedicated staging provisioner and Monitor. |
| NOT_TESTED | Real Codex SDK/API and live Cloudflare staging | Requires separate approval and budget. |

The ZIP and test extraction are ignored build artifacts under `packaging/`; the source commit does not include them. The exact ZIP hash changes if the source package is rebuilt.

## Stabilization changes

- **Cancel:** PC heartbeat consumes `cancelRequested`, calls `LocalJobRunner.cancelJob()` and reports `cancelled`; Worker completion uses lease/cancel compare-and-set. A late completion cannot overwrite cancellation. Local state writes are serialized to prevent a cancel race.
- **Resume:** state transitions permit `failed/needs_review → queued → starting/running`; resume uses the saved `threadId` through `resumeThread`, with a continuation prompt that forbids repeating prior side effects. Dashboard resume requires an approved, unexpired, one-use review approval. Real runner also requires a job-bound paid approval and checks cumulative usage/API calls before resuming.
- **Recovery:** Worker never requeues an expired claimed/running job; it marks `needs_review`. Every agent mutation checks device ownership and lease generation, and completion/failure additionally use atomic conditional updates. Local locks are cleared only after the owning PID is confirmed dead; uncertain execution moves to review.
- **Sessions/events:** agent session refreshes proactively and once after an `invalid_session` rejection. Events are stored on disk with source sequence and acknowledgement; Worker deduplicates and rejects gaps. A terminal job can obtain a delivery-only lease to upload persisted events after a long outage, without re-executing or changing the result.
- **Windows:** a V4 supervisor provides single-instance process ownership, health IPC and child restart. The V4 package bundles pinned SDK and Windows CLI runtime, reuses V2 setup components, and keeps mock-mode API keys out of the child environment.

## Remaining gates

1. **Staging:** apply the additive AI jobs migration to a dedicated staging D1, or `migration-ai-jobs-stabilization.sql` if the older AI migration already ran. Verify Cloudflare Worker/D1 behavior, device enrollment, lease races and a real Windows login/reboot. Do not apply either migration to production from this branch.
2. **Full Windows installer:** compile the Inno Setup EXE and run full base setup, upgrade and rollback on an independent Windows PC. The mock ZIP acceptance intentionally uses `-SkipBaseSetup`; no production provisioner, Chrome profile or Windows service was changed. Existing V2 provisioning still assumes a `linhsumi.io.vn` hostname and needs staging alignment before full install.
3. **Real Codex:** obtain explicit approval for `gpt-5.6-terra`, a job-specific budget and verified pricing; test one streamed turn, cancel during tool execution, resume of the same thread, MCP result handling and usage limits. SDK 0.164.0 exposes usage at turn boundaries, so intra-turn hard caps remain unavailable.
4. **Security/release review:** review the V4 migration, staged device credentials/ACLs, retention and secret handling before release. P4/P5 capability work remains outside this stabilization.

The user's untracked `extensions/ai-runner/` directory was left untouched.
