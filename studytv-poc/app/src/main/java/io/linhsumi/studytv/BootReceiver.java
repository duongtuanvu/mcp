package io.linhsumi.studytv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/** Start a tiny foreground service after true Android boot or app upgrade. */
public final class BootReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    String action=intent==null?"":intent.getAction();
    if (Intent.ACTION_BOOT_COMPLETED.equals(action) ||
        Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
      try {
        context.startForegroundService(new Intent(context, QuizService.class)
          .setAction(QuizService.PREFIX+"RESTORE"));
        Log.i("StudyTV","Service boot requested: "+action);
      } catch(Exception error) {
        Log.e("StudyTV","Could not start StudyTV at boot",error);
      }
    }
  }
}
