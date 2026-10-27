# Current release — Home Play/Pause, 2026-10-27

Home starts stopped with centered Play. Explicit Play enables an owner-authorized viewer; tapping the image reveals Pause, which clears the image and stops that viewer. Leaving Home, changing PC, hiding the tab or logging out also stops viewing; Play is required to resume. Other authorized active viewers remain independent. The PC no longer launches a floating Monitor indicator; the capture helper closes when demand ends. Local consent and locked-desktop safeguards remain. Latest-frame JPEG stays in RAM only.

The redesigned responsive dashboard has light/dark themes, automatic landscape fullscreen with fallback, 5 real newest Home events above mobile navigation, full Activity view, right-hand time/date before the three dots, Settings MCP URL/token and the original illustrated ChatGPT/Claude/Cursor guide. AI shows current actions; an embedded AI chat and multi-PC execution router have not been implemented.

Verified:31 Monitor and16 Gateway tests; setup/DPAPI/browser and Gateway/browser E2E; fresh isolated local two-D1 migrations with actual workerd/Durable Object. Cases include default no demand, explicit Play/Stop, owner/CSRF, watcher expiry, Stop-before-Play, late upload/lease invalidation, mobile controls/5 visible logs, fullscreen and guide regressions. Physical phone and actual OS lock/reboot were not performed.

Dedicated Monitor deployed version eb2ca411-f57b-4a5f-a662-c46293066ba9, with all four hosted assets and health verified. Actual R4 updated only Screen Agent/setup notice; old widget/capture stopped, new idle agent ready without capture helpers. Original MCP and other R4 services/tunnels/configuration remain unchanged. No database schema or vault-key change. Portable package:134 files,36 required,217891 bytes,SHA256 3e58d0320ca302ed77e3a1aa4331fe77f4ba93dc88d1383e9195064e323c872b. The full installer was not rerun for this UI/Live update.

Earlier sections below describe historical releases.

---

# Automatic landscape fullscreen and original V2 guides — 2026-10-26

Latest user steering explicitly requires automatic landscape on the fullscreen click, timestamps on the RIGHT before the three dots, and reusing the existing illustrated V2 guide rather than rebuilding it. Implemented immediate CSS portrait-to-landscape viewer rotation, best-effort native fullscreen with landscape orientation lock, complete viewport coverage and cleanup on exit/logout/view change. Mobile fullscreen API absence is handled by the same CSS viewer; there is no manual-rotation prerequisite. The selector overlays the top left, sharing state overlays the top right, and fullscreen/exit overlays the bottom right. Fullscreen maps the entire PC image into the viewport (object-fit:fill) to meet the requested full coverage without cropping PC content; normal Home retains native image proportions.

Copied the existing ChatGPT Web, Claude Web and Cursor/Cloud guide markup and CSS illustrations from extensions/dashboard/index.html/style.css into Settings. Preserved all 12 visual illustrations and original steps; scoped the styles, carried over accessible tabs/keyboard behavior and the Cursor config/copy button. The selected owned PC URL fills the guide config/mock fields. An explanatory note distinguishes Monitor MCP token/account password from the OAuth passphrase available only in the PC's local V2 Control Center. No passphrase is uploaded or fetched by Monitor. The original local dashboard is unchanged.

Acceptance: setup-browser flow with disposable account/DPAPI/screen and Gateway-to-browser lifecycle/filter/privacy passed. Verified auto landscape while portrait, actual landscape viewport resize, edge-to-edge geometry, image fill, overlay control positions, native fullscreen exit, no-Fullscreen-API CSS fallback and Escape cleanup. Verified right timestamp before dots, three original guide tabs/12 illustrations, selected PC URL in Cursor config and Settings fit at 320/390px, plus normal Home at 320/360/390/768/1365px. Screenshots use a synthetic spreadsheet only. No physical iPhone/Android test was performed; browser emulation and fallback were tested.

Dedicated Monitor deployed: 5f8812cf-686f-4f04-b1eb-f0d9d5b2275d; prior version 915c6d90-9432-4176-bbd1-b170d3bbfc9e. All four hosted assets match source and health passed. Backend/schema/vault key, original MCP and R4 services/config/ports/tunnels unchanged. No automatic GitHub push. Rollback: cloud-monitor/.backups/ui-landscape-guides-2026-10-26.

---

# Monitor UI refinements — 2026-10-26

User-requested refinements are implemented and deployed. Removed the PC panel border, background and shadow, and removed the forced 4:3 letterbox so the image uses its native ratio. PC selector is in a toolbar above the image; fullscreen remains inside the image canvas. MCP URL/token connections are now under Settings, with existing masking/reveal/copy behavior preserved. Log time and date occupy the LEFT column per the user's explicit text (the attached reference showed them on the right). Replaced each log chevron with vertical three-dot detail control; metadata shows client and PC, while duration remains in expanded details.

Browser acceptance passed at 320/360/390/768/1365px, including computed no-border/no-background checks, selector-above-image and fullscreen-within-image geometry, left timestamp/date formatting, dot control, Settings token masking/reveal, theme, navigation, Pause/owner isolation, logout and screen polling privacy. Gateway-to-browser lifecycle/filter/privacy also passed. Screenshots use a synthetic spreadsheet and disposable signed events only.

Dedicated Monitor active version 915c6d90-9432-4176-bbd1-b170d3bbfc9e; previous version 4965138b-55aa-4234-a0ac-da0e5a756570. All four hosted assets match source; backend source unchanged. No schema, vault key, original MCP or R4 runtime/service/port/tunnel changes. No automatic GitHub push. Source rollback: cloud-monitor/.backups/ui-refinements-2026-10-26.

Changed: cloud-monitor/public/{index.html,style.css,app.js}, cloud-monitor/test/setup-ui-e2e.mjs. Portable PC runtime/ZIP unchanged.

---

# Reference UI implemented — 2026-10-26

Implemented the user's supplied mobile reference in the existing Monitor. Soft light surfaces, LS branding, theme switch/profile, screen overlay PC selector/fullscreen, timestamped colored-icon timeline and five-item bottom navigation. Home shows the screen and five recent events; Activity exposes all returned events/filters, AI shows active calls, Devices contains PC selection and masked MCP URL/token, Settings contains account/logout/linking/recovery. Devices replaces the reference's Files item because the read-only Monitor has no file-browsing API. No placeholder controls or fabricated production activity.

Light/dark themes persist locally. Fullscreen has a mobile fallback. Screen image requests stop and image memory clears when leaving Home, hiding the tab or logging out. Expanded timeline details survive refresh; events display by event time and existing verification limits remain intact.

Validated: 27 Monitor tests, setup/browser flow with actual disposable Windows DPAPI, token masking/reveal, signed synthetic screen, Pause/owner isolation/logout, every new navigation control, fullscreen, persisted theme and no horizontal overflow at 320/360/390/768/1365px. Real test-mode Gateway-to-browser lifecycle/filter/isolation also passed. Browser images in task outputs use a synthetic spreadsheet and disposable signed activity, not the user's desktop. One initial test assertion counted the agent's demand requests as viewer requests; the corrected counter measures only viewer status/frame routes.

Dedicated release Monitor deployed and all four hosted asset bodies matched local source. Active Worker version 4965138b-55aa-4234-a0ac-da0e5a756570; previous version 9e216625-c91e-4455-9780-0f69e66bfd6f retained for rollback. Backend source, D1 schemas/data, vault key, original MCP and live R4 services/ports/tunnels were not changed. No new GitHub push was made for this UI request.

Source changes: cloud-monitor/public/{index.html,style.css,app.js,screen-view.mjs}; adapted/extended test/{setup-ui-e2e.mjs,live-ui-e2e.mjs}. Source rollback: cloud-monitor/.backups/ui-reference-2026-10-26. The portable ZIP remains valid: only hosted UI and test files changed, with no PC runtime changes.

---

# Actual R4 setup acceptance — 2026-10-26

Latest user instruction explicitly authorized replacing R3 while preserving the original D:/mcp. R3's own MCPAllInOneV2Core service was retired after a protected configuration/identity backup in cloud-monitor/.backups/r3-before-r4-2026-10-26. Its old directory is retained for rollback. No original MCP service/tunnel/AI-client config was replaced.

The verified portable ZIP was extracted to D:/MCP-V2-ZIP-TEST-R4 with no runtime, dependencies or device identity. The actual setup.cmd was run as the interactive user with MCP_V2_PARALLEL_TEST=1. It installed npm/Python/Windows-MCP dependencies, passed its checks, selected 8386, registered a new PC/tunnel, installed LocalService Core (human UAC), started the GUI/dashboard, enrolled Monitor and opened real Chrome already signed in. The human set both username/password directly; the agent did not enter or learn the password. The login stayed active and the real screen decoded as 1280x720.

Final setup/repair exit code: 0. Rerun kept the same device, port, tunnel and account. Actual local and public HTTPS both exposed 53 tools. Public HTTPS read_source_file/folder_list/desktop Health/Observe/Finish succeeded; friendly task events appeared on the actual account dashboard. Token reveal/hide passed without logging token values. Pausing the local consent path cleared the image/src and showed paused on the real web page; resume returned sharing. This tests the Pause path; the native button itself was not clicked by automation.

Fixed two acceptance findings: parallel installs now persist their private dashboard port and install user-logon startup for GUI/Monitor; the launcher reuses healthy agents. A healthy Core owned by the exact same root and LocalService identity now takes a read-only repair path without repeating UAC. Foreign service paths/accounts still fail closed. An earlier repair attempt had a canceled UAC, then the corrected rerun passed.

User-session startup was tested by stopping only verified R4 GUI/Monitor/dashboard process trees and launching the installed logon VBS. GUI/Monitor/dashboard recovered; repeated launch kept the same agents. Core and original MCP remained ready throughout. Windows was NOT rebooted/logged off because the original MCP must remain running. This is a clean installation folder on the existing PC, not a clean Windows OS/VM test. Physical-phone and actual lock/unlock/reboot acceptance remain separate.

R4: https://pc-781cbfc2f6f94960813fbba3440a3696.linhsumi.io.vn/mcp; port 8386, local dashboard 18888. Release Monitor active version 9e216625-c91e-4455-9780-0f69e66bfd6f. Only R4's normal provisioning request created its own new registry/tunnel; no manual D1 changes to existing production device rows or original tunnel/Worker/DNS were made. Monitor upgrade preserved its D1 and encryption key.

Final ZIP: 135 files, 219364 bytes, SHA256 13d0c260294c206d0f495f66b4ee25e5c56d64aefcd6e5bb3263cff23a74c0fb. Required components, every entry hash, sidecar passed. Original port 31876 ready, all 4 baseline protected source/client file hashes unchanged. Backup .backups/oneclick-2026-10-26 contains source originals/hashes. Earlier status sections below are historical.

---

# Monitor one-click integration — 2026-10-26

Implemented in D:/mcp-all-in-one-v2. User explicitly requires automatic activation during setup, with a visible Pause control; this supersedes the earlier optional/manual consent onboarding. Original D:/mcp and running D:/MCP-V2-ZIP-TEST-R3 were not upgraded, modified or restarted.

## Result

setup.cmd retains the existing dependency/provisioning/Core/GUI flow, then runs setup-monitor.mjs. It creates a protected per-user setup identity and a named MCP token, consumes a signed attested claim, creates/reuses the Monitor account, and opens the browser with a one-use login fragment. First login requires both a new username and password, then stays signed in. Dashboard shows MCP URL/masked token, live screen and friendly task steps side by side. Setup needs no manual pairing code, Monitor Control click or environment flag. Windows may still request UAC for the existing Core service installation.

The independent screen agent starts at user logon, displays a passive visible indicator, captures only under viewer demand and respects Pause/lock. New v3 log context contains only safe action categories and optional Excel cell/range. Observe does not report an edit; unverified desktop typing explicitly says the target data is not yet confirmed.

## Cloud resources

- Release Worker: linsumi-monitor-v2, https://linsumi-monitor-v2.duongvu291088.workers.dev
- Active release version after secret initialization: 89729aa6-8379-491d-b335-96f9a2fab675. Code upload version: 6c745ee9-ade9-4a09-9edb-3048d697171a.
- New Monitor D1: linsumi-monitor-v2-db, 484d61f0-e32e-403d-b30f-aaa078399e18. Seven migrations initialized. Daily retention cron 03:00 UTC.
- Existing mcp-device-provisioning D1 is bound only as PROVISION_DB, passed through a SELECT-only adapter with no write APIs. No statement was executed to mutate that registry; no existing provisioner Worker/DNS/tunnel changes.
- Staging Worker: linsumi-cloud-monitor-staging, version 5d53b8b1-597a-454d-95be-dd7d5609ed44, uses isolated Monitor/registry D1s. Final HTTP fixture records were removed with scoped deletes. Hashed quota metadata can remain.
- MONITOR_VAULT_KEY was generated directly into each Worker secret, not printed or stored locally. Do not rotate it without token migration.

## Verified evidence

- 27/27 Monitor tests and 16/16 Gateway tests.
- Real test-mode Gateway -> signed v3 HTTP event -> Worker/SQLite -> isolated Chrome. Observe with an A2 write hint correctly displayed inspection. Client filter, completion, ownership and logout polling passed.
- Real setup client with concurrent first runs and a temporary PC: preserved other MCP client hashes, preserved Pause on rerun, created one account, opened one-use browser login, removed fragment, forced both credentials and kept the rotated login. Actual Windows DPAPI round trip passed.
- Desktop/mobile browser: masked token/reveal, decoded synthetic live JPEG, friendly A2 log, truthful unverified completion, no capture without indicator, Pause clears screen, cross-owner denial, logout clears image/token and stops requests. Screenshot artifacts contain synthetic test content, not a recording of the real desktop.
- Actual Windows passive indicator and read-only native capture helper passed. A 65,464-byte JPEG stayed in RAM and was neither saved nor uploaded. Windows scripts parsed; packaged VBS validation passed with no agent start.
- Fresh isolated local D1 migrations plus real workerd/Durable Object HTTP passed. Legacy pairing/password/recovery HTTP still passed.
- Actual cloud staging D1/Worker/Durable Object passed enrollment/credentials concurrency, one-use tickets, session rotation, token encryption/reveal, signed screen leases, replay denial, image/Pause authorization, v3 A2 context and idempotent setup. Final fixture cleanup verified.
- Release health/static assets/JavaScript MIME and initialized DB queried successfully. Release users/devices/connections were 0 at verification; no real PC was enrolled by this task.
- Portable ZIP: 133 files, 35 required components, all entry hashes and sidecar checksum passed; 56 packaged relative imports resolve. ZIP SHA256: 5ea5f259278d6394ec54ac4af6eae797509412c5a87576579ea072ffc140da1a, 217407 bytes.
- Read-only checks after work: original port 31876 and R3 port 8386 both responded ready=true.

## Acceptance still required

Run the complete extracted setup.cmd on a clean Windows PC or VM; verify UAC/service permissions, actual per-PC enrollment on the release endpoint, reboot/login startup, lock/unlock/Pause, actual AI client cell edits and a physical phone/network. The existing production PC was intentionally not used for a full installer run because it hosts protected MCP/R3 installations. Browser/mobile and screen transport tests used disposable fixtures; do not call this full clean-PC/reboot acceptance.

The agent sends approximately one frame/second, not a video stream. Metadata is best effort, 120 events/device/minute with 7-day retention; polling 4 seconds, heartbeat 15 seconds, stale threshold 45 seconds. Provider identity is self-declared. GUI sharing is unavailable before interactive login; Core MCP is independent.

## Rollback and boundaries

Source backup: cloud-monitor/.backups/oneclick-2026-10-26 with original files, SHA256 manifest and ROLLBACK.md. Restore only files in that manifest after checking current hashes; leave additive Monitor SQL intact. Prior staging code version was 55a2de6f-7e24-4d01-902f-f580e6d9fc2f. A rollback must account for new initial accounts and encrypted connection records; do not rotate encryption keys or drop tables.

The release Worker/D1/DO namespace are new dedicated resources. Disabling that Monitor or rolling back its source must not change the provisioner, registry contents, D:/mcp, R3, existing ports/services/tunnels or GitHub. A customer can Pause locally without changing MCP. No production data cleanup was performed.
