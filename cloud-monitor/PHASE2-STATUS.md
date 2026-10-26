# Cloud Monitor Phase 2 — Account-to-device ownership (2026-10-26)

## Implemented in isolated V2 source
- D1 migration `migration-device-ownership.sql` (8 statements, Wrangler local PASS)
- D1 migration `migration-device-proof.sql` (2 statements, Wrangler local PASS)
- Device API `src/device-api.mjs` imported by `src/worker.mjs`
- PC pairing client `client/request-claim.mjs` reads EXISTING `extensions/secrets/device.json` and signs a one-time challenge. Private key never leaves PC.
- Server API:
  - POST /api/device-challenges: generate short-lived challenge
  - POST /api/device-claims: verify signed challenge, return 10-minute 128-bit code
  - GET /api/devices: owner-only device list
  - POST /api/device-claims/approve: attach or recover a device using owner session
- Recovery reuses logical Monitor device ID and increments credential_generation. The previously bound key is replaced, while audit is kept.
- No MCP command execution or remote control in Monitor.

## Verified
- Wrangler local D1 Phase 2 migrations: 8/8 + 2/2 PASS
- Windows Node syntax and test suite: 6/6 PASS (Auth 3, device flow 2, PC signing client 1).
- Tests use Node's real SQLite engine with D1-compatible adapter; **NOT yet HTTP Worker/D1 end-to-end through Wrangler dev**.

## Important production blockers
- Currently a signature proves possession of the submitted key, not independent verification that this exact key is pinned in the existing provisioning D1. Before release, build secure read-only attestation/service binding to the provisioner registry. Never expose provisioning admin keys to installers.
- Bootstrap endpoint still requires a privileged server secret. First-install automatic account creation must be redesigned around approved registration/pairing without shipping any global secret to PCs.
- Setup is NOT wired to the PC client; no automatic account login or web UI.
- No user-facing Monitor login/dashboard, session recovery, background monitor streaming, or device telemetry yet.
- Live Cloudflare Worker/D1 not deployed, production D1 untouched; V1 and R3 untouched.
- Race/error handling and cross-account security require more negative and concurrency tests before release.

## Next
1. Securely verify the claim key against the already registered provisioning device identity (read-only attestations).
2. Implement first-install self-service account creation, returning-user login and device claim approval flow.
3. Add authenticated read-only Monitor dashboard and activity feed.
4. Integrate safely into V2 installer only after isolated testing; then package and validate against a COPY of R3.
