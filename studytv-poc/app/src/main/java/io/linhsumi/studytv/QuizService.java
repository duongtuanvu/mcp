package io.linhsumi.studytv;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.DisplayMetrics;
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
  private static final String TAG = "StudyTV";
  public static final String PREFIX = "io.linhsumi.studytv.";
  private static final int FGS_ID = 4;
  private final Handler handler = new Handler(Looper.getMainLooper());
  private final MediaBridge media = new MediaBridge();
  private final int[] buttonColors = {0xff246de8, 0xff8a48df, 0xff0c9d8a, 0xffef8252};
  private final int[] subjectColors = {0xfff8bf49, 0xff54d7ff, 0xff8be88a, 0xffffa5d7};
  private WindowManager wm;
  private FrameLayout overlay;
  private LinearLayout panel;
  private TextView subjectView, countView, starsView, questionView, feedbackView, footerView;
  private Button[] choices;
  private QuestionBank.Deck deck;
  private QuestionBank.Question current;
  private boolean enabled=false, locked=false, finished=false;
  private int minutes=5, target=5, correct=0, wrong=0, asked=0;
  private long dueElapsed=0L;
  private final Runnable dueTask = this::onDue;

  @Override public void onCreate() {
    super.onCreate();
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    nm.createNotificationChannel(new NotificationChannel("studytv", "StudyTV học vui", NotificationManager.IMPORTANCE_LOW));
    startForeground(FGS_ID, notification("StudyTV sẵn sàng"));
  }

  private Notification notification(String msg) {
    return new Notification.Builder(this, "studytv")
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("StudyTV · Học vui trên TV")
        .setContentText(msg)
        .setCategory(Notification.CATEGORY_SERVICE)
        .setOngoing(true).build();
  }
  private void notifyState(String msg) {
    ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(FGS_ID,notification(msg));
  }
  private SharedPreferences prefs() { return getSharedPreferences("config",MODE_PRIVATE); }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    final String action = intent == null ? "RESTORE" : intent.getAction();
    if (PREFIX.concat("START").equals(action)) {
      if (!Settings.canDrawOverlays(this)) {
        Log.e(TAG,"START failed: overlay permission missing");
        stopSelf(); return START_NOT_STICKY;
      }
      resetCurrentRound();
      minutes=Math.max(1, Math.min(180, intent.getIntExtra("minutes",5)));
      target=Math.max(1, Math.min(30, intent.getIntExtra("questions",5)));
      enabled=true;
      deck=new QuestionBank.Deck();
      dueElapsed=SystemClock.elapsedRealtime()+minutes*60_000L;
      persist("waiting");
      schedule();
      Log.i(TAG,"START minutes="+minutes+" questions="+target+"; countdown begins now");
      return START_STICKY;
    }
    if (PREFIX.concat("SHOW").equals(action)) {
      if (!Settings.canDrawOverlays(this)) {
        Log.e(TAG,"SHOW failed: overlay permission missing");
        if (!enabled) stopSelf();
        return enabled?START_STICKY:START_NOT_STICKY;
      }
      handler.removeCallbacks(dueTask);
      if (overlay == null) startRound();
      return enabled?START_STICKY:START_NOT_STICKY;
    }
    if (PREFIX.concat("HIDE").equals(action)) {
      if (overlay != null) {
        closeRound(true);
      } else if (enabled) {
        scheduleNextRound();
      } else {
        stopSelf();
      }
      return enabled?START_STICKY:START_NOT_STICKY;
    }
    if ("RESTORE".equals(action) && prefs().getBoolean("enabled",false)) {
      enabled=true;
      minutes=prefs().getInt("minutes",5);
      target=prefs().getInt("target",5);
      dueElapsed=prefs().getLong("dueElapsed",0L);
      if (dueElapsed<=0 || dueElapsed>SystemClock.elapsedRealtime()+minutes*60_000L+5000) {
        dueElapsed=SystemClock.elapsedRealtime()+minutes*60_000L;
      }
      deck=new QuestionBank.Deck();
      schedule();
      Log.i(TAG,"Restored timer after process restart");
      return START_STICKY;
    }
    if (overlay == null) stopSelf();
    return START_NOT_STICKY;
  }

  private void persist(String phase) {
    prefs().edit()
      .putBoolean("enabled", enabled)
      .putInt("minutes",minutes)
      .putInt("target",target)
      .putInt("correct",correct)
      .putInt("wrong",wrong)
      .putString("phase",phase)
      .putLong("dueElapsed",dueElapsed)
      .apply();
  }
  private void schedule() {
    handler.removeCallbacks(dueTask);
    long remaining=Math.max(0,dueElapsed-SystemClock.elapsedRealtime());
    handler.postDelayed(dueTask,remaining);
    notifyState("Cứ "+minutes+" phút · đúng "+target+" câu · đang đếm giờ");
    Log.i(TAG,"Scheduled quiz in "+remaining/1000+" seconds");
  }
  private void onDue() {
    if (!enabled || overlay!=null) return;
    if (!Settings.canDrawOverlays(this)) {
      Log.e(TAG,"Overlay permission revoked. Stopping StudyTV.");
      enabled=false; persist("no_permission"); stopSelf();
      return;
    }
    startRound();
  }
  private void resetCurrentRound() {
    handler.removeCallbacksAndMessages(null);
    removeOverlay();
    media.resume(this);
    correct=0; wrong=0; asked=0;
    locked=false; finished=false;
  }
  private void startRound() {
    if (overlay!=null) return;
    if (deck==null) deck=new QuestionBank.Deck();
    handler.removeCallbacks(dueTask);
    correct=0; wrong=0; asked=0; locked=false; finished=false;
    String pauseStatus=media.pause(this);
    try {
      buildOverlay();
      nextQuestion();
      notifyState("Đang làm trắc nghiệm · cần đúng "+target+" câu");
      persist("quiz");
      Log.i(TAG,"Quiz opened, pause="+pauseStatus+", goal="+target);
    } catch(Exception error) {
      Log.e(TAG,"Cannot show overlay",error);
      removeOverlay();
      media.resume(this);
      if (enabled) scheduleNextRound(); else stopSelf();
    }
  }

  private int dp(float value) { return (int)(value*getResources().getDisplayMetrics().density+0.5f); }
  private GradientDrawable solid(int color,int r) {
    GradientDrawable d=new GradientDrawable();
    d.setColor(color);
    d.setCornerRadius(dp(r));
    return d;
  }
  private GradientDrawable gradient(int[] colors, int radius) {
    GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,colors);
    d.setCornerRadius(dp(radius));
    return d;
  }
  private TextView text(int size, int color, boolean bold) {
    TextView t=new TextView(this);
    t.setTextColor(color);
    t.setTextSize(size);
    t.setGravity(Gravity.CENTER);
    if (bold) t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    return t;
  }
  private LinearLayout.LayoutParams rowParams(int height) {
    return new LinearLayout.LayoutParams(-1,dp(height));
  }
  private void buildOverlay() {
    wm=(WindowManager)getSystemService(WINDOW_SERVICE);
    overlay=new FrameLayout(this);
    overlay.setBackground(gradient(new int[]{0xff152761,0xff5a3098,0xff932f7b},0));
    overlay.setFocusableInTouchMode(true);
    overlay.setOnKeyListener((v,k,e)->k==KeyEvent.KEYCODE_BACK);
    panel=new LinearLayout(this);
    panel.setOrientation(LinearLayout.VERTICAL);
    panel.setGravity(Gravity.CENTER_HORIZONTAL);
    panel.setPadding(dp(24),dp(16),dp(24),dp(16));
    panel.setBackground(gradient(new int[]{0xff122c52,0xff23264a},24));
    DisplayMetrics dm=getResources().getDisplayMetrics();
    int available=dm.widthPixels-dp(44);
    FrameLayout.LayoutParams pp=new FrameLayout.LayoutParams(Math.min(dp(790),available),-2,Gravity.CENTER);
    overlay.addView(panel,pp);

    TextView heading=text(23,0xffffd86b,true);
    heading.setText("★  STUDY TV  ★  THỬ THÁCH HỌC VUI");
    panel.addView(heading,rowParams(38));

    LinearLayout header=new LinearLayout(this);
    header.setGravity(Gravity.CENTER_VERTICAL);
    header.setOrientation(LinearLayout.HORIZONTAL);
    panel.addView(header,rowParams(36));
    subjectView=text(17,0xff12254a,true);
    subjectView.setBackground(solid(0xfff8bf49,15));
    header.addView(subjectView,new LinearLayout.LayoutParams(dp(180),dp(34)));
    countView=text(17,0xffffffff,true);
    header.addView(countView,new LinearLayout.LayoutParams(0,dp(36),1));
    starsView=text(21,0xffffd45e,true);
    panel.addView(starsView,rowParams(33));

    questionView=text(25,Color.WHITE,true);
    questionView.setPadding(dp(12),dp(3),dp(12),dp(3));
    questionView.setBackground(solid(0x904f457a,15));
    panel.addView(questionView,rowParams(98));
    LinearLayout.LayoutParams gap=new LinearLayout.LayoutParams(-1,dp(10));
    panel.addView(new View(this),gap);

    choices=new Button[4];
    for(int row=0;row<2;row++){
      LinearLayout line=new LinearLayout(this);
      line.setOrientation(LinearLayout.HORIZONTAL);
      LinearLayout.LayoutParams lineP=rowParams(80); lineP.bottomMargin=dp(9);
      panel.addView(line,lineP);
      for(int col=0;col<2;col++) {
        final int idx=row*2+col;
        Button b=new Button(this);
        b.setId(View.generateViewId());
        b.setTextSize(20);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setFocusable(true);
        b.setPadding(dp(8),dp(6),dp(8),dp(6));
        b.setBackground(choiceBackground(idx,false));
        b.setOnFocusChangeListener((view,focus)->{
          view.setBackground(choiceBackground(idx,focus));
          view.setScaleX(focus?1.025f:1.0f);
          view.setScaleY(focus?1.025f:1.0f);
        });
        b.setOnKeyListener((view,key,event)->key==KeyEvent.KEYCODE_BACK);
        b.setOnClickListener(view->answer(idx));
        LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(0,-1,1);
        if(col==0) bp.rightMargin=dp(9);
        line.addView(b,bp);
        choices[idx]=b;
      }
    }
    choices[0].setNextFocusRightId(choices[1].getId());
    choices[0].setNextFocusDownId(choices[2].getId());
    choices[1].setNextFocusLeftId(choices[0].getId());
    choices[1].setNextFocusDownId(choices[3].getId());
    choices[2].setNextFocusUpId(choices[0].getId());
    choices[2].setNextFocusRightId(choices[3].getId());
    choices[3].setNextFocusUpId(choices[1].getId());
    choices[3].setNextFocusLeftId(choices[2].getId());
    feedbackView=text(16,0xffcdf6ff,false);
    panel.addView(feedbackView,rowParams(51));
    footerView=text(13,0xffc6cde5,false);
    footerView.setText("▲ ▼ ◀ ▶ để chọn  •  OK để trả lời  •  Bố mẹ điều khiển qua iPhone");
    panel.addView(footerView,rowParams(32));

    WindowManager.LayoutParams window=new WindowManager.LayoutParams(-1,-1,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN|WindowManager.LayoutParams.FLAG_FULLSCREEN,
      PixelFormat.TRANSLUCENT);
    window.gravity=Gravity.CENTER;
    wm.addView(overlay,window);
  }
  private GradientDrawable choiceBackground(int idx, boolean focus) {
    int c=buttonColors[idx];
    GradientDrawable d=gradient(new int[]{c, shade(c)},13);
    d.setStroke(dp(focus?4:1),focus?0xffffffff:0x77ffffff);
    return d;
  }
  private int shade(int color) {
    return Color.rgb((int)(Color.red(color)*.77),(int)(Color.green(color)*.77),(int)(Color.blue(color)*.77));
  }
  private String stars() {
    StringBuilder result=new StringBuilder();
    int n=Math.min(7,target);
    int lit=(int)Math.round((double)correct*n/target);
    for(int i=0;i<n;i++) result.append(i<lit?"★  ":"☆  ");
    return result.toString();
  }
  private void drawProgress() {
    countView.setText("ĐÚNG "+correct+"/"+target+"   •   SAI "+wrong);
    starsView.setText(stars());
  }
  private void nextQuestion() {
    if (overlay==null||finished) return;
    current=deck.next();
    asked++;
    locked=false;
    drawProgress();
    subjectView.setText(QuestionBank.SUBJECTS[current.subject]);
    subjectView.setBackground(solid(subjectColors[current.subject],14));
    questionView.setText(current.text);
    feedbackView.setText("Chọn đáp án con cho là đúng nhé!");
    for(int i=0;i<4;i++){
      choices[i].setVisibility(View.VISIBLE);
      choices[i].setEnabled(true);
      choices[i].setText(((char)('A'+i))+". "+current.options[i]);
      choices[i].setBackground(choiceBackground(i,false));
    }
    choices[0].requestFocus();
    persist("quiz");
  }
  private void answer(int chosen) {
    if (locked||finished||overlay==null||current==null) return;
    locked=true;
    boolean good=chosen==current.correct;
    if(good) correct++; else wrong++;
    drawProgress();
    String answer=current.options[current.correct];
    feedbackView.setText(good
      ? "★ CHÍNH XÁC!  "+current.explanation
      : "Chưa đúng. Đáp án: "+answer+". "+current.explanation);
    feedbackView.setTextColor(good?0xffa8ffbd:0xffffdf9a);
    for(Button b:choices) b.setEnabled(false);
    persist("quiz");
    if(correct>=target) handler.postDelayed(this::showSuccess,1900);
    else handler.postDelayed(this::nextQuestion,2100);
  }
  private void showSuccess() {
    if(overlay==null||finished) return;
    finished=true;
    subjectView.setText("HOÀN THÀNH");
    subjectView.setBackground(solid(0xff90efb2,15));
    questionView.setText("Tuyệt vời! Con đã trả lời đúng "+target+" câu! ★");
    feedbackView.setText("Tổng "+asked+" câu • "+wrong+" câu sai. Chuẩn bị xem tiếp nhé!");
    for(Button b:choices) b.setVisibility(View.GONE);
    panel.requestFocus();
    handler.postDelayed(()->closeRound(false),2400);
  }
  private void removeOverlay() {
    if(overlay!=null&&wm!=null){
      try { wm.removeViewImmediate(overlay); }
      catch(Exception e){Log.w(TAG,"Overlay cleanup",e);}
    }
    overlay=null;
  }
  private void closeRound(boolean skipped) {
    handler.removeCallbacksAndMessages(null);
    removeOverlay();
    media.resume(this);
    Log.i(TAG,(skipped?"Quiz skipped by parent":"Quiz completed")+
        " correct="+correct+" wrong="+wrong+" total="+asked);
    current=null;
    if(enabled) scheduleNextRound();
    else stopSelf();
  }
  private void scheduleNextRound() {
    dueElapsed=SystemClock.elapsedRealtime()+minutes*60_000L;
    correct=wrong=asked=0;
    persist("waiting");
    schedule();
  }
  @Override public void onDestroy() {
    handler.removeCallbacksAndMessages(null);
    removeOverlay();
    media.resume(this);
    super.onDestroy();
  }
  @Override public IBinder onBind(Intent i) { return null; }
}
