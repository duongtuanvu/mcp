# Release checklist — Monster Math

## Automated verification
- [ ] \`npm install\` succeeds using Node.js 22+.
- [ ] \`npm test\` validates all 15 grade/level banks (30,000 questions), gesture logic and rewards.
- [ ] \`npm run build\` passes TypeScript and Vite; model and WASM are bundled locally.
- [ ] \`npx wrangler deploy --dry-run\` bundles worker and static assets.
- [ ] D1 migrations applied to **new** database; \`AUTH_PEPPER\` is set as a new Worker secret.
- [ ] Authenticate with real Workers deployment; registration shows recovery code before dismissal.
- [ ] Login/logout/password recovery/rotation/password change all tested.
- [ ] Multiple children have isolated progress and users cannot read each other's data.
- [ ] Duplicate result submission does not double-count rewards.

## Real hardware
- [ ] iPhone Safari HTTPS camera permission works with the screen foreground.
- [ ] iPhone + MediaPipe pose at 15 FPS for 10 min without excessive heat.
- [ ] 4 answers (left, right, both, cross) recognized reliably at child standing distance.
- [ ] Punch trigger requires an actual extension; raising a hand does not punch.
- [ ] Opening chest works when both arms are raised.
- [ ] Touch fallback works with camera disabled / permission denied.
- [ ] Phone in landscape + AirPlay screen mirroring fills TV appropriately.
- [ ] TCL TV supports AirPlay or receiver installed; Chromecast alone is insufficient for native iPhone full-screen mirroring.
- [ ] Measure input-to-animation P50/P95 latency at screen, and test 5/10/20 minute sessions.
- [ ] Test interruptions: Safari tab switch, incoming call, backgrounding, airplane mode.
- [ ] Check animation performance, contrast and readability at 3m TV viewing distance.
- [ ] Parent safety, privacy, education content review before public launch.

## Branch safety
This is a **standalone new application** under \`camera-learning/\`, plus one CI file under \`.github/workflows/\`. Do not merge into \`develop\` or trigger LinSuMi/StudyTV production deploy as part of this task.
