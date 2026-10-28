# LinSuMi V4 — Status and decision log

Date: 2026-10-28 (Asia/Bangkok). Branch: `v4`. Commits: `bf91366`, `bbfb4e0`, `e494e1e`, plus staging E2E harness in `cloud-monitor/test/ai-staging-e2e.mjs`.

## Current decision

**Full Free E2E: PASS locally and on real Cloudflare staging (MockCodex only). Real Codex E2E: NOT_TESTED. Production readiness: BLOCKED.** No production Worker/D1/DNS/tunnel or `D:\mcp` runtime was modified. No OpenAI API request was used.

Staging uses isolated Worker `linsumi-cloud-monitor-staging`, Monitor D1 `04a35c15-4d76-4f1b-bf21-152a57b8dd2a`, registry D1 `10e55a47-2709-402a-b301-2a4792adefe6`, URL `https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev`. Pre-migration backup: `cloud-monitor/.backups/staging-monitor-pre-ai-jobs-2026-10-28-0701.sql`.

## Evidence on Windows

Environment: Windows `win32/x64`, Node `v26.5.0`, PowerShell, branch `v4`.

| Status | Command / test | Expected and observed |
|---|---|---|
| PASS | `cd extensions/ai-runner-v4; npm test` | Proxy, budget, tool assertions, cancel/resume/lock regression all pass. |
| PASS | `cd cloud-monitor; npm test` | 33 Worker/Monitor tests pass, including `ai-full-e2e.test.mjs`. |
| PASS | `cd cloud-monitor; npm run test:ai-ui` | Local browser → D1 adapter → signed Agent → Runner → MockCodex → real MCP → browser. `realMcpCalls=1`. |
| PASS | `cd cloud-monitor; npm run test:ai-staging` | Live HTTPS staging: migration applied, Worker deploy `a4638323-e502-45e3-91da-1bdc134f8c11`, Dashboard login, signed PC Agent, MockCodex, isolated `MCP_GATEWAY_TEST_MODE` Gateway, real `folder_list`, D1 job/events, security/recovery matrix, desktop + mobile viewport. Sample job `1d9a4165-48a3-4034-a5ff-b0449831c3ff`, provision device `793aa92f-4c7b-42a4-ba4d-9f0f21e97576`, monitor device `69361d0c-371f-461f-98c0-2fe0ea3629ba`, `mcpCalls=1`. |
| PASS | `powershell.exe -File packaging/build-v4.ps1` | V4 ZIP built with SDK/CLI `0.164.0`. |
| PASS | `powershell.exe -File packaging/test-v4.ps1` | ZIP checksum, bundled Python, offline provision, doctor `--check`, supervisor smoke. SHA-256: `283add8d84e726019000e0d6cc80408eb9d0355bd0e4e07d5e6cf8c04be1bd93`. |
| FAIL | Broad legacy installer suite (eight named files) | 24 pass, 3 fail, 4 skip (unchanged; not V4 package PASS). |
| NOT_TESTED | Inno Setup EXE, full V2 base setup, Windows login/reboot on clean PC | Inno absent; staging provisioner alignment still pending for full install. |
| NOT_TESTED | Physical phone on staging URL | Mobile **browser emulation** PASS; **physical-phone E2E NOT_TESTED**. |
| NOT_TESTED | Real Codex SDK/API | Requires separate paid approval and budget. |

Staging deploy commands (2026-10-28):

```powershell
cd D:\Projects\mcp\cloud-monitor
npx wrangler d1 execute linsumi-monitor-staging-db --remote --config wrangler.staging.toml --file migration-ai-jobs.sql --yes
npx wrangler deploy --config wrangler.staging.toml
npm run test:ai-staging
```

`migration-ai-jobs-stabilization.sql` was **not** applied (fresh `migration-ai-jobs.sql` already includes stabilization columns).

## Stabilization changes

Unchanged from prior delivery; validated on live staging D1/Worker for AI Jobs paths (cancel, resume+approval, lease expiry → `needs_review`, replay rejection, cross-user deny).

## Skills & library runtime (2026-10-28)

| Status | Item | Evidence |
|---|---|---|
| PASS | 10 LinSuMi skill packs + validator | `npm run skills:validate` |
| PASS | Master skill manifest + installer/doctor integration | `npm run skills:manifest:validate`, `npm test` (manifest/rollback suites); [SKILL-MANIFEST-REPORT.md](SKILL-MANIFEST-REPORT.md) |
| PASS | Skill provision into workspace `.agents/skills` + isolated `CODEX_HOME/skills` | `runtime/skill-installer.mjs`, `buildCodexClient()` |
| PASS | Library smoke (Excel, Word, PDF, PPTX, image, data, git) | `npm run runtime:smoke` with venv at `LINSUMI_V4_LIBRARY_DIR` |
| NOT_TESTED | Codex model auto-selects skills | `MODEL_SKILL_SELECTION_NOT_TESTED` — PENDING PAID E2E |
| PASS | Offline wheelhouse inside V4 ZIP | `build-python-bundle.mjs`, 39 wheels, embed 3.12.7, `virtualenv` fallback; `bootstrap-venv.mjs` offline PASS |
| PASS | Skill & library stabilization (Steps 1–6) | [SKILL-LIBRARY-STABILIZATION-REPORT.md](SKILL-LIBRARY-STABILIZATION-REPORT.md) |
| PARTIAL | Dashboard PC readiness | User status from `/api/devices/:id/status`; admin PC list when env configured |
| PASS | Phase 7 auto-update (local) | `cloud-monitor/test/release-update-e2e.test.mjs` — sign, publish, device check, patch apply/rollback |
| BLOCKED | R2 artifact hosting | Use external HTTPS `artifactUrl`; new R2 bucket needs approval |
| NOT_TESTED | Staging Phase 7 E2E | Migration SQL ready; Worker deploy not run in this pass |

Details: [SKILLS-AND-LIBRARIES.md](SKILLS-AND-LIBRARIES.md).

## Remaining gates

1. **Production:** do not deploy AI Jobs migration or V4 Worker to production D1 from this branch without release review.
2. **Full Windows installer:** Inno EXE, base provisioning against dedicated staging Monitor/provisioner hostnames, login/reboot matrix.
3. **Real Codex:** explicit approval for `gpt-5.6-terra`, job budget, one paid turn E2E on staging or isolated env.
4. **Physical mobile:** optional real-device check against staging URL.

The user's untracked `extensions/ai-runner/` directory and packaging acceptance artifacts were left untouched.
