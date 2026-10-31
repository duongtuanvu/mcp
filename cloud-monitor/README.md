> Actual PC acceptance 2026-10-26: full setup.cmd and idempotent rerun PASS in a clean R4 folder alongside the original, with human UAC/credential entry. Installed user startup recovered GUI/Monitor/dashboard after stopping only R4 agents. No Windows reboot or clean-OS reset was performed. See LIVE-STATUS.md for evidence and remaining limits.

# LinSuMi Cloud Monitor

The V2 installer automatically creates/reuses an account and opens an authenticated cloud dashboard. The first screen requires a new username and password. Saving them rotates the session and keeps the user signed in. No pairing code or environment flag is required in the normal setup path.

Release: https://linsumi-monitor-v2.duongvu291088.workers.dev
Staging: https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev

See LIVE-STATUS.md for exact verification and remaining Windows acceptance. Earlier PHASE documents are historical.

## Interface

The reference-based dashboard has Home (screen plus five recent steps), Activity (full recent list and filters), AI (active calls), Devices (PC list), and Settings (masked MCP URL/token and account/security). Light/dark theme persists on this browser. The PC selector sits above the unframed image; fullscreen is inside the image. Logs show time/date on the right, immediately before the vertical three-dot detail control. Fullscreen immediately presents a landscape viewer, attempts native orientation locking and falls back to CSS rotation when unavailable. The image fills the fullscreen viewport; controls overlay it. Settings reuses the original illustrated ChatGPT/Claude/Cursor V2 guide, including its working tabs and selected-PC Cursor JSON. The OAuth passphrase remains in the local PC Control Center. The screen selector and fullscreen control are functional; leaving Home stops Live (press Play to restart), suspends screen requests and discards the displayed frame. Desktop uses a two-column workspace; phone uses the stacked layout and fixed bottom navigation.

## Account and device APIs

- POST /api/setup/enroll consumes a signed, independently attested one-use PC claim. It encrypts the dedicated MCP client token and creates a restricted initial account. Reruns require the same locally protected setup access key and preserve ownership.
- POST /api/setup/session consumes a 180-second one-use browser ticket. The ticket arrives in a URL fragment; the UI removes it before exchanging it. No temporary password is exposed or saved.
- POST /api/setup/credentials requires both a different username and a new 18–128 character password. Atomic session rotation revokes the old cookie and issues the replacement in the same response.
- GET /api/connections returns owned PC URLs and token availability. POST /api/connections/:deviceId/reveal requires completed initial credentials and returns only the caller's PC token.
- Existing login, legacy first-password change, recovery, signed device attach and identity recovery remain available.

## Screen sharing

The independent user-session screen agent obtains a signed 45-second device lease and checks viewer demand. It captures at approximately one frame/second only after the account owner presses Play on Home and the PC is unlocked. Entering Home does not start a stream. Tapping the image reveals Pause; pressing it removes that viewer, clears its image immediately and stops capture when no other authorized viewer remains. Leaving Home or hiding the tab stops that viewer too. No floating PC indicator is launched. Local consent remains a master override. Frames are JPEG, at most 1280px wide and 384 KiB, uploaded over HTTPS. A per-PC Durable Object holds only the latest frame in RAM; no screenshot history, D1 blob or file is written. No control commands are accepted. Viewer APIs verify account ownership on every request. Identity recovery invalidates the previous lease when a new identity is observed; leases also expire quickly.

The dashboard stops image requests and discards image memory on logout or tab hide. Paused, locked, unavailable and stale frames are cleared. Screen sharing requires an interactive Windows user session; Core MCP retains its existing service model.

## Friendly activity

Signed protocol v3 adds only a validated application/action enum, an optional Excel A1 cell/range and an actual verification flag. Gateway strips optional _monitor context before forwarding tool arguments. Observe always describes inspection; ordinary desktop typing does not prove a cell value changed. No prompt, entered text, paths, commands or tool results are uploaded as activity metadata. Client categories are self-declared, sessions are salted anonymous labels, and reporting is bounded best effort.

Protocol/consent v1 and v2 remain supported. Missing consent is disabled. The normal installer now writes v3 consent with a sharing notice and automatically enables the requested Monitor feature. Reruns preserve the user's Pause. Monitor-Control.cmd is an optional local Pause/Resume control, not an activation prerequisite.

## Cloud and credentials

wrangler.release.toml uses its own Monitor D1 and Worker. The existing provisioner's D1 is only a trust source, wrapped by readonly-registry.mjs which exposes SELECT/first/all and rejects writes. No existing provisioner Worker, DNS route, tunnel or MCP service is modified. Staging uses two isolated test databases instead.

MONITOR_VAULT_KEY is a 32-byte base64url Worker secret used for AES-GCM token encryption with device-bound additional data. Never rotate it without migrating encrypted tokens. No cloud admin secret is shipped. Local setup keys/token/recovery code use CurrentUser DPAPI plus user/SYSTEM file ACL; the Gateway receives a named client token hash, preserving other client entries.

Fresh Monitor D1 migration order: schema.sql; migration-device-ownership.sql; migration-device-proof.sql; migration-activity-events.sql; migration-account-recovery.sql; migration-authenticator-2fa.sql; migration-activity-live.sql; migration-oneclick.sql. Apply ALTER migrations once, exclusively to Monitor D1. Release runs daily seven-day activity retention. Keep additive schemas on code rollback. Authenticator 2FA uses the existing MONITOR_VAULT_KEY; apply this migration to Monitor D1 BEFORE deploying the new Worker. Keep that vault key stable or the encrypted TOTP seeds become unreadable.

## Validation

npm test runs 31 focused Monitor tests, including explicit Play/Pause, viewer expiry, delayed-request ordering and lease revocation. Gateway has 16 regression tests. Explicit runners test/live-ui-e2e.mjs and test/setup-ui-e2e.mjs use disposable test-mode Gateways, device identities, databases and Chrome profiles; set MONITOR_PLAYWRIGHT_MODULE to an installed Playwright module. The screen browser fixture uses synthetic images. test/oneclick-http-e2e.mjs targets only prepared loopback/staging fixtures and validates actual Workers/D1/Durable Object behavior. Do not run these through broad auto-discovery or against the production registry.

Full setup.cmd and an idempotent repair run passed in a clean R4 folder on the existing Windows PC, including human UAC and credential entry. User-logon startup was exercised without rebooting. A clean Windows OS/VM, actual reboot/lock/unlock and physical-phone acceptance remain separate. Do not run the full installer over D:/mcp. The portable ZIP contains PC runtime modules only; no Monitor backend, migrations, credentials, tests or profiles.

## V4 attachment rollout (private R2)

The React Chat upload path requires an R2 bucket in the **same Cloudflare
account** as the Monitor Worker, as well as its own D1 metadata migration.
Set these up **before** deploying the updated `v4` Worker.

| Wrangler config | Private R2 bucket |
|---|---|
| `wrangler.toml` (dev) | `linsumi-ai-uploads-dev` |
| `wrangler.staging.toml` / staging template | `linsumi-ai-uploads-staging` |
| `wrangler.release.toml` (product) | `linsumi-ai-uploads-product` |

Example for the operator who manages Cloudflare product:

```bash
cd cloud-monitor
npx wrangler r2 bucket create linsumi-ai-uploads-product
npx wrangler d1 execute <PRODUCT_MONITOR_D1_DATABASE_NAME> --remote --file=./migration-ai-uploads.sql
```

The D1 command's database must be **the Monitor DB binding `DB` for that
environment**, never the separate provisioner registry DB. Do not run on
product before testing staging and confirming backup/rollback. R2 must remain
private: never enable a public bucket domain or issue signed browser URLs.

Uploads: 8 MiB/file, 5 attachments/job, 20 MiB/job; extensions and magic bytes
are checked server-side. Browser requests require an authenticated same-Origin
session. Agent downloads require a signed, nonce-protected device proof,
valid agent session, matching job/device/owner, and a live job lease. All PC
downloads re-check SHA-256 before writing into the job workspace. Rejected
or timed-out transfers cannot run Codex with missing files. R2 data expires
after 1 hour if not sent, 7 days if linked to a job; the daily scheduled
handler deletes expired objects.

This code does **not** provision buckets or apply migrations automatically,
and has not been deployed to product as part of this change.
