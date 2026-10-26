# Cloud Monitor Phase 3 — Read-only AI tool activity (2026-10-26)

## Scope implemented in isolated V2 source
- New Monitor-only migration `migration-activity-events.sql`: tool-name/outcome/duration metadata only, owner and device IDs, bounded 7-day retention.
- `src/activity-api.mjs` routes:
  - `POST /api/activity/events`: ECDSA P-256 signature from currently linked device key, exact signed metadata and timestamp, key re-attestation via separate Provisioner D1, one-time event ID, per-device 120/min rate cap, max 4 KiB body.
  - `GET /api/activity/events?limit=30[&deviceId=...]`: requires a valid owner session with completed password change; all reads scoped to owner IDs in SQL, max 50 records per request.
- `src/activity-protocol.mjs`: deterministic signature message format, no prompt/results/arguments.
- `client/activity-reporter.mjs`: nonblocking best-effort PC publisher; only `toolName`, `ok`, `durationMs` accepted. No queue/backfill; <=2 concurrent HTTP requests; abort at 1800 ms.
- V2 Gateway checks an on-PC **consent file** via `cloud-monitor/client/activity-consent.mjs` for every new tool event. Default OFF, manual control in `Monitor-Control.cmd` -> `extensions/monitor-control.ps1`; enable requires human confirmation. No service restart needed for new events. Existing private audit is unchanged.
- Static UI shows owner-scoped event timeline with manual refresh. No screen recording.
- A daily scheduled cleanup handler was added to the Worker and a cron declaration to the development Wrangler config. NOT deployed.
- Portable installer packager adds the reporter + signature protocol (in addition to earlier pairing client/protocol). Monitor server, SQL, keys and local fixtures remain EXCLUDED from ZIP.

## Verified locally
- Phase 3 D1 migration in LOCAL Monitor database: **4/4 SQL statements PASS**.
- Real SQLite-backed Worker tests: **3/3 PASS**, including signed publisher, owner isolation, signature forgery, replay, expired timestamps, rotated/recovered key rejection, input allowlist, 7-day retention and intake limit.
- Complete regression: **12/12 PASS** (previous 8 + Activity 3 + Consent 1), with Node syntax checks and PowerShell parser PASS for setup/control.
- Wrangler 4.152.0 `deploy --dry-run`: PASS; three static assets + D1 bindings; **no deploy**.
- Clean V2 ZIP **124 staged files**, including manual PC consent GUI/launcher and client consent helper; backend/device secrets excluded. ZIP NOT installed.
- V1 (`D:\mcp`), running R3 (`D:\MCP-V2-ZIP-TEST-R3`) and production Cloudflare remain untouched.

## Deliberately not done
- No screenshot/screen capture, audio, prompts, tool args, outputs, paths or credentials uploaded.
- No live production/real-device monitoring; operator flag is OFF by default and Monitor Worker not deployed.
- **Activity real local Wrangler HTTP E2E PASS** with two separate local D1 bindings: signed event, replay rejection, fake-signature rejection, authenticated owner timeline, second-account isolation and static UI. Not Cloudflare remote staging.
- No remote controls, no Multi-PC router (deferred by user).
- End-to-end installed Windows service consent UX, account recovery, and live mobile browsing still pending.

## Next safe work
1. Run actual interactive consent UI and installer on a disposable Windows V2 clone; GUI built but not manually clicked/tested.
2. Add safe account recovery and concurrency/security checks in remote staging. No production calls.
3. Add privacy-preserving event labels/filtering on dashboard as needed; confirm retention sweep and cross-account isolation on remote staging D1.
4. Only after consent design: optional screenshot capture with visible on-PC indicator, per-account authorization and short retention; no remote control.
5. Production Cloudflare deployment requires explicit release authorization.
