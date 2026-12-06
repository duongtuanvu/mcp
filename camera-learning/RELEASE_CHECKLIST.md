# Release checklist — Monster Math

## Automated verification
- [ ] `npm install` succeeds using Node.js 22+.
- [ ] `npm test` passes: question banks (30,000 items, balanced answer positions), gesture engines, rewards, mode content, and the Worker + D1 integration test.
- [ ] `npm run build` passes TypeScript and Vite; models and WASM are bundled locally.
- [ ] `npx wrangler deploy --dry-run` bundles worker and static assets.

## Production release order
- [ ] `npm run db:remote` applied **before** the new Worker goes live (migrations are additive; the old Worker keeps working on the new schema).
- [ ] `AUTH_PEPPER` secret is set on the Worker.
- [ ] Deploy, then on the live site: register a throw-away parent, create one boy and one girl profile, finish a battle on each, confirm the report shows both sessions, delete the account.
- [ ] Existing family account still logs in; its profiles show as "Bé trai" by default and can be switched.
- [ ] Open the site twice (second visit offline / airplane mode): the shell loads and a battle can start from the cached bank.

## Real hardware
- [ ] iPhone Safari HTTPS camera permission works with the screen foreground.
- [ ] iPhone + MediaPipe at 15 FPS for 10 min without excessive heat; the screen stays awake without touching it.
- [ ] Fingers mode: 1–4 fingers recognised reliably at 0.5–1.2 m; changing fingers after a wrong answer works without making a fist.
- [ ] Whole-body mode: left / right / both / crossed arms recognised at 1.5–2.5 m (TV distance), including a small child whose raised hands leave the frame.
- [ ] Punch trigger requires an actual extension; raising a hand does not punch.
- [ ] Opening chest works when both arms are raised.
- [ ] Driving City: holding the imaginary wheel moves the car, tilting steers the expected way with the FRONT camera and with the REAR camera, dropping the hands stops it.
- [ ] Dance Studio: music plays after "Bắt đầu nhảy", each pose can be hit within its time budget, transitional poses are not penalised.
- [ ] Questions are read aloud in Vietnamese / English; "Đọc câu hỏi: Tắt" silences it.
- [ ] Interruptions: incoming call, Safari tab switch, lock/unlock — the camera comes back by itself or shows "Thử lại Camera".
- [ ] Rest-break overlay appears after the configured minutes and gestures do not answer the hidden question; daily limit blocks play and the parent gate adds 10 minutes.
- [ ] First play opens the gesture tutorial; each of the 7 steps is recognised by a real child, the dark-room hint appears with the lights off, "Bỏ qua" works at every step.
- [ ] Too-close banner: appears when the child stands roughly 50 cm or closer for a few seconds, clears after stepping back, and does not fire at normal play distance — on the phone, the tablet and the laptop webcam you intend to support.
- [ ] Daily goal: the hub chip counts up after a battle / dance, the goal toast and sticker appear once, the streak survives to the next day and resets after a missed day.
- [ ] Auto level: after two strong battles the next one is one level up; the parent report shows the level played; switching "Tự điều chỉnh độ khó" off pins the level.
- [ ] Touch fallback works with camera disabled / permission denied.
- [ ] Phone in landscape + AirPlay screen mirroring fills TV appropriately; overlays are visible in TV mode.
- [ ] "Add to Home Screen" installs with the monster icon and opens without browser chrome.
- [ ] Measure input-to-animation P50/P95 latency at screen, and test 5/10/20 minute sessions.
- [ ] Check animation performance, contrast and readability at 3m TV viewing distance.
- [ ] Boy and girl heroes look right in the hub, arena, builder, dance and driving scenes.
- [ ] Parent safety, privacy, education content review before a wide public launch.

## Branch safety
This is a **standalone new application** under \`camera-learning/\`, plus one CI file under \`.github/workflows/\`. Do not merge into \`develop\` or trigger LinSuMi/StudyTV production deploy as part of this task.
