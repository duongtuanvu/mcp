# Monster Math — Camera Learning Web

Independent web game for elementary-school learners (grades 1–5). This project has **no runtime dependency on StudyTV, LinSuMi, their login systems or their Cloudflare services**. It occupies only the \`camera-learning/\` directory in \`duongtuanvu/mcp\`, with its own Worker, D1 database and authentication.

## Features

- **Parent account** (email + password, PBKDF2, HttpOnly session cookie): register/login/logout, password change, one-time offline recovery code, and self-service **account deletion** that erases every child's data.
- **Child profiles** (up to 8): name, **boy/girl** (drives the 3D hero in every scene), avatar, grade 1–5, level, subject, plus parent controls — **daily play limit** and **rest-break reminder**.
- **Four 3D game modes** (three.js, procedural, no external assets) reached from a 3D city hub: Battle Arena (question bank), Builder World, Dance Studio, Driving City.
- **Camera control, on-device only** (MediaPipe Hand + Pose):
  - *Fingers* answer mode: 1/2/3/4 fingers = A/B/C/D (for playing close to the phone).
  - *Whole-body* answer mode: left arm = A, right arm = B, both arms = C, crossed arms = D (for TV distance; counts as movement).
  - Punch to attack, both arms up to open the chest, dance poses, and **body steering** in Driving City (hold an imaginary wheel to accelerate, tilt it to steer).
  - Touch works everywhere as a fallback.
- **Gesture tutorial** on a child's first play (and any time from the city hub): seven short steps — stand in frame, fingers, left arm, crossed arms, punch, both arms up, steering wheel — with a lighting check, tips after 12 s, per-step skip, and a choice of answer style at the end.
- **"Too close" warning**: shoulder width (or palm size in finger mode) from the models already running is used to estimate distance; staying too close for 2.5 s shows a "step back" banner, says it once, and ignores gestures until the child backs off. Thresholds are heuristics — see `src/vision/proximity.mjs`.
- **Daily movement goal, day streak and sticker album**: every recognised body movement counts towards a parent-set goal (20/40/60/80 per day); reaching it pays a coin bonus, extends the streak and unlocks stickers (12 in total, by streak and by lifetime movements).
- **Auto level** (per profile, on by default): two battles in a row at 80%+ first-try move the subject up a level, two at 40% or less (or one at 20% or less) move it down; the parent's chosen level is the starting point and the report shows the level actually played.
- **Learning design**: answers are evenly spread over A–D and options are reshuffled every play; a wrong pick is crossed out; the first miss shows a *strategy hint*, the worked explanation only appears after the second miss; missed questions return in later battles until answered first-try; questions are **read aloud** (Web Speech, vi-VN / en-US).
- **Parent report** per child: play time per day (7-day chart + table), first-try accuracy by subject, sessions by mode, movement count, strongest/weakest topics, review backlog, last 30 sessions.
- **Sync & resilience**: coins, outfits, cars, houses, learning stats and the review queue sync to D1 (`profile_state`); finished sessions go through a local retry queue, so a dropped connection never loses a result; the camera pipeline restarts itself after interruptions; the screen is kept awake while playing.
- **Installable PWA**: manifest, icons and a service worker that caches the shell, AI models and question banks for offline play (API calls are never cached).
- Responsive UI and 16:9 game viewport optimized for landscape screen mirroring to TV.

## Local development

Node.js 22+, npm, HTTPS-capable camera (or localhost), compatible iPhone Safari/Android Chrome, and optional TV with AirPlay-compatible screen receiver.

\`\`\`sh
cd camera-learning
npm install
npm run bank:build
npm run vision:build
npm test
npm run build
npm run db:local
npx wrangler dev
\`\`\`

- Copy \`.dev.vars.example\` to \`.dev.vars\` and set a unique random 64-character \`AUTH_PEPPER\` (or use the Cloudflare secrets workflow below).
- The first build **downloads the official MediaPipe pose_landmarker_lite and hand_landmarker models** from Google's model repository and copies the WASM runtime from the installed package into \`public/vision/\`. These generated binaries are intentionally ignored by Git. Video frames are processed locally, not uploaded.
- \`npm run dev\` runs the Vite frontend; its /api proxy expects an independent Wrangler dev server on port 8787. Use \`npx wrangler dev\` after \`npm run build\` for the simpler one-process full-stack local test.
- If no backend/database is available, choose **Chơi thử không cần tài khoản** to test the game without persistent progress.

## Cloudflare deployment (Worker + D1)

Production runs as the Worker `monster-math-web` with the D1 database `monster-math-db` (binding `DB`, see `wrangler.jsonc`), served at <https://hoc.linhsumi.io.vn/>.

First-time setup:

1. `npx wrangler d1 create monster-math-db` and put the returned ID into `wrangler.jsonc`.
2. `npx wrangler secret put AUTH_PEPPER` — a long random value (e.g. `openssl rand -hex 32`). Never commit it.
3. `npm run db:remote` to apply every file in `migrations/`.
4. `npm run deploy`.

**Releasing a version that adds a migration — order matters:**

1. `npm run db:remote` **first**. Migrations are additive (new columns with defaults, new tables), so the Worker that is still live keeps working on the new schema.
2. Then deploy (push to the production branch, or `npm run deploy`). The new Worker requires the new columns; deploying it before the migration makes `/api/profiles` and `/api/results` fail.

| Migration | Adds |
|---|---|
| `0001_init.sql` | users, sessions, profiles, play_results, auth_limits |
| `0002_profiles_modes_state.sql` | `profiles.gender / avatar / daily_limit_min / break_every_min / auto_level`, `play_results.mode / moves`, table `profile_state` |

Static files get cache/security headers from `public/_headers` (hashed assets immutable, `sw.js` never cached). Camera access requires HTTPS. Registration is rate-limited per IP; for a wide public launch also add Cloudflare Turnstile or WAF rules.

**Do not deploy over** `study.linhsumi.io.vn` or `ai.linhsumi.io.vn`, and do not re-use other Workers, DBs, signing keys or sessions.

## Question-bank provenance

`scripts/studytv-generator.snapshot.mjs` started as a detached snapshot of StudyTV's generator (`studytv-gateway/src/question-generator.mjs`, blob `9a2500151df554a676c9355738bdbec600ccebda`) and has since diverged; it is a local content source, not a dependency. Changes made here (bank `version: 3`):

- The correct option is placed with a seeded shuffle. Before, every maths answer was **A**, English **C**, Maths-in-English **D** and Vietnamese **B**.
- Numeric distractors sit on both sides of the answer. Before, the answer was always the smallest number.
- The filler prefix ("During a Monday lesson in the classroom, …") moved out of the sentence into a `context` chip, and each question has a stable `id` (used by review and "recently asked").

5 grades × 3 levels × 4 subjects × 500 = 30,000 generated items, of which about **24,000 have distinct wording** (the rest differ only by scene label); a session never contains two items with the same sentence. Validation is structural (count, 4 distinct options, answer index, balance of answer positions) — **not a curriculum review**. Have a teacher audit grade fit and wording before marketing it as curriculum-aligned.

Builder, Driving and Dance draw their questions from `src/learning/learningEngine.mjs`, with fresh numbers every game.

## Camera and TV limitations

- **Best TV setup: a laptop with a webcam, connected to the TV by HDMI.** No mirroring latency, more processing power, and the camera sits right under the screen. Phone → TV mirroring (AirPlay / Miracast) works and needs no extra setup, but adds a few hundred milliseconds of delay (noticeable in Dance and Driving), heats the phone, and iPhones only mirror to AirPlay-capable TVs.
- Place the phone securely on a stand facing the child. Keep the browser foreground; the app keeps the screen awake while a child is playing.
- On iPhone use **Screen Mirroring/AirPlay** with a compatible TV/receiver, then turn phone landscape. An Android TV that only supports Chromecast does *not* automatically accept full iPhone AirPlay mirroring.
- Use the **Trước ⇄ Sau** switch in the game camera panel to change the iPhone's front/rear camera. Switching restarts only the camera/MediaPipe pipeline, not the current battle. The selected camera is remembered locally. Preview is mirrored only for front camera.
- Portrait mode still supports touch play, but wide TV mirroring works best in landscape.
- A still webcam does not show depth reliably: the punch recognizer primarily identifies visible **extension / outward movement**. Use touch as fallback, and calibrate thresholds with real devices.
- The app never records video; the browser needs camera permission. Existing family safety guidance, time limits and floor clearance still apply.
- The browser cannot silently enable iOS screen mirroring; users start mirroring in iOS Control Center.

## Security / data model

- Parent email login; passwords hashed with PBKDF2-SHA256 (salt + 240k iterations); server-side session token SHA-256 hash stored in D1; 14-day HttpOnly/SameSite cookie (Secure on HTTPS). Expired sessions and rate-limit rows are swept on login.
- Login/register/recovery rate-limited by purpose and IP-derived hash. The **32-character recovery code** is shown exactly once and replaced when used.
- Every profile, result, progress and state query is scoped to the signed-in parent; writes require a same-origin JSON request.
- Stored per child: nickname, boy/girl, grade/level/subject, avatar index, time-limit settings, session summaries (counts, coins, duration, mode, movement count) and the world-state JSON. **No camera images, landmarks or audio ever leave the device**; speech output uses the browser's own voices.
- Parents can delete a child profile (removes its results and state) or the whole account (`POST /api/auth/delete-account`, password required).
- The client sends summary counts; **these are not authoritative scores**. Before adding competitions, prizes or public leaderboards, validate answers server-side.
- Accounts are not email-verified. For a wide public launch add email verification and a parental-consent flow suited to your jurisdiction.

## Tests & constraints

`npm test` (Node test runner, no browser needed):

- question bank: counts, uniqueness, **answer-position balance**, numeric distractors, determinism;
- game rules: review/avoid selection, option shuffling, rewards incl. bonuses, hint-before-answer;
- finger engine: hold, debounce of misread frames, switching fingers after a wrong pick, release across questions;
- body engine: answers, arms out of frame, release across questions, steering signal, dance poses;
- mode content: randomised but valid Builder/Driving/Dance questions;
- progression: auto-level rules, daily goal, streak across days, sticker unlocks;
- proximity: sustained-reading and hysteresis behaviour of the too-close detector;
- **Worker + D1 integration** (`tests/worker-api.test.mjs`, via Miniflare): migration 0002 on a database that already has rows, profiles with gender, results by mode, progress report, state sync, cross-family isolation, CSRF refusal, profile and account deletion.

`npm run build`: generate banks, prepare WASM/models, TypeScript and Vite build. CI: `.github/workflows/camera-learning.yml`.

**Not covered by automated tests — verify on real devices before relying on it:** gesture accuracy with real children at real distances (finger counting beyond ~1.5 m, whole-body answers, body steering feel), the too-close thresholds on each camera (field of view differs between phones, tablets and webcams), whether the tutorial steps are easy enough for 6-year-olds, MediaPipe performance/heat on iPhone Safari and low-end Android, AirPlay latency, speech voices available on each device (vi-VN voice quality varies), Wake Lock behaviour in iOS standalone mode, and service-worker update behaviour after a deploy.

## TV Display Mode (iPhone AirPlay Screen Mirroring)

- In the game, enable the camera and use **📺 Chế độ TV**; the page switches to a landscape 16:9 game-only display with hero, enemy, questions, answers and progress. The camera keeps processing video locally.
- Rotate the iPhone landscape (disable Portrait Orientation Lock). Mirroring duplicates the entire phone, so camera settings and the toolbar are **hidden on both devices** during this mode. Use the small **⚙ Điều khiển** button to return to camera controls.
- Portrait orientation shows an explicit rotate-phone guide rather than a tiny game view. Safari's address bar may remain visible, because iOS Safari does not reliably expose fullscreen for arbitrary web content. Installing the site as a Home Screen web app can reduce browser UI.
- This is intentionally **not a separate TV/phone display**: showing different UIs on both devices needs a TV page + a camera controller connected by WebSocket/WebRTC, not iPhone Screen Mirroring.

### Fullscreen button inside the game

A `⛶` button is mounted inside the game viewport (questions and answers included), like a video player. It calls the native `Element.requestFullscreen()` on devices that support it. On iPhone Safari, arbitrary HTML/canvas fullscreen is not consistently supported, so the same button activates the CSS-based landscape TV game view. `⤢` returns to controls. This **does not** guarantee that Safari browser chrome is hidden on iPhone and screen mirroring still mirrors the whole phone.

## Cloudflare Git automatic deployment

Cloudflare Worker `monster-math-web` is linked to GitHub `duongtuanvu/mcp`, production branch `feature/monster-math-camera-web`, via **Workers & Pages → monster-math-web → Settings → Builds**. The repository is a monorepo; builds must work from `camera-learning/`:

- Build: `cd camera-learning && npm ci && npm run build`
- Deploy: `cd camera-learning && npx wrangler deploy`
- Preview: `cd camera-learning && npx wrangler preview`

Only the Monster Math Worker is configured for this link. Do not reuse this Worker for LinSuMi or StudyTV. Any new push to the selected production branch should trigger Cloudflare Workers Builds automatically. Track status and verify the public site after changes.

## Phase 1 — public education portal

- Public HTML routes: `/`, `/gioi-thieu/`, `/huong-dan/`, `/lien-he/`, `/bao-mat/`. Vite multi-page build; no game/camera bundle on public pages. The existing game and account UI live at `/choi/`. PWA identity stays the same and launches the game.
- SEO: route-specific title/description/canonical/Open Graph, robots.txt, sitemap.xml, real 404. Canonical production origin is https://hoc.linhsumi.io.vn; previews must not be submitted for indexing. Exam lookup, calendars and worksheets are Phase 2+, not dead links.
- Contact: adult-only form, optional reply email, same-origin JSON validation, honeypot, rate limit and persisted reference ID. No invented support email or automatic delivery. **Apply migration 0003 before merging/deploying** (`npm run db:remote`). Review messages via authenticated Cloudflare D1 console: `SELECT id,email,topic,message,created_at FROM contact_messages ORDER BY created_at DESC LIMIT 100;`. Restrict access to staff, do not publish results. Remove messages on request; run `DELETE FROM contact_messages WHERE created_at < (unixepoch() - 90*86400)*1000;` periodically even when there are no submissions. Consider Turnstile/WAF before broad launch and confirm privacy wording with operator.
- Validate: `npm run check`, `npx wrangler deploy --dry-run`, direct page links and 404, anonymous contact/rate limit, mobile navigation, camera consent and all four game modes, PWA offline navigation and upgrade from v4. Do not merge until 0003 is applied and build passes.

## Phase 2 — exam directory and calendar

Public routes: /tra-cuu-diem-thi/, /tra-cuu-diem-thi/{id}/, /lich-thi/. The catalog lives in data/exams.json (source URL, lookup kind, checked date, event dates, precision and status). Update only after checking the organizer; never infer exact dates from a month-only notice. Run npm run exams:build to regenerate HTML and sitemap and commit generated changes; npm run exams:check detects stale pages. The build also regenerates them. Current dataset checked 2026-12-02; manual review before publication and periodically thereafter. IMAS current search index and cached page showed different seasons: reconfirm the current season before relying on it. The calendar distinguishes tentative dates and filters past dates using Vietnam time. All lookup links open official systems; no API integration, scraping, student PII, exam scores, D1 changes, or automated refresh. General game practice is not an official exam-specific question bank. 


### Native Fermat lookup (TIMO / HKIMO entry points)

The form replaces the iframe. Public catalog endpoint GET /api/exams/fermat/catalog fetches the official home page and extracts numeric option IDs from select[name=ki-thi] (observed), or legacy/anchored dropdowns using HTMLRewriter, with a 10-minute public cache. No candidate data goes to this endpoint or D1. The lookup uses a same-origin POST /api/exams/fermat/lookup. The Worker validates consent and inputs, rate limits by hashed IP, and forwards a POST to https://olympic.fermat.edu.vn/wp-admin/admin-ajax.php using URLSearchParams with action=my_special_ajax_call, thi, name, birthday, phone, option. Both option2 (phone) and option1 (name/date) are confirmed by supplied request traces. 573 = ADEPT 2026, 590 = TIMO 2026–2027 in the supplied samples; catalog IDs are still fetched dynamically.

The live dropdown selector name=ki-thi is confirmed by the supplied console output. Release blockers: successful live fetch and provider permission have NOT been verified. The server proxy is OFF by default. Only after obtaining provider permission and checking operational logging/privacy, configure FERMAT_LOOKUP_ENABLED=true in the Worker. Until then the official link remains available. The response contract is confirmed by the supplied HTML fixture: multiple ul.view-ts blocks, each with li/span/strong pairs. The parser preserves each round including repeated rounds, distinguishes pending from scored, verifies a single consistent identity and matching name/date when supplied, and renders score, award, round, grade and time as plain text. It never renders candidate identifiers, school, venue, Zoom credentials or individual ticket URLs; full details are available via the official link. The committed fixture uses invented identities only. Test with a redacted fixture and authorized test account only; do not log or persist student data. The same-origin route avoids browser CORS, but must not be enabled if Fermat disallows server-side access. No automated harvesting, CAPTCHA bypass, or persistence of lookup data. Test only with an authorized account. D1 migration is not required.

### Fermat catalog resilience
Fermat's public dropdown is the metadata source; no dedicated official catalog API has been confirmed. GET /api/exams/fermat/catalog is our own metadata endpoint, not a proxy for personal lookup. It selects the official dropdown by name/id or by a verified ID + label anchor, returns status live or snapshot, and caches success for 10 minutes, fallback for 1 minute. data/fermat-catalog.json is a dated snapshot of all 31 valid options supplied from the official dropdown on 2026-12-02 (placeholder ID 0 excluded); update from the official public dropdown, not by guessing IDs. The browser bundles that snapshot as a second fallback if our endpoint is unavailable. The form explicitly identifies snapshot data and warns it may have changed since verification. No D1 migration. Do not use a competitor's lookup API.

## Phase 3 — practice library and worksheet generator
- Public pages: /kho-bai-tap/, /kho-bai-tap/lop-1/ through lop-5/, /tao-de-thi/. Generated alongside exam pages; sitemap and Vite entries included. Reuses existing 60 JSON banks (30,000 generated items), filters categories, deduplicates visible text, grades in browser. No D1 migration, authentication, model or camera changes. These are general practice questions, not official exam papers; content is not fully teacher-audited.
- Direct A4 PDF export rasterizes local text with Canvas; native Print / Save as PDF preserves selectable text where supported. Optional separate answer key. No third-party export service. Verify actual typography, pagination and downloads on real browsers before release. Anonymous results are not synced to child profiles. Run npm run check and browser smoke tests before merge.

## Phase 4 — formative assessment
- Public /danh-gia-nang-luc/ and authenticated ParentReport assessment panel. Uses existing versioned question banks, 20 unique prompts stratified across available topics, shuffled options, one response per question. No camera or game rules changed. Results are descriptive (not standardized or validated), show sample size, suppress topic labels below four items, and link to general worksheets with the same grade/subject/level/topic. No forced time limit or auto-adjustment of profile difficulty.
- Public assessment is in-memory only. Parent may explicitly save an aggregate (not answers or names) into the active child's existing profile_state; separate from game stats and rewards, bounded to 8 records, with deletion. Existing sync is local-first, whole-document last-write-wins and not a guaranteed cloud acknowledgement; concurrent devices or older app versions may overwrite the history. No D1 migration, new endpoints or per-answer database writes. Verify signed-in profile switching, synchronization and deletion on real browsers before release.
- Phase 4 is stacked on Phase 3; merge #40 first. Full CI and browser smoke tests required before deployment.

## Phase 5 — classrooms (private adult-managed classes)
- /lop-hoc/ uses existing account sessions; an adult may create a class, not a verified teacher credential. Parent opts in with a private 128-bit invite code, own profile of matching grade and alias. Rotate/disable invite, leave/remove membership, delete class/assignment. FK cascade removes dependent records. Limits: 10 classes per owner, 60 members per class, 10 classes per child, 30 assignments per class.
- Server selects a single worksheet snapshot for all members, 5–30 questions, deadline up to 90 days, one submission per membership/assignment, server-side scoring and idempotent receipt. Private owner report sorted by score, participation and mean accuracy. No public or peer ranking. General practice, not secure exams: banks are public, no proctoring, no camera-mode assignments yet. Leaving/rejoining creates a new membership and removes prior scores.
- Apply 0004_classrooms.sql before deploy (npm run db:remote). Existing account/profile deletion cascades. No new personal data fields beyond alias and aggregate results. Real two-account browser acceptance and CI required. Phase 4 files included because its PR merged to the Phase 3 branch, not production.

## Phase 6 — personalization and subscription pilot
- Free: all existing camera modes, worksheets/PDF, exam lookup, assessments and classroom features remain available. Parent report includes a daily suggestion based on the most recent assessment within 30 days that matches grade, subject, base difficulty and bank version. Only topics with >=4 assessed questions are prioritized; otherwise general practice/assessment. No external AI or change to existing game auto-level, rewards or time limits.
- Premium pilot: seven-day plan (four practice/assessment days, two rest days and final reassessment), generated on request from synchronized profile data. Server checks current entitlement and profile ownership; no per-answer writes, no task completion tracking. Plans are suggestions rather than validated education diagnostics. Free plans use local assessment data; Premium may lag while state sync is pending.
- /goi-hoc/ shows package information; billing is disabled, no price for Premium set. Adult account status comes from /api/product/status. Admin panel visible only to authenticated user IDs explicitly configured in PRODUCT_ADMIN_IDS (comma-separated UUIDs, no wildcard/default). Server repeats authorization on every admin call; exact email lookup, grant/reset expiry to 1–365 days from now, revoke, 10 recent audit events. No self-grant, no child data access, no public user directory. Use existing account security; no separate admin MFA yet. Configure the allowlist via Worker secret, never commit it. To find the desired admin ID, use that account's authenticated GET /api/me or D1 SELECT id FROM users WHERE email = ... with the intended address. No payment provider, renewals or webhooks until explicitly configured.
- Apply 0004_classrooms.sql and 0005_product.sql before deploying Phase 5/6. From camera-learning, npm run db:remote after reviewing pending migrations, then configure PRODUCT_ADMIN_IDS with npx wrangler secret put PRODUCT_ADMIN_IDS. No existing account gets Premium automatically. Test in staging before publishing and keep admin list minimal. Audit entries are removed with target account deletion; actor reference is set null when deleted. Phase 6 includes Phase 5 changes and targets production for CI; merge PR #42 first to narrow the Phase 6 diff. If Phase 5 changes before merge, reconcile the branches. Full CI and actual browser acceptance are required.

## Private Admin dashboard — Cloudflare Zero Trust
Supersedes the Phase 6 admin UI and legacy API. Dashboard is generated by Worker at https://hoc.linhsumi.io.vn/admin/ (including /admin, /admin/app.js and /admin/app.css); no admin HTML in static assets. API namespace /api/admin/* is separately protected by the same Access application. Legacy /api/product/admin/* always returns 410 even with a valid game session. No admin controls on /goi-hoc/. Public game login and camera are unchanged.

Cloudflare One setup (required, not created by source deployment):
1. Access controls > Applications > Add an application > Self-hosted. Name Monster Math Admin; add public hostnames/paths hoc.linhsumi.io.vn/admin, hoc.linhsumi.io.vn/admin/*, hoc.linhsumi.io.vn/api/admin, hoc.linhsumi.io.vn/api/admin/* to ONE application, including parent paths. Check existing more-specific apps/policies do not override these paths. Do not protect the entire public hostname.
2. Add Allow policy for exact authorized adult emails only; require MFA through your identity provider / Access policy where supported, no Everyone, Bypass or Service Auth policy. Use a short application session (e.g. 1 hour).
3. Copy the application AUD tag and team domain. In the Worker serving hoc.linhsumi.io.vn (production currently hoc), configure ACCESS_TEAM_DOMAIN, ACCESS_ADMIN_AUD and ACCESS_ADMIN_EMAILS (comma-separated exact verified email addresses, no wildcard). Keep AUTH_PEPPER for rate limiting. The Worker verifies JWT signature, issuer, audience, app token type, subject, email and time claims and checks the exact email allowlist; no public game account or session is required. Legacy PRODUCT_ADMIN_IDS is not accepted for admin authorization. keep_vars preserves dashboard variables across source deployments. Never commit the real allowlist.\n4. Apply 0006_admin_reporting.sql and 0007_access_admin_audit.sql after migrations 0004/0005. Deploy only after CI passes. Confirm unauthenticated admin paths redirect to Access or deny, ordinary game sessions cannot access admin, non-allowlisted Access users denied, protected static JS and CSS denied, old API 410, and workers.dev alternate hostname denied. Confirm normal homepage and camera still public. Verify actual Access login and D1 data on staging/production. Do not share JWTs or screenshots containing tokens.
5. Add Cache Rule bypass for /admin, /admin/*, /api/admin, /api/admin/* if any broad cache-everything policy exists. Worker sends no-store, CSP, noindex; SW v6 never caches admin/API. An old SW may cache generic shell only, not /api/* data. Never cache admin API responses or add admin links to sitemap.

Dashboard includes aggregate account/profile/Free/Premium/class/assignment/contact totals and rolling 7-day activity; exact-email account search, grant/revoke Premium with existing audit, latest 30 contact messages. No child identity list, no account deletion, billing or raw D1 console. Manual refresh only, rate limited; COUNT queries still have D1 row-read cost. Contact messages may contain information supplied voluntarily by users; only authorized admin may see them. New audit companion table stores the verified admin email and Access subject with each entitlement change (no game account needed); old audit rows remain intact. Target-account deletion cascades. Self-grant by matching email is denied. No actual Cloudflare Access policy configured by repository changes.
