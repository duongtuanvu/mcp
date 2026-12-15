# StudyTV Gateway v0.6

Lightweight Cloudflare Worker + one SQLite Durable Object, using WSS.
Native TCL Android app keeps **one outbound TLS WebSocket**. No port forwarding,
PC, router changes, local public HTTP server, or AI runtime on TV.

The TV keeps the 30-second watching timer and offline quiz UI. The gateway
handles authentication, remote commands, selected grade and question banks.

## Endpoints (HTTPS)

Send `Authorization: Bearer <STUDYTV_ADMIN_TOKEN>` for every API call.

| Method | Path | Description |
|---|---|---|
| POST | /api/start | `{"minutes":5,"questions":5}` |
| POST | /api/stop | Stop learning, not the gateway |
| POST | /api/quiz | Force a quiz |
| GET | /api/status | TV online, selected grade, last status, last acknowledgement |
| POST | /api/banks/generate | Disabled (410); no runtime generation |
| POST | /api/banks/select | Select grade and level, e.g. {"grade":3,"level":"hard"} |
| GET | /api/banks | 15 grade/level entries with four subject counts each |
| GET | /api/banks/3?level=hard | Grade summary with per-level counts; the scalar fields default to medium |

Questions are static APK assets. Only the selection is sent to a TV. A paired
TV reports its bank revision over the existing socket. The v3 starter catalog
is fixed at 3,150 questions. A TV reporting v4 uses the separate checked-in
candidate index. No v4 APK is implied by this change. Unknown or older versions
get v3 reference counts with countsMatchReportedVersion=false. When offline,
the last reported version is used if known. This is not verification of an
installed APK. A replacement socket must identify its own revision.

After editing any bank, run npm run banks:sync from studytv-gateway to refresh
src/bank-counts.mjs, then npm run banks:check and node --test. Commit the index
with the changed assets. The indexer reads the file metadata and array lengths;
it cannot create questions. Never change the published v3 snapshot. Assign a
new bank version and preserve v4 separately before a subsequent content release.

## Deploy

The existing LinSuMi workers and branches are not modified.
This is a separate Worker named `studytv-gateway`.

1. Install Node 20+ and Wrangler and authenticate with the correct
   Cloudflare account (or set environment CLOUDFLARE_API_TOKEN).
2. In `studytv-gateway`, run `npm ci` if a lockfile is present,
   otherwise `npm install`.
3. Create two **different 32+ character random** Cloudflare secrets:

       npx wrangler secret put STUDYTV_ADMIN_TOKEN
       npx wrangler secret put STUDYTV_DEVICE_TOKEN

4. Deploy with `npx wrangler deploy`.
   Wrangler config binds `study.linhsumi.io.vn` as a Custom Domain
   and creates a new SQLite Durable Object.

5. On iPhone in VRLink ADB Shell, pair StudyTV once:

       am broadcast -a io.linhsumi.studytv.CONFIGURE_GATEWAY -n io.linhsumi.studytv/.QuizReceiver --es url wss://study.linhsumi.io.vn/ws/tv --es token YOUR_STUDYTV_DEVICE_TOKEN

6. Select the bundled grade and level from an HTTPS-capable client
   (iPhone Shortcuts > Get Contents of URL) with the ADMIN token.

NEVER commit tokens, share the device token with the iPhone client,
or reuse the LinSuMi admin token. The gateway only serves one TV
for this PoC. Commands while the TV is offline return HTTP 409,
not false success. Issuing a command returns HTTP 202 when handed
to the open socket; check /api/status.lastAck to confirm TV handling.

## Operational notes

- Do not expose the old `8765` HTTP port on the router.
- WebSocket reconnect is capped at 60 seconds.
- YouTube probe now runs **once every 30 seconds** (not continuously);
  video playback recognition can lag up to 30 seconds and may
  miscount a brief pause/restart occurring between samples.
- TV startup and Wi-Fi reconnection are handled by native foreground service.
- TV memory usage must be verified on TCL; Java-WebSocket is not used:
  OkHttp supports TLS and validates hostnames.
- Cloudflare account permissions, two Worker secrets, and a deployed
  Custom Domain are required before remote control works.

## Cloudflare Workers Builds

Production is linked to branch `studytv-poc-native` with the Worker name `studytv-gateway`. The gateway is isolated from all LinSuMi Workers.

Cloudflare Workers Builds: production branch `studytv-poc-native`; use isolated service `studytv-gateway`.

## Web Control page (StudyTV v0.7)

Open https://study.linhsumi.io.vn/ in Safari on iPhone, including over 4G/5G.
The page asks for STUDYTV_ADMIN_TOKEN, not the TV Device Token. It displays
Start, Stop, Minutes, Questions and a 5-column answer history table.
Search is server-side over question text, selected answer, and correct answer;
page sizes: 10, 20, 50. The page body does not scroll. Only the internal table
scrolls vertically/horizontally; pagination stays visible at the bottom.

`GET /api/history?page=1&pageSize=20&search=...` returns JSON:
`{items,total,page,pageSize,pages}`. Requires admin bearer token.

**History requires StudyTV v0.7 on the TV**. The older v0.6 APK does not emit
per-question events, so previous question answers cannot be reconstructed.
TV buffers up to 150 recent events on local storage while disconnected and
sends them when WSS reconnects; the gateway acknowledges unique IDs to
prevent duplicates. Data is kept for up to 90 days, capped at 5,000 rows.
SQLite runs on Cloudflare, NOT in TV RAM. A response row includes question,
selected answer, correct answer, answering duration in milliseconds and the
TV's question-presented timestamp; the page shows Vietnamese local time.

The front end never embeds the admin secret in its shipped HTML/JS. It only
stores the token in Safari sessionStorage and uses an Authorization header.
API control replies with 202 when sent; the page shows that this is not
proof of execution. Check /api/status.lastAck for confirmation.

## v0.9 — Direct user sign-up from TV, no pairing steps

- Install the APK on Android TV and select "Tạo tài khoản" or "Đăng nhập".
- Create an account with **username** and a password of at least ten
  characters including uppercase, lowercase, digit, and symbol. Display names
  are no longer collected; the TV and iPhone show the same username.
- Public registration does not require an admin token. Abuse control limits
  account creation by source IP address (Cloudflare connecting IP).
- The TV receives its own opaque 256-bit device token immediately after
  registering/signing in, then automatically establishes the existing WSS
  connection. TV only stores the device token; **never the password**.
- Sign in with the *same* username/password on https://study.linhsumi.io.vn/
  to control the TV and see its private answer history. No 12-character code,
  pairing action, or VRLink is required.
- Users have independent Durable Object rooms and separate answer histories.
  Changing the linked TV account clears unsent previous-user answers and resets
  the cached question bank; history already on the server remains associated
  with the original user.
- Browser session token expires after seven days and is only held in
  sessionStorage. The TV's device token is independent and can be revoked
  by a fresh TV login (which rotates the credential).
- Legacy admin/device credentials still work for older v0.6/v0.7 builds in
  the legacy primary-tv room, but are not part of new-user onboarding.

**Build caveat:** APK is debug signed at present; install-over-update may fail
when Android signing keys differ. Automatic installer updates are a separate
future release and require a stable signing key.

## v1.0.3 — simplified TV sign-in and remote focus

- The TV launch screen has only two actions: **Đăng nhập** and **Tạo tài khoản**.
  Essential Overlay / MediaSession / Usage Access permissions are requested
  after account authentication instead of appearing as separate main buttons.
- Navigation by TV D-pad highlights the focused action in yellow with a white
  border; quiz answers and the update prompt also use high-contrast focus.
- Signup needs only username and password. Existing accounts remain valid,
  while the iPhone dashboard displays the username instead of display name.
- Signed APK `v1.0.3` (versionCode 13) is published using the existing
  R2 update manifest and permanent signing certificate.

## v1.0.5 — Floating control and per-subject statistics

- Control inputs and Play/Stop live inside a compact bottom-right floating control on iPhone; existing controls are unchanged functionally, with a countdown and online status always visible.
- The dashboard shows correct/asked for Toán, Tiếng Anh, Toán tiếng Anh, Tiếng Việt, and overall accuracy. New TV telemetry records every displayed question, including those unanswered. Historical answers from earlier versions cannot be reliably assigned to subjects and are excluded from the new per-subject statistics; the previous answer-history table remains intact.
- The 90-day and 5,000-record limits apply to new displayed-question events as well.
