# StudyTV Native v0.6 – TCL Android TV 11

Single Android foreground service; offline colored overlay, MediaSession Pause/Play,
and configured TLS WebSocket client to Cloudflare. One-time permission grants: Overlay,
Usage Access, Notification Access. Restarts on Android BOOT_COMPLETED.

## Install from iPhone with VRLink

Uninstall previous ephemeral debug-signed v0.5 first (only StudyTV):
`pm uninstall io.linhsumi.studytv`

Install `StudyTV-PoC-v0.6.apk` via VRLink. Open StudyTV once, grant three
permissions. Grade 3 has 1,000 offline questions built into APK
(250 Math, 250 English, 250 English Math, 250 Vietnamese).
Grades 1, 2, 4 and 5 are created on demand via gateway API and cached locally.

## Configure Cloudflare Gateway from iPhone – VRLink Shell
After the Worker is deployed and STUDYTV_DEVICE_TOKEN created:

```
am broadcast -a io.linhsumi.studytv.CONFIGURE_GATEWAY -n io.linhsumi.studytv/.QuizReceiver --es url wss://study.linhsumi.io.vn/ws/tv --es token <DEVICE_TOKEN>
```

Remote control from iPhone Shortcuts (Wi-Fi or 4G) uses HTTPS and a
**different** STUDYTV_ADMIN_TOKEN.

```http
POST https://study.linhsumi.io.vn/api/start
Authorization: Bearer <STUDYTV_ADMIN_TOKEN>
Content-Type: application/json

{"minutes":5,"questions":5}
```

Other endpoints: POST `/api/stop`, POST `/api/quiz`, GET `/api/status`,
POST `/api/banks/generate` body `{"grade":3}`, and
POST `/api/banks/select` body `{"grade":3}`.
All API requests require Authorization Bearer ADMIN_TOKEN.

## Existing VRLink ADB Shell commands retained

```
am broadcast -a io.linhsumi.studytv.START -n io.linhsumi.studytv/.QuizReceiver --ei minutes 5 --ei questions 5
am broadcast -a io.linhsumi.studytv.STOP -n io.linhsumi.studytv/.QuizReceiver
am broadcast -a io.linhsumi.studytv.STATUS -n io.linhsumi.studytv/.QuizReceiver
```

## Timer + performance

YouTube media/player and foreground-app state checks are **once per 30 seconds**,
not 1.5 seconds. This means up to ~30 seconds delayed detection of pause/play
and quiz threshold; a short pause/resume entirely between two samples may be
counted. No monitoring of other apps. Fail closed when Usage or MediaSession
access is missing. Watch time only accrues if checks show YouTube is frontmost
and playback state PLAYING. View time resets after each completed quiz.
The cloud does not run on TV. TV keeps a single outbound WSS connection.
Gateway reconnect backoff is 5–60s and heartbeat 60s.

Full grade bank is stored in files. Only one grade is active and each subject
deck loads lazily when needed. Previous APK fallback of 253 questions remains.

## Limitations
- Cloudflare Worker is not available until deployed and both secrets configured.
- 1,000 questions are deterministic templates, automatically validated for distinct
  texts and computable answers. They are **not AI-authored or independently
  reviewed against an official curriculum**. Review before production use.
- v0.6 is a PoC; TCL RAM and battery/CPU behaviour are not measured here.
- Debug APK signing changes each GitHub Actions job; reinstall from scratch.
- Never port-forward HTTP 8765. Local API is for trusted LAN only and uses its own key.

## v0.7 — question answer history

TCL v0.7 sends answered-question events over the existing TLS WebSocket, with
question text, selected answer, correct answer, correct/incorrect status,
answering time, and question presentation timestamp. A bounded 150-event
persistent internal queue retries after Wi-Fi reconnect and removes entries
after a gateway acknowledgement. It does NOT poll more frequently or create
a second service. The iPhone dashboard is https://study.linhsumi.io.vn/.

## v0.8 user pairing
On TCL open StudyTV and select "Ghép TV với tài khoản".
The parent signs into the StudyTV web dashboard from iPhone, presses
"Ghép TV" and enters the displayed 12-character code on TV (or via VRLink
PAIR_ACCOUNT broadcast). The code expires in ten minutes and can be used
only once. No username/password are stored on the TV. Previous unassigned
legacy answers are not silently attributed to the new account.

The TV independently authenticates its outbound WSS connection with its
paired device credential. It sends question answers to that account's
dedicated Cloudflare Durable Object. Family members can each have their
own login and histories; a physical TV is attached to one account at a time.
