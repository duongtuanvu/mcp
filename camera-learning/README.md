# Monster Math — Camera Learning Web

Independent web game for elementary-school learners (grades 1–5). This project has **no runtime dependency on StudyTV, LinSuMi, their login systems or their Cloudflare services**. It occupies only the \`camera-learning/\` directory in \`duongtuanvu/mcp\`, with its own Worker, D1 database and authentication.

## Features

- Parent account registration/login/logout/password change; one-time offline recovery code (shown on creation and rotated after recovery).
- Multiple child profiles with grade 1–5, levels \`medium\`, \`hard\`, \`very-hard\` and 4 school subjects.
- Phaser 4 animated battle: 5 verified questions per round, monster fight, treasure chest, coins and stars; touch controls when camera is off.
- MediaPipe Hand and Pose run on-device. In question mode hold up 1/2/3/4 fingers on one hand for A/B/C/D; use Pose for punch attack and both raised arms to open the chest. A small live camera preview stays visible for iOS reliability and diagnostics.
- A question adapter (bundled JSON) uses a **source snapshot** of StudyTV's question generator, rather than calling StudyTV services. 5 grades × 3 levels × 4 subjects × 500 questions = **30,000 generated questions**.
- Progress dashboard per child: number of games, first-try correct rate, coins and last 20 sessions.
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

## Cloudflare deployment (separate new service)

1. Create a **new** D1 database called \`monster-math-db\`: \`npx wrangler d1 create monster-math-db\`.
2. Replace placeholder \`database_id\` in \`wrangler.jsonc\` with the returned ID. Do not copy any StudyTV or LinSuMi database ID.
3. Run \`npm run db:remote\` to apply \`migrations/0001_init.sql\`.
4. Set a new secret: \`npx wrangler secret put AUTH_PEPPER\`. Use a long, random key (e.g. \`openssl rand -hex 32\`). Never put this secret into Git, D1 or web code.
5. \`npm run deploy\`; then configure a **new** custom domain only after verifying login, database and game in a test environment.
6. Camera access requires HTTPS. Worker public registration is rate-limited but a production launch should additionally apply Cloudflare Turnstile or WAF abuse protection and privacy/legal reviews for children's data.

**Do not deploy over** \`study.linhsumi.io.vn\` or \`ai.linhsumi.io.vn\`, and do not re-use existing Workers, DBs, signing keys or sessions.

## Question-bank provenance

\`scripts/studytv-generator.snapshot.mjs\` is a detached data-generator snapshot copied from the repo branch \`studytv-poc-native\` (\`studytv-gateway/src/question-generator.mjs\`, blob SHA \`9a2500151df554a676c9355738bdbec600ccebda\`). This snapshot is a **temporary content source**, not a code dependency on StudyTV. No StudyTV runtime or existing service is called. Each generated bank is validated for count, 4 distinct options and correct index; this is structural validation, **not a professional curriculum review**. Before a commercial launch, audit pedagogy, uniqueness across templates, grade fit, answer correctness and Vietnamese wording.

## Camera and TV limitations

- Place the phone securely on a stand facing the child. Keep the browser foreground and screen awake.
- On iPhone use **Screen Mirroring/AirPlay** with a compatible TV/receiver, then turn phone landscape. An Android TV that only supports Chromecast does *not* automatically accept full iPhone AirPlay mirroring.
- Use the **Trước ⇄ Sau** switch in the game camera panel to change the iPhone's front/rear camera. Switching restarts only the camera/MediaPipe pipeline, not the current battle. The selected camera is remembered locally. Preview is mirrored only for front camera.
- Portrait mode still supports touch play, but wide TV mirroring works best in landscape.
- A still webcam does not show depth reliably: the punch recognizer primarily identifies visible **extension / outward movement**. Use touch as fallback, and calibrate thresholds with real devices.
- The app never records video; the browser needs camera permission. Existing family safety guidance, time limits and floor clearance still apply.
- The browser cannot silently enable iOS screen mirroring; users start mirroring in iOS Control Center.

## Security / data model

- Parent email login; passwords hashed with PBKDF2-SHA256 (salt + 240k iterations); server-side session token SHA-256 hash stored in D1; 14-day HttpOnly/SameSite cookie (Secure on HTTPS).
- Login/register/recovery rate-limited by purpose and IP-derived hash. New user can recover with the **32-character recovery code**, which is shown exactly once and replaced when used.
- Parent profiles and progress queries are user-scoped. Session IDs are idempotent at the DB level.
- The game client sends summary counts; **these are not independently authoritative server scores**. Before adding competitions, paid prize points or public leaderboards, validate individual question answers server-side.
- Only parent email and child nickname/grade are stored. Avoid real names and sensitive details. No camera images or body landmarks are uploaded.
- Accounts are not email-verified. For a public launch add email verification, safe parental consent flows, and account deletion/export tools.

## Tests & constraints

\`npm test\`: question-bank generation, validation, game rewards, gesture classification/debounce. \`npm run build\`: generate banks, prepare WASM/model, TypeScript and Vite build. Branch CI workflow: \`.github/workflows/camera-learning.yml\`.

**Not yet proven on real hardware:** iPhone Safari MediaPipe performance, AirPlay delay, camera + screen mirroring running together on TCL, full-body tracking accuracy, D1 production login and recovery with Workers CPU limits. Perform device E2E tests before public release.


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
