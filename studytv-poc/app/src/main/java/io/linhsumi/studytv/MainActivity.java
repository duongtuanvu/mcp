package io.linhsumi.studytv;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.view.ViewGroup;

public final class MainActivity extends Activity {
  private TextView status;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setBackgroundColor(0xff101c2e);
    box.setPadding(24, 24, 24, 24);
    TextView head = new TextView(this);
    head.setText("StudyTV · Native PoC");
    head.setTextSize(28);
    head.setTextColor(Color.WHITE);
    head.setGravity(Gravity.CENTER);
    box.addView(head, new LinearLayout.LayoutParams(-1, 95));
    status = new TextView(this);
    status.setTextColor(Color.WHITE);
    status.setGravity(Gravity.CENTER);
    status.setTextSize(17);
    box.addView(status, new LinearLayout.LayoutParams(-1, 85));
    add(box, "1. Cap quyen hien thi tren ung dung khac", () -> {
      try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:" + getPackageName()))); }
      catch (Exception error) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    });
    add(box, "2. Cap quyen MediaSession (tuy chon)", () -> {
      try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
      catch (Exception error) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    });
    add(box, "3. Hien 3 cau hoi", () -> {
      if (!Settings.canDrawOverlays(this)) {
        status.setText("Chua duoc cap quyen overlay"); return;
      }
      startForegroundService(new Intent(this, QuizService.class)); finish();
    });
    setContentView(box);
  }
  private void add(LinearLayout box, String title, Runnable click) {
    Button b = new Button(this);
    b.setText(title); b.setAllCaps(false); b.setTextSize(18);
    b.setOnClickListener(v -> click.run());
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(760, 78);
    lp.bottomMargin = 8;
    box.addView(b, lp);
  }
  @Override protected void onResume() {
    super.onResume();
    if (status != null) status.setText("Overlay: " +
      (Settings.canDrawOverlays(this) ? "DA CAP" : "CHUA CAP") +
      " | MediaSession: " + (MediaListener.enabled(this) ? "DA CAP" : "CHUA CAP"));
  }
}
