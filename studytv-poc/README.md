# StudyTV native PoC Android 11
Java + Android WindowManager overlay, no WebView/browser, no third-party runtime.
Version 0.3 prototype; untested on real TCL. Test Pause and Play separately before SHOW.

Build: GitHub Actions workflow Build StudyTV APK. Artifact name StudyTV-native-APK.

VRLink shell (no adb shell prefix):
pm install -r /sdcard/Download/StudyTV.apk
Open StudyTV, grant Display over other apps.
Play YouTube then:
am broadcast -a io.linhsumi.studytv.TEST_PAUSE -n io.linhsumi.studytv/.QuizReceiver
am broadcast -a io.linhsumi.studytv.TEST_PLAY -n io.linhsumi.studytv/.QuizReceiver
am broadcast -a io.linhsumi.studytv.SHOW -n io.linhsumi.studytv/.QuizReceiver
Emergency:
am broadcast -a io.linhsumi.studytv.HIDE -n io.linhsumi.studytv/.QuizReceiver
Logs:
logcat -d -s StudyTV-PoC:I AndroidRuntime:E

CAUTION: dispatchMediaKeyEvent success does not prove YouTube actually paused.
If failed, enable optional notification access and test again.
