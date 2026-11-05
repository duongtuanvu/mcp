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
| POST | /api/banks/generate | `{"grade":3}` generates **1000 questions** (250 per subject) |
| POST | /api/banks/select | `{"grade":3}` selects existing grade; TV synchronizes |
| GET | /api/banks | List generated grade banks |
| GET | /api/banks/3 | Retrieve generated grade-3 questions |

Supported grades: **1, 2, 3, 4, 5**. Each has 250 math questions,
250 English, 250 English-math, and 250 Vietnamese. Math includes
reasoning, patterns, geometry, and word problems; Vietnamese is Unicode.
Correct answers are computed by validated templates, **not arbitrary
LLM output**. The generator test asserts each numeric result and
question uniqueness. Templates still need teacher review for
pedagogical quality and grade-appropriate wording.

Each subject is a separate 250-question record in Durable Object storage.
Only the selected grade is pushed to the TV (4 WebSocket messages).
The TV stores it on disk and loads it for a quiz. It comes with an
offline bundled grade-3 bank on first installation.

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

6. Create the grade bank and choose it from an HTTPS-capable client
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

## v0.8 — Accounts and paired TVs

Each user signs into https://study.linhsumi.io.vn/ using **username/password**.
The owner creates users with the old STUDYTV_ADMIN_TOKEN (kept out of the
public page). Passwords must have >= 10 characters, uppercase, lowercase,
digit and special character. The Cloudflare Durable Object stores only
PBKDF2-SHA256 password hashes with random per-user salts, never cleartext.
Access sessions are 7 days and their random bearer secrets are only
held in Safari sessionStorage. Logout revokes the stored session.

Users do not share history: each account has a different Durable Object
("user:<account_id>") containing its own TV WebSocket, question bank and
SQLite answer history. The old administrator token continues to access only
the legacy "primary-tv" data, never all user data. Existing answers are not
automatically reassigned to a newly registered user.

After login, choose "Ghép TV" to create a 12-character, one-use pairing
code expiring after 10 minutes. Enter it in the TV app, or on the iPhone
VRLink ADB shell:

    am broadcast -a io.linhsumi.studytv.PAIR_ACCOUNT -n io.linhsumi.studytv/.QuizReceiver --es code PAIR_CODE_FROM_WEB

The TV calls POST /api/auth/pair/claim over HTTPS to redeem the code and
receives an independent device credential. From then on its events,
status and quiz responses belong exclusively to that user's room.
The old shared device token is only for legacy installations; it does
not unlock account rooms. Pairing switches the TV to the new account
without uninstalling the app.

User APIs:
- POST /api/auth/register (admin bearer key required) -> username/name/password
- POST /api/auth/login -> username/password -> session token
- GET /api/auth/me (user session)
- POST /api/auth/logout (user session)
- POST /api/auth/pair/create (user session)
- POST /api/auth/pair/claim (one-time code, TV only)
- GET /api/history, POST /api/start, POST /api/stop etc. (user session)

Note: v0.8 is currently a debug-signed APK. **In-place auto-updating
must wait for a persistent signing key**, otherwise Android rejects
APK signatures from different GitHub runner instances.
