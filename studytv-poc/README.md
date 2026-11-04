# StudyTV Native v0.5 — TCL Android TV 11

Native Java only: no browser, WebView, cloud, root, database or dependencies other than Android SDK.
Retains the **verified working** MediaSession/AudioManager pause / overlay / play of v0.3–0.4.
The Android foreground service stays available as a local HTTP server, even when the learning timer is disabled.
Android BOOT_COMPLETED and MY_PACKAGE_REPLACED restore the API and saved learning mode.
Before any actual viewing, no time is counted: only screen-on + YouTube foreground
+ YouTube MediaSession PLAYING are eligible. This is a strict gate: if
either permission is missing or YouTube doesn't expose playback state,
the timer **does not advance**. This is deliberate and must be tested on TCL.

## Install from iPhone + VRLink

Each GitHub Actions debug APK may be signed with a new temporary key:
remove v0.4 first (this removes StudyTV config and its API key):

    pm uninstall io.linhsumi.studytv

Use VRLink to install StudyTV-PoC-v0.5.apk.
Open StudyTV on TCL once, then grant all three special permissions:
- Display over other apps (overlay)
- Notification access for StudyTV (MediaSession)
- Usage access for StudyTV (foreground-app detection)

The TV's StudyTV setup screen shows:
- its LAN address, e.g. http://192.168.1.100:8765
- its randomly generated X-StudyTV-Key (32 URL-safe characters)
- permission indicators, all should show OK

A reboot should restore the service and API automatically once the app has
been launched at least once and is not force-stopped; OEM auto-start settings
can still interfere. A sleep/wake cycle may not trigger BOOT_COMPLETED because
the TV's Android system didn't actually reboot.

## iPhone Shortcuts / external device API (same LAN)

All endpoints require HTTP header:
    X-StudyTV-Key: <copy the key shown on the TV>
    Content-Type: application/json

POST /api/start
body JSON:
    {"minutes":5,"questions":5}

Resets the **effective YouTube viewing time** to zero and enables learning.
Starts counting only when YouTube is foreground AND playback=PLAYING. No
counting in Home, other apps, while paused, or in TV standby.
After 5 minutes of actual playback, the TV pauses, displays the quiz, and
resumes YouTube only when 5 answers are correct. Wrong answers cause additional
questions. Following completion, it starts a new viewing-time cycle.

GET /api/status
returns JSON: enabled, minutes, questions, phase, watching, watchSeconds,
remainingSeconds, reason, usageAccess, notificationAccess, correct, wrong.

POST /api/stop
stops learning and closes the overlay, but keeps HTTP API alive.

POST /api/quiz
forces quiz immediately (for testing), regardless of viewing-time progress.

API binds port 8765 on the TV. It accepts local/private LAN addresses only,
uses a random API key and a small bounded request body. No unauthenticated
browser CORS access. It uses **plain HTTP**, so do not port-forward 8765 to
the Internet; for remote access use VPN or an authenticated HTTPS gateway.

## Testing after installation

1. On TV, grant required permissions and read IP and key.
2. From an iPhone on the SAME Wi-Fi, use Shortcuts > Get Contents of URL:
   Method POST, body JSON (minutes=1, questions=2), HTTP header X-StudyTV-Key.
   URL http://<TV_IP>:8765/api/start
3. Send GET http://<TV_IP>:8765/api/status with header. First with Home
   showing: `watching: false` and `watchSeconds` unchanged.
4. Play YouTube, check `watching: true`, confirm `watchSeconds` increases.
5. Pause YouTube: `watching: false`, count freezes.
6. Continue until 1 minute actual YouTube play. Overlay should appear.
7. Answer wrong once, then two correct. Confirm play resumes. Then restart.

NOTE: If `watching:false` persists on YouTube, look at `reason` in status.
The app does not silently count general screen time as YouTube time.

Fallback ADB permissions (commands in VRLink Shell, not prefixed adb shell;
only if the TCL UI cannot display the special-access settings):
    appops set io.linhsumi.studytv GET_USAGE_STATS allow

Notification listener can be enabled in Android Settings (or appropriate ADB
command if this TCL's framework has it). Usage access and media notification
access are separate permissions.

A debug build stores API key in private SharedPreferences; the StudyTV TV
setup UI also displays the key, avoiding any requirement to read the file.

## Notes / PoC limits

- TV powers off: server is unavailable until Android boots.
- OEM background task killers may terminate services despite START_STICKY.
  BOOT_COMPLETED restore requires the app not be force-stopped. Check in TCL.
- Android platform can fail to expose YouTube MediaSession on some versions;
  in that case no time is counted until a compatible solution is tested.
- The timer checks playback every ~1.5 seconds, without JavaScript/browser.
- 253 grade-3-ish offline questions in four subjects, Vietnamese diacritics.
- ADB receiver requires system android.permission.DUMP, granted to Android
  shell but not ordinary third-party TV apps. This preserves VRLink commands
  without exposing arbitrary broadcast control to installed apps.
- StudyTV v0.5 is test/debug signed, not a production release.

## Optional fallback: original iPhone VRLink ADB Shell control

This receiver is exported with android.permission.DUMP. Android shell holds
that permission; most unprivileged TV apps do not.

    am broadcast -a io.linhsumi.studytv.START -n io.linhsumi.studytv/.QuizReceiver --ei minutes 5 --ei questions 5
    am broadcast -a io.linhsumi.studytv.STOP -n io.linhsumi.studytv/.QuizReceiver
    am broadcast -a io.linhsumi.studytv.STATUS -n io.linhsumi.studytv/.QuizReceiver

VRLink ADB Shell can also grant Usage Access:

    appops set io.linhsumi.studytv GET_USAGE_STATS allow
