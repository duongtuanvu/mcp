package io.linhsumi.studytv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.widget.Toast;

public final class QuizReceiver extends BroadcastReceiver {
  private static final String BASE="io.linhsumi.studytv.";
  @Override public void onReceive(Context ctx, Intent intent) {
    String action=intent==null?"":intent.getAction();
    if ((BASE+"START").equals(action)||(BASE+"SHOW").equals(action)||(BASE+"HIDE").equals(action)) {
      if(!(BASE+"HIDE").equals(action) && !Settings.canDrawOverlays(ctx)){
        Log.e("StudyTV","Overlay permission missing; please open StudyTV and grant permission");
        Toast.makeText(ctx,"StudyTV cần quyền hiển thị trên ứng dụng khác",Toast.LENGTH_LONG).show();
        return;
      }
      Intent service=new Intent(ctx,QuizService.class).setAction(action);
      if ((BASE+"START").equals(action)) {
        service.putExtra("minutes",intent.getIntExtra("minutes",5));
        service.putExtra("questions",intent.getIntExtra("questions",5));
      }
      ctx.startForegroundService(service);
    } else if((BASE+"STOP").equals(action)) {
      ctx.getSharedPreferences("config",Context.MODE_PRIVATE).edit()
        .putBoolean("enabled",false).putString("phase","stopped").apply();
      ctx.stopService(new Intent(ctx,QuizService.class));
      Log.i("StudyTV","STOP: timer disabled and overlay closed");
    } else if((BASE+"STATUS").equals(action)) {
      SharedPreferences p=ctx.getSharedPreferences("config",Context.MODE_PRIVATE);
      long due=p.getLong("dueElapsed",0);
      long seconds=Math.max(0,(due-SystemClock.elapsedRealtime())/1000);
      String status="STATUS enabled="+p.getBoolean("enabled",false)+
        " minutes="+p.getInt("minutes",5)+" questions="+p.getInt("target",5)+
        " phase="+p.getString("phase","none")+" dueInSec="+seconds+
        " correct="+p.getInt("correct",0)+" wrong="+p.getInt("wrong",0);
      Log.i("StudyTV",status);
      Toast.makeText(ctx,status,Toast.LENGTH_LONG).show();
    } else if((BASE+"TEST_PAUSE").equals(action)||(BASE+"TEST_PLAY").equals(action)) {
      int key=action.endsWith("TEST_PAUSE")?KeyEvent.KEYCODE_MEDIA_PAUSE:KeyEvent.KEYCODE_MEDIA_PLAY;
      Log.i("StudyTV","TEST key="+key+" dispatched="+MediaBridge.sendKey(ctx,key));
    }
  }
}
