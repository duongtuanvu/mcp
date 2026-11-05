package io.linhsumi.studytv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.widget.Toast;

public final class QuizReceiver extends BroadcastReceiver {
  private static final String BASE="io.linhsumi.studytv.";
  @Override public void onReceive(Context ctx, Intent intent) {
    String action=intent==null?"":intent.getAction();
    if((BASE+"START").equals(action)||(BASE+"SHOW").equals(action)
       ||(BASE+"HIDE").equals(action)||(BASE+"STOP").equals(action)
       ||(BASE+"CONFIGURE_GATEWAY").equals(action)
       ||(BASE+"PAIR_ACCOUNT").equals(action)) {
      if(((BASE+"START").equals(action)||(BASE+"SHOW").equals(action))
        && !Settings.canDrawOverlays(ctx)) {
        Toast.makeText(ctx,"StudyTV cần quyền hiển thị trên ứng dụng khác",Toast.LENGTH_LONG).show();
        return;
      }
      Intent service=new Intent(ctx,QuizService.class).setAction(action);
      if((BASE+"START").equals(action)) {
        service.putExtra("minutes",intent.getIntExtra("minutes",5));
        service.putExtra("questions",intent.getIntExtra("questions",5));
      }
      if((BASE+"CONFIGURE_GATEWAY").equals(action)){
        service.putExtra("url",intent.getStringExtra("url"));
        service.putExtra("token",intent.getStringExtra("token"));
      }
      if((BASE+"PAIR_ACCOUNT").equals(action))
        service.putExtra("code",intent.getStringExtra("code"));
      ctx.startForegroundService(service);
    } else if((BASE+"STATUS").equals(action)) {
      SharedPreferences p=ctx.getSharedPreferences("config",Context.MODE_PRIVATE);
      long remaining=Math.max(0,p.getInt("minutes",5)*60_000L-p.getLong("watchedMs",0));
      String status="enabled="+p.getBoolean("enabled",false)
        +" phase="+p.getString("phase","?")
        +" remainingSeconds="+(remaining+999)/1000
        +" watching="+p.getBoolean("watching",false)
        +" reason="+p.getString("watchReason","?")
        +" correct="+p.getInt("correct",0)
        +" wrong="+p.getInt("wrong",0)
        +" grade="+ctx.getSharedPreferences("grade_bank",Context.MODE_PRIVATE).getInt("grade",3);
      Log.i("StudyTV",status);
      Toast.makeText(ctx,status,Toast.LENGTH_LONG).show();
    } else if((BASE+"TEST_PAUSE").equals(action)||(BASE+"TEST_PLAY").equals(action)) {
      int key=action.endsWith("TEST_PAUSE")?KeyEvent.KEYCODE_MEDIA_PAUSE:KeyEvent.KEYCODE_MEDIA_PLAY;
      Log.i("StudyTV","TEST key="+key+" dispatched="+MediaBridge.sendKey(ctx,key));
    }
  }
}
