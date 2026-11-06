package io.linhsumi.studytv;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.PowerManager;
import android.os.Process;
import android.util.Log;
import java.util.List;

/**
 * Fail-closed gate: count viewing time only when YouTube is the foreground app
 * AND its MediaSession reports active playback. Requires one-time permission
 * grants for Usage Access and Notification Listener.
 */
public final class PlaybackObserver {
  private static final String TAG="StudyTV";
  private final Context context;
  private final UsageStatsManager usage;
  private final MediaSessionManager sessions;
  private final PowerManager power;
  private String foreground="";
  private long lastQueryMs=0;
  private String reason="Chưa có dữ liệu";
  PlaybackObserver(Context context) {
    this.context=context.getApplicationContext();
    usage=(UsageStatsManager)this.context.getSystemService(Context.USAGE_STATS_SERVICE);
    sessions=(MediaSessionManager)this.context.getSystemService(Context.MEDIA_SESSION_SERVICE);
    power=(PowerManager)this.context.getSystemService(Context.POWER_SERVICE);
  }
  public static boolean usageAccess(Context context) {
    AppOpsManager appOps=(AppOpsManager)context.getSystemService(Context.APP_OPS_SERVICE);
    if (appOps==null) return false;
    return appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),context.getPackageName())==AppOpsManager.MODE_ALLOWED;
  }
  public static boolean isYouTube(String name) {
    return name!=null && (name.equals("com.google.android.youtube.tv")
      ||name.equals("com.google.android.youtube")
      ||name.equals("com.google.android.apps.youtube.unplugged"));
  }
  private String detectForeground() {
    if(usage==null) return "";
    long end=System.currentTimeMillis();
    // Scan the recent window once, then only newly reported events.
    long begin=lastQueryMs==0?Math.max(0,end-8L*3600000):Math.max(0,lastQueryMs-500);
    lastQueryMs=end;
    UsageEvents events=usage.queryEvents(begin,end);
    if(events!=null){
      UsageEvents.Event event=new UsageEvents.Event();
      while(events.hasNextEvent()) {
        events.getNextEvent(event);
        if(event.getEventType()==UsageEvents.Event.ACTIVITY_RESUMED
            && event.getPackageName()!=null) {
          foreground=event.getPackageName();
        } else if((event.getEventType()==UsageEvents.Event.ACTIVITY_PAUSED
              ||event.getEventType()==UsageEvents.Event.ACTIVITY_STOPPED)
            && event.getPackageName()!=null && event.getPackageName().equals(foreground)) {
          foreground="";
        }
      }
    }
    return foreground;
  }
  public boolean isWatching() {
    if(power==null||!power.isInteractive()) { reason="TV đang ngủ/tắt màn hình"; return false; }
    if(!usageAccess(context)){reason="Chưa có quyền Usage Access";return false;}
    if(!MediaListener.enabled(context)){reason="Chưa có quyền Notification Access";return false;}
    String fg=detectForeground();
    if(!isYouTube(fg)){
      reason=fg.isEmpty()
        ?"Không xác định được ứng dụng ở màn hình trước"
        :"Ứng dụng hiện tại: "+fg+" (chỉ đếm khi YouTube đang phát)";
      return false;
    }
    try {
      List<MediaController> list=sessions.getActiveSessions(MediaListener.component(context));
      for(MediaController controller:list) {
        if(!isYouTube(controller.getPackageName()))continue;
        PlaybackState state=controller.getPlaybackState();
        if(state!=null&&state.getState()==PlaybackState.STATE_PLAYING&&state.getPlaybackSpeed()>0f) {
          reason="YouTube đang phát";
          return true;
        }
      }
      reason="YouTube đã mở nhưng chưa báo MediaSession PLAYING (video có đang phát không?)";
    }catch(Exception error) {
      reason="Không đọc được MediaSession";
      Log.w(TAG,"Playback probe failed",error);
    }
    return false;
  }
  public String reason(){return reason;}
}
