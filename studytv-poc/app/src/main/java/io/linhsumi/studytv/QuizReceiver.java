package io.linhsumi.studytv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.widget.Toast;

public final class QuizReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context ctx, Intent intent) {
    String action = intent == null ? "" : intent.getAction();
    if ("io.linhsumi.studytv.SHOW".equals(action)) {
      if (!Settings.canDrawOverlays(ctx)) {
        Toast.makeText(ctx, "StudyTV can quyen overlay", Toast.LENGTH_LONG).show();
        return;
      }
      ctx.startForegroundService(new Intent(ctx, QuizService.class));
    } else if ("io.linhsumi.studytv.HIDE".equals(action)) {
      ctx.stopService(new Intent(ctx, QuizService.class));
    } else if ("io.linhsumi.studytv.TEST_PAUSE".equals(action) ||
               "io.linhsumi.studytv.TEST_PLAY".equals(action)) {
      int key = action.endsWith("TEST_PAUSE") ? KeyEvent.KEYCODE_MEDIA_PAUSE : KeyEvent.KEYCODE_MEDIA_PLAY;
      boolean ok = MediaBridge.sendKey(ctx, key);
      Log.i("StudyTV-PoC", action + " acceptedByApi=" + ok +
          " (not proof of actual YouTube playback)");
    }
  }
}
