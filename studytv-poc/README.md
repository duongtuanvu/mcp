# StudyTV Native v0.4 – TCL Android 11

No browser, WebView, online API, background polling, root or PC required.
Native Java View-based overlay, foreground service with one Handler timer.
Uses the same AudioManager/MediaSession media control as the working v0.3.

## IMPORTANT — Installing v0.4

v0.3 used an ephemeral GitHub Actions Android debug signing key. New debug builds
use a different signing key, so v0.4 **cannot replace v0.3 in place**.
On iPhone in VRLink Shell, remove the old StudyTV only (YouTube untouched):

    pm uninstall io.linhsumi.studytv

Download APK from GitHub release `studytv-native-v0.4-poc`, transfer to TCL
via VRLink and install. Open StudyTV and grant "Display over other apps" again.

## From iPhone, in VRLink Shell (do NOT prepend adb shell)

START 5-minute timer, require 5 correct answers (from the exact START time):

    am broadcast -a io.linhsumi.studytv.START -n io.linhsumi.studytv/.QuizReceiver --ei minutes 5 --ei questions 5

You can change `minutes` (1–180) and `questions` (1–30).
Sending START again resets the countdown and config. The TV schedules the
first quiz from the moment it receives START; after each quiz finishes,
a fresh timer begins. An incorrect answer adds another question, and the
TV resumes only when the required number of **correct** answers is reached.

STOP (also closes overlay and attempts to resume YouTube):

    am broadcast -a io.linhsumi.studytv.STOP -n io.linhsumi.studytv/.QuizReceiver

STATUS (visible on TV and via logcat):

    am broadcast -a io.linhsumi.studytv.STATUS -n io.linhsumi.studytv/.QuizReceiver
    logcat -d -s StudyTV:I AndroidRuntime:E

Manual quiz (without waiting):

    am broadcast -a io.linhsumi.studytv.SHOW -n io.linhsumi.studytv/.QuizReceiver

Parent skip current quiz and restart timer:

    am broadcast -a io.linhsumi.studytv.HIDE -n io.linhsumi.studytv/.QuizReceiver

## Design
- 253 questions: Math 99, English 33, English Math 85, Vietnamese 36.
- Balanced rotation among the four subjects; choices shuffled per question.
- Wrong answers show a short explanation and require an extra question.
- No BACK skip from the child's remote; parent STOP/HIDE via VRLink.
- Overlay is a lightweight, colorful native Android View layout.
- Foreground service keeps the schedule while TV is awake; Android can
  still kill it under memory pressure. START_STICKY attempts restoration.
- Does not make guarantees across device power-off or on unsupported video
  applications. Intended PoC is YouTube on TCL Android 11.
- Receiver is exported for ADB shell. Keep for testing; production should
  add authorization/permission controls.
