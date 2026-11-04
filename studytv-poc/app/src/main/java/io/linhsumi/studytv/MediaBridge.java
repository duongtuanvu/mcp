package io.linhsumi.studytv;

import android.content.Context;
import android.media.AudioManager;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.SystemClock;
import android.util.Log;
import android.view.KeyEvent;
import java.util.List;

public final class MediaBridge {
  private static final String TAG = "StudyTV-PoC";
  private MediaController controller;
  private boolean keySent;
  public static boolean sendKey(Context ctx, int code) {
    try {
      AudioManager a = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
      if (a == null) return false;
      long t = SystemClock.uptimeMillis();
      a.dispatchMediaKeyEvent(new KeyEvent(t,t,KeyEvent.ACTION_DOWN,code,0));
      a.dispatchMediaKeyEvent(new KeyEvent(t,t,KeyEvent.ACTION_UP,code,0));
      Log.i(TAG, "AudioManager dispatched key=" + code +
           " (actual playback must be observed)");
      return true;
    } catch (Exception error) {
      Log.e(TAG, "Media key failed", error);
      return false;
    }
  }
  public String pause(Context ctx) {
    if (MediaListener.enabled(ctx)) {
      try {
        MediaSessionManager sm = (MediaSessionManager) ctx.getSystemService(Context.MEDIA_SESSION_SERVICE);
        List<MediaController> sessions = sm.getActiveSessions(MediaListener.component(ctx));
        for (MediaController c: sessions) {
          String pkg = c.getPackageName();
          PlaybackState state = c.getPlaybackState();
          if (pkg != null && pkg.contains("youtube") &&
              state != null && state.getState() == PlaybackState.STATE_PLAYING) {
            c.getTransportControls().pause();
            controller = c;
            Log.i(TAG, "MediaSession pause requested for " + pkg);
            return "MediaSession: da gui Pause";
          }
        }
      } catch (Exception e) {
        Log.w(TAG, "MediaSession unavailable; fallback AudioManager", e);
      }
    }
    keySent = sendKey(ctx, KeyEvent.KEYCODE_MEDIA_PAUSE);
    return keySent ? "AudioManager: da gui Pause (kiem tra video)"
                   : "Pause that bai (co the can ADB)";
  }
  public void resume(Context ctx) {
    if (controller != null) {
      try { controller.getTransportControls().play(); }
      catch (Exception e) { Log.e(TAG, "MediaSession play failed", e); }
    } else if (keySent) {
      sendKey(ctx, KeyEvent.KEYCODE_MEDIA_PLAY);
    }
    controller = null; keySent = false;
  }
}
