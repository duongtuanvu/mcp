package io.linhsumi.studytv;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class QuizService extends Service {
  private static final String TAG = "StudyTV-PoC";
  private final Handler handler = new Handler(Looper.getMainLooper());
  private final String[] questions = {
    "8 × 7 bang bao nhieu?", "Tu nao chi hoat dong?", "'Con meo' trong tieng Anh la gi?"
  };
  private final String[][] options = {
    {"54", "56", "63", "64"}, {"Xanh", "Nhay", "Cao", "Tron"},
    {"Bird", "Cat", "Dog", "Fish"}
  };
  private final int[] answers = {1,1,1};
  private final MediaBridge media = new MediaBridge();
  private WindowManager wm;
  private FrameLayout overlay;
  private LinearLayout card;
  private TextView progress, question, feedback, mediaStatus;
  private Button[] buttons;
  private int index, score;
  private boolean locked, completed;
  @Override public void onCreate() {
    super.onCreate();
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("studytv", "StudyTV overlay", NotificationManager.IMPORTANCE_LOW));
    Notification n = new Notification.Builder(this, "studytv")
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle("StudyTV").setContentText("Dang hien thi 3 cau hoi")
      .setOngoing(true).build();
    startForeground(3, n);
  }
  @Override public int onStartCommand(Intent i, int flags, int id) {
    if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY; }
    if (overlay == null) {
      String msg = media.pause(this);
      buildUi(msg);
      render();
    }
    return START_NOT_STICKY;
  }
  private GradientDrawable bg(int c, int radius) {
    GradientDrawable b = new GradientDrawable();
    b.setColor(c);
    b.setCornerRadius(radius);
    return b;
  }
  private TextView label(int size, int color) {
    TextView t = new TextView(this);
    t.setTextSize(size); t.setTextColor(color); t.setGravity(Gravity.CENTER);
    return t;
  }
  private void buildUi(String msg) {
    wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    overlay = new FrameLayout(this);
    overlay.setBackgroundColor(0xf90c172b);
    overlay.setFocusableInTouchMode(true);
    overlay.setOnKeyListener((v,k,e) -> {
      if (k == KeyEvent.KEYCODE_BACK) {
        if (e.getAction() == KeyEvent.ACTION_UP) dismiss();
        return true;
      }
      return false;
    });
    card = new LinearLayout(this);
    card.setOrientation(LinearLayout.VERTICAL);
    card.setPadding(24,20,24,18);
    card.setBackground(bg(0xff182c48,18));
    card.setGravity(Gravity.CENTER_HORIZONTAL);
    FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(750,-2,Gravity.CENTER);
    overlay.addView(card,cp);
    progress = label(19,0xff99caff);
    card.addView(progress,new LinearLayout.LayoutParams(-1,44));
    question = label(30,Color.WHITE);
    card.addView(question,new LinearLayout.LayoutParams(-1,90));
    buttons = new Button[4];
    for (int j=0;j<4;j++) {
      int answer = j;
      Button b = new Button(this);
      b.setTextSize(21);
      b.setAllCaps(false);
      b.setTextColor(Color.WHITE);
      b.setBackground(bg(0xff294562,10));
      b.setOnClickListener(v -> choose(answer));
      b.setFocusable(true);
      LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1,65);
      p.bottomMargin = 8;
      card.addView(b,p);
      buttons[j] = b;
    }
    feedback = label(19,0xffffe0a1);
    card.addView(feedback,new LinearLayout.LayoutParams(-1,48));
    mediaStatus = label(13,0xffa8bad3);
    mediaStatus.setText(msg + "\nBACK de thoat");
    card.addView(mediaStatus,new LinearLayout.LayoutParams(-1,55));
    WindowManager.LayoutParams wp = new WindowManager.LayoutParams(-1,-1,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_FULLSCREEN,
      PixelFormat.TRANSLUCENT);
    wm.addView(overlay,wp);
  }
  private void render() {
    locked = false;
    progress.setText("CAU " + (index+1) + "/" + questions.length);
    question.setText(questions[index]);
    feedback.setText("Chon dap an bang remote, bam OK");
    for (int k=0;k<4;k++) {
      buttons[k].setVisibility(View.VISIBLE);
      buttons[k].setEnabled(true);
      buttons[k].setText("" + (char)('A'+k) + ". " + options[index][k]);
      buttons[k].setBackground(bg(0xff294562,10));
      buttons[k].setOnFocusChangeListener((v,f) -> v.setBackground(bg(f ? 0xff2370dd : 0xff294562,10)));
    }
    buttons[0].requestFocus();
  }
  private void choose(int chosen) {
    if (locked || completed) return;
    locked = true;
    boolean right = chosen == answers[index];
    if (right) score++;
    feedback.setText(right ? "Chinh xac!" : "Chua dung. Dap an: " + (char)('A'+answers[index]));
    for (Button b: buttons) b.setEnabled(false);
    handler.postDelayed(() -> {
      if (completed || overlay == null) return;
      index++;
      if (index < questions.length) render();
      else showResult();
    },1200);
  }
  private void showResult() {
    completed = true;
    progress.setText("HOAN THANH");
    question.setText("Con tra loi dung " + score + "/3 cau!");
    feedback.setText("Dang quay lai TV ...");
    for (int k=0;k<4;k++) buttons[k].setVisibility(View.GONE);
    handler.postDelayed(this::dismiss,2600);
  }
  private void dismiss() {
    if (overlay != null) {
      try { wm.removeViewImmediate(overlay); }
      catch (Exception e) { Log.e(TAG,"Remove overlay",e); }
      overlay = null;
    }
    media.resume(this);
    stopSelf();
  }
  @Override public void onDestroy() {
    handler.removeCallbacksAndMessages(null);
    if (overlay != null && wm != null) {
      try { wm.removeViewImmediate(overlay); } catch (Exception ignored) { }
      overlay = null;
    }
    media.resume(this);
    super.onDestroy();
  }
  @Override public IBinder onBind(Intent intent) { return null; }
}
