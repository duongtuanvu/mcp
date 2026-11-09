# LinSuMi V4 — Phase 7 Auto-Update & PC Health Report

Date: 2026-10-28. Branch: `v4` (local implementation; commit pending). Baseline: `ba705ea`.

## Summary

| Area | Status |
|------|--------|
| Release manifest + Ed25519 verify | **PASS** (unit + Worker) |
| Admin publish / pause / revoke API | **PASS** (local D1 tests) |
| Device-signed update check + health report | **PASS** |
| Windows Update Agent + Helper | **PASS** (patch apply + rollback local test) |
| Full ZIP (~268MB) auto-swap | **NOT_TESTED** (patch-first MVP) |
| R2 artifact hosting | **BLOCKED** (needs approval; use HTTPS URL in manifest) |
| Live staging Worker deploy for Phase 7 | **NOT_TESTED** (no production/staging deploy in this pass) |
| Real Codex / OpenAI | **NOT_TESTED** (not used) |

## Trust boundaries

- **Admin:** `MONITOR_RELEASE_ADMIN_KEY` (32+ chars, server secret only) for publish/pause/revoke. Optional `MONITOR_ADMIN_USERNAMES` for Dashboard admin views. Private Ed25519 key never shipped on user PCs.
- **PC:** Pinned public keys in `extensions/ai-runner-v4/runtime/trusted-release-keys.json`. Device P-256 proofs for update check and health POST (same model as AI Agent).
- **User:** Read-only simplified status via `GET /api/devices/:id/status`; no technical doctor UI.

## Release schema

Implemented in `extensions/ai-runner-v4/lib/release-protocol.mjs` — fields: `releaseId`, `version`, `channel`, `platform`, `architecture`, `publishedAt`, `minimumSupportedVersion`, `artifactUrl`, `artifactSize`, `sha256`, `signature`, `signingKeyId`, `rolloutPolicy`, `updateType`, `healthChecks`, `rollbackPolicy`.

## D1 migration

`cloud-monitor/migration-release-health.sql` — tables: `linsumi_releases`, `linsumi_release_rollouts`, `pc_update_state`, `pc_health_reports`, `release_admin_audit`.

Apply on **staging D1 only** before enabling Phase 7 on staging Worker.

## Admin workflow

```powershell
# Staging example (after migration + env on Worker):
$env:MONITOR_URL='https://linsumi-cloud-monitor-staging....workers.dev'
$env:MONITOR_RELEASE_ADMIN_KEY='<staging secret>'
node cloud-monitor/scripts/publish-release.mjs path\to\unsigned-manifest.json
```

Pause/revoke: `POST /api/admin/releases/:id/pause`, `POST /api/admin/releases/:id/revoke` with admin key header.

## PC update lifecycle

States persisted under `{LINSUMI_RUNNER_DATA_DIR}/update/update-state.json`: idle → checking → available → downloading → verified → waiting_for_idle → applying → health_check → completed (or rolling_back / needs_attention).

Integrated in `pc-agent-core.mjs` (periodic check + health report). Apply delegated to `extensions/hybrid/update-helper.mjs` (fixed CLI flags only).

## Tests (free)

```powershell
cd cloud-monitor
node --test test/release-update-e2e.test.mjs
```

Covers: signature tampering, admin publish, device update check, patch apply + rollback, invalid signature rejection.

## Security negatives (tested)

| Scenario | Result |
|----------|--------|
| Tampered SHA-256 / signature | **REJECT** |
| Republish with invalid signature | **400 bad_signature** |
| Device proof required for update/health | **403** without valid session |

Not yet automated: cross-user device status, expired manifest replay, corrupt ZIP bomb, full power-loss simulation.

## Known limitations

- **Artifact hosting:** D1 stores metadata only; large ZIP must be hosted externally (R2 **BLOCKED** pending approval).
- **Full release swap:** Versioned install directories designed; current tests use **patch** bundles only.
- **Gateway doctor after update:** Optional skip via `LINSUMI_SKIP_POST_UPDATE_DOCTOR=1` in tests only.
- **Production readiness:** Requires staging E2E with real HTTPS artifact, migration on staging D1, and clean-PC login matrix — **NOT_TESTED**.

## Production readiness

**BLOCKED** until staging rollout E2E PASS with signed artifacts on approved hosting and Real Codex E2E remains separate gate.
