package io.linhsumi.studytv;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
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
  private String resumedActivity="";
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
  /**
   * Activity lifecycle events are per Activity, not per app. In particular,
   * ACTIVITY_STOPPED for an old YouTube activity may arrive after a new one
   * has resumed; that must never clear the foreground package.
   */
  private String detectForeground() {
    if(usage==null)return "";
    long end=System.currentTimeMillis();
    long begin=lastQueryMs==0||lastQueryMs>end
      ?Math.max(0,end-8L*3600000)
      :Math.max(0,lastQueryMs-500);
    lastQueryMs=end;
    try{
      UsageEvents events=usage.queryEvents(begin,end);
      if(events!=null){
        UsageEvents.Event event=new UsageEvents.Event();
        while(events.hasNextEvent()){
          events.getNextEvent(event);
          String pkg=event.getPackageName();
          if(pkg==null)continue;
          int type=event.getEventType();
          if(type==UsageEvents.Event.ACTIVITY_RESUMED){
            foreground=pkg;
            resumedActivity=event.getClassName()==null?"":event.getClassName();
          }else if(type==UsageEvents.Event.ACTIVITY_PAUSED
              &&pkg.equals(foreground)){
            // Do not let a previous activity of the same app erase a newer
            // resumed activity, as seen during YouTube TV page transitions.
            String paused=event.getClassName();
            if(resumedActivity.isEmpty()||paused==null||resumedActivity.equals(paused)){
              foreground="";
              resumedActivity="";
            }
          }
          // ACTIVITY_STOPPED belongs to one activity, not the current task.
        }
      }
    }catch(SecurityException error){
      Log.w(TAG,"UsageEvents rejected by TCL firmware",error);
      return "";
    }
    if(!foreground.isEmpty())return foreground;

    // Some Android TV firmware does not report a complete ACTIVITY_RESUMED
    // history to third-party apps. Fall back to the most recently USED app,
    // never to shell dumpsys (which regular apps cannot reliably access).
    // The MediaSession PLAYING check below is still mandatory before counting.
    try{
      List<UsageStats> stats=usage.queryUsageStats(
        UsageStatsManager.INTERVAL_DAILY,Math.max(0,end-24L*3600000),end);
      long newest=0;
      String candidate="";
      if(stats!=null)for(UsageStats stat:stats){
        String pkg=stat.getPackageName();
        long used=stat.getLastTimeUsed();
        if(pkg!=null&&!pkg.isEmpty()&&used>newest&&used<=end){
          newest=used;
          candidate=pkg;
        }
      }
      if(newest>=end-24L*3600000)return candidate;
    }catch(SecurityException error){
      Log.w(TAG,"UsageStats fallback rejected by TCL firmware",error);
    }
    return "";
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
