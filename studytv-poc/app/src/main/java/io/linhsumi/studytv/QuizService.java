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
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;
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
  private LocalApiServer api;
  private PlaybackObserver observer;
  private GradeQuestionStore gradeStore;
  private GatewayClient gateway;
  private StudyTvUpdater updater;
  private boolean pendingDeckReset=false;
  private static final long WATCH_POLL_MS=5_000L;
  private long watchedMs=0L, lastTickMs=0L, lastPersistMs=0L;
  private boolean watching=false;
  private String watchReason="Chưa theo dõi YouTube";
  private final Runnable tickTask=this::onTick;
  private float layoutScale;
  private View progressFill;
  private TextView[] keys;
  private LinearLayout[] answerRows;
  private WindowManager wm;
  private FrameLayout overlay;
  private LinearLayout panel;
  private TextView subjectView, countView, questionView, feedbackView;
  private Button[] choices;
  private QuestionDiagramView diagramView;
  private TextToSpeech tts;
  private boolean englishReady=false;
  private GradeQuestionStore.Deck deck;
  private QuestionBank.Question current;
  private long questionStartedMs=0L, questionAskedAt=0L;
  private String questionId="";
  private boolean enabled=false, locked=false, finished=false;
  private int minutes=5, target=5, correct=0, wrong=0, asked=0;

  @Override public void onCreate() {
    super.onCreate();
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    nm.createNotificationChannel(new NotificationChannel("studytv", "StudyTV học vui", NotificationManager.IMPORTANCE_LOW));
    startForeground(FGS_ID, notification("StudyTV API hoạt động · chờ YouTube"));
    observer=new PlaybackObserver(this);
    api=new LocalApiServer(this);
    api.start();
    gradeStore=new GradeQuestionStore(this);
    tts=new TextToSpeech(this,status->handler.post(()->{
      if(tts!=null&&status==TextToSpeech.SUCCESS){
        int result=tts.setLanguage(Locale.US);
        englishReady=result>=TextToSpeech.LANG_AVAILABLE;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
          @Override public void onStart(String id){}
          @Override public void onDone(String id){}
          @Override public void onError(String id){
            handler.post(()->{
              if(overlay!=null&&!locked&&!finished&&current!=null&&questionId.equals(id))
                questionView.setText(current.fallback);
            });
          }
        });
      }
    }));
    gateway=new GatewayClient(this,gradeStore,new GatewayClient.Listener(){
      @Override public boolean onRemoteCommand(String command,int min,int count){
        if("START".equals(command)){
          if(min<1||min>180||count<1||count>30||!Settings.canDrawOverlays(QuizService.this))return false;
          onStartCommand(new Intent(QuizService.this,QuizService.class)
            .setAction(PREFIX+"START").putExtra("minutes",min).putExtra("questions",count),0,0);
          return enabled;
        }
        if("STOP".equals(command)){
          onStartCommand(new Intent(QuizService.this,QuizService.class).setAction(PREFIX+"STOP"),0,0);
          return !enabled;
        }
        if("QUIZ".equals(command)){
          if(!Settings.canDrawOverlays(QuizService.this))return false;
          onStartCommand(new Intent(QuizService.this,QuizService.class).setAction(PREFIX+"SHOW"),0,0);
          return overlay!=null;
        }
        return false;
      }
      @Override public void onBankActivated(int grade,int version){
        if(overlay!=null) pendingDeckReset=true;
        else {
          deck=gradeStore.newDeck();
          pendingDeckReset=false;
        }
        Log.i(TAG,"Grade bank active: "+grade+", revision "+version);
      }
    });
    gateway.start();
    updater=new StudyTvUpdater(this,()->overlay!=null);
    updater.start();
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

  @Override public int onStartCommand(Intent intent,int flags,int startId) {
    String action=intent==null?PREFIX+"RESTORE":intent.getAction();
    if((PREFIX+"ACCOUNT_AUTH_SUCCESS").equals(action)){
      if(overlay!=null){
        android.widget.Toast.makeText(this,"Hoàn thành bài học trước khi đổi tài khoản",
          android.widget.Toast.LENGTH_LONG).show();
        return START_STICKY;
      }
      try{
        gateway.setAuthenticatedAccount(intent.getStringExtra("username"),
          intent.getStringExtra("deviceToken"));
        android.widget.Toast.makeText(this,"Đăng nhập StudyTV thành công",
          android.widget.Toast.LENGTH_LONG).show();
      }catch(Exception e){Log.e(TAG,"Account login configuration failed",e);}
      return START_STICKY;
    }
    if((PREFIX+"ACCOUNT_LOGOUT").equals(action)){
      enabled=false;
      resetCurrentRound();
      watchedMs=0;watching=false;lastTickMs=0;
      watchReason="Đã đăng xuất khỏi StudyTV";
      persist("disabled");
      gateway.logoutAuthenticatedAccount();
      notifyState("Đã đăng xuất · dịch vụ StudyTV đang chờ đăng nhập");
      return START_STICKY;
    }
    if((PREFIX+"CONFIGURE_GATEWAY").equals(action)){
      String url=intent.getStringExtra("url");
      String token=intent.getStringExtra("token");
      try{gateway.configure(url,token);Log.i(TAG,"Gateway configured");}
      catch(Exception error){Log.e(TAG,"Invalid gateway configuration",error);}
      return START_STICKY;
    }
    if ((PREFIX+"STOP").equals(action)) {
      enabled=false;
      handler.removeCallbacksAndMessages(null);
      removeOverlay();
      media.resume(this);
      correct=wrong=asked=0;
      watchedMs=0; watching=false; lastTickMs=0;
      watchReason="StudyTV đã tắt; API vẫn hoạt động";
      persist("disabled");
      notifyState("StudyTV đã tắt · API vẫn hoạt động");
      Log.i(TAG,"STOP: cleared countdown. HTTP API remains online.");
      return START_STICKY;
    }
    if ((PREFIX+"START").equals(action)) {
      if (!Settings.canDrawOverlays(this)) {
        Log.e(TAG,"START failed: missing overlay permission");
        notifyState("Cần cấp quyền hiển thị trên ứng dụng khác");
        return START_STICKY;
      }
      resetCurrentRound();
      minutes=Math.max(1,Math.min(180,intent.getIntExtra("minutes",5)));
      target=Math.max(1,Math.min(30,intent.getIntExtra("questions",5)));
      enabled=true;
      deck=gradeStore.newDeck();
      watchedMs=0;
      watching=false;
      lastTickMs=0;
      watchReason="Đã kích hoạt, đang chờ YouTube phát";
      persist("waiting");
      scheduleTick();
      Log.i(TAG,"START: minutes="+minutes+" correctTarget="+target+
          " (counts only verified YouTube playback)");
      return START_STICKY;
    }
    if ((PREFIX+"SHOW").equals(action)) {
      if(!Settings.canDrawOverlays(this)) {
        Log.e(TAG,"SHOW failed: missing overlay permission");
        return START_STICKY;
      }
      handler.removeCallbacks(tickTask);
      if(overlay==null)startRound();
      return START_STICKY;
    }
    if ((PREFIX+"HIDE").equals(action)) {
      if (overlay!=null)closeRound(true);
      else if(enabled)scheduleNextRound();
      return START_STICKY;
    }
    if (enabled) {
      if (overlay==null && lastTickMs==0)scheduleTick();
    } else if(prefs().getBoolean("enabled",false)) {
      enabled=true;
      minutes=prefs().getInt("minutes",5);
      target=prefs().getInt("target",5);
      watchedMs=Math.max(0,prefs().getLong("watchedMs",0L));
      deck=gradeStore.newDeck();
      correct=wrong=asked=0;
      lastTickMs=0;
      watching=false;
      watchReason="Đã khôi phục, chờ YouTube đang phát";
      persist("waiting");
      scheduleTick();
      Log.i(TAG,"RESTORE: minutes="+minutes+" watchedMs="+watchedMs+
          " (no standby time added)");
    } else {
      notifyState("StudyTV API sẵn sàng · chờ kích hoạt");
      Log.i(TAG,"RESTORE: API online, StudyTV disabled");
    }
    return START_STICKY;
  }

  private void persist(String phase) {
    prefs().edit()
        .putBoolean("enabled",enabled)
        .putInt("minutes",minutes)
        .putInt("target",target)
        .putInt("correct",correct)
        .putInt("wrong",wrong)
        .putLong("watchedMs",watchedMs)
        .putBoolean("watching",watching)
        .putString("watchReason",watchReason)
        .putString("phase",phase)
        .apply();
  }

  private void scheduleTick() {
    handler.removeCallbacks(tickTask);
    if(!enabled||overlay!=null)return;
    lastTickMs=SystemClock.elapsedRealtime();
    watching=false;
    handler.post(tickTask);
    notifyState("Đã bật · chỉ đếm khi YouTube đang phát");
  }

  private void onTick() {
    if(!enabled||overlay!=null)return;
    long now=SystemClock.elapsedRealtime();
    boolean playing=observer.isWatching();
    if(playing && watching && lastTickMs>0) {
      // Bounded delta: no time credited while TV sleeps or is suspended.
      watchedMs+=Math.min(Math.max(0,now-lastTickMs),WATCH_POLL_MS);
    }
    boolean changed=playing!=watching;
    watching=playing;
    lastTickMs=now;
    String newReason=observer.reason();
    boolean reasonChanged=!newReason.equals(watchReason);
    watchReason=newReason;
    if(watchedMs >= minutes*60_000L) {
      persist("waiting");
      startRound();
      return;
    }
    if(changed||reasonChanged||now-lastPersistMs>=WATCH_POLL_MS) {
      lastPersistMs=now;
      persist("waiting");
      if(changed||reasonChanged)Log.i(TAG,"Watch state="+playing+", reason="+watchReason);
    }
    if(gateway!=null)gateway.sendStatus();
    handler.postDelayed(tickTask,WATCH_POLL_MS);
  }

  private void resetCurrentRound() {
    handler.removeCallbacksAndMessages(null);
    removeOverlay();
    media.resume(this);
    correct=wrong=asked=0;
    locked=false;
    finished=false;
  }

  private void startRound() {
    if (overlay!=null) return;
    if (deck==null) deck=gradeStore.newDeck();
    handler.removeCallbacks(tickTask);
    correct=0; wrong=0; asked=0; locked=false; finished=false;
    watching=false; lastTickMs=0;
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
      if (enabled) scheduleNextRound(); else {
        persist("disabled");
        notifyState("StudyTV đã tắt · API vẫn hoạt động");
      }
    }
  }

  // TV devices use different density buckets for the same 16:9 panel. Keep
  // the full quiz inside the central safe area even on a 720p display.
  private int unit(float value) { return Math.round(value*layoutScale); }
  private GradientDrawable solid(int color,int radius) {
    GradientDrawable d=new GradientDrawable();
    d.setColor(color);
    d.setCornerRadius(unit(radius));
    return d;
  }
  private void fitText(TextView t,int min,int max) {
    t.setAutoSizeTextTypeUniformWithConfiguration(Math.max(1,unit(min)),
      unit(max*Math.max(1f,getResources().getConfiguration().fontScale)),1,
      android.util.TypedValue.COMPLEX_UNIT_PX);
  }
  private TextView text(int size,int color,boolean bold) {
    TextView t=new TextView(this);
    t.setTextColor(color);
    fitText(t,12,size);
    t.setGravity(Gravity.CENTER);
    if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    return t;
  }
  private LinearLayout.LayoutParams rowParams(int height) {
    return new LinearLayout.LayoutParams(-1,unit(height));
  }
  private void buildOverlay() {
    wm=(WindowManager)getSystemService(WINDOW_SERVICE);
    DisplayMetrics dm=getResources().getDisplayMetrics();
    layoutScale=Math.min(dm.widthPixels/960f,dm.heightPixels/540f);
    overlay=new FrameLayout(this);
    overlay.setBackgroundColor(0xff0e192b);
    overlay.setFocusableInTouchMode(true);
    // Let the D-pad recover focus on an answer when leaving touch mode.
    overlay.setDescendantFocusability(android.view.ViewGroup.FOCUS_AFTER_DESCENDANTS);
    overlay.setOnKeyListener((v,k,e)->k==KeyEvent.KEYCODE_BACK);
    panel=new LinearLayout(this);
    panel.setOrientation(LinearLayout.VERTICAL);
    panel.setGravity(Gravity.CENTER_HORIZONTAL);
    overlay.addView(panel,new FrameLayout.LayoutParams(unit(802),-2,Gravity.CENTER));

    LinearLayout header=new LinearLayout(this);
    header.setGravity(Gravity.CENTER_VERTICAL);
    panel.addView(header,rowParams(34));
    subjectView=text(17,0xffd7e4f9,true);
    subjectView.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
    header.addView(subjectView,new LinearLayout.LayoutParams(0,-1,1));
    countView=text(16,0xffbdcde3,false);
    countView.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);
    header.addView(countView,new LinearLayout.LayoutParams(0,-1,1));

    LinearLayout track=new LinearLayout(this);
    track.setBackground(solid(0xff2c3d55,2));
    track.setWeightSum(1f);
    progressFill=new View(this);
    progressFill.setBackground(solid(0xff90bcff,2));
    track.addView(progressFill,new LinearLayout.LayoutParams(0,-1));
    panel.addView(track,rowParams(3));

    LinearLayout questionRow=new LinearLayout(this);
    LinearLayout.LayoutParams qr=rowParams(166);
    qr.topMargin=unit(19);
    qr.bottomMargin=unit(22);
    panel.addView(questionRow,qr);
    questionView=text(31,0xfff5f8ff,true);
    questionView.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);
    questionRow.addView(questionView,new LinearLayout.LayoutParams(0,-1,1));
    diagramView=new QuestionDiagramView(this);
    diagramView.setVisibility(View.GONE);
    diagramView.setBackground(solid(Color.WHITE,13));
    diagramView.setPadding(unit(7),unit(7),unit(7),unit(7));
    LinearLayout.LayoutParams art=new LinearLayout.LayoutParams(unit(290),-1);
    art.leftMargin=unit(20);
    questionRow.addView(diagramView,art);

    choices=new Button[4];
    keys=new TextView[4];
    answerRows=new LinearLayout[2];
    for(int row=0;row<2;row++){
      LinearLayout line=answerRows[row]=new LinearLayout(this);
      LinearLayout.LayoutParams lineP=rowParams(80);
      if(row==1)lineP.topMargin=unit(12);
      panel.addView(line,lineP);
      for(int col=0;col<2;col++){
        final int idx=row*2+col;
        FrameLayout cell=new FrameLayout(this);
        LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(0,-1,1);
        if(col==0)cp.rightMargin=unit(12);
        line.addView(cell,cp);
        Button b=choices[idx]=new Button(this);
        b.setId(View.generateViewId());
        b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        b.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        b.setStateListAnimator(null);
        b.setPadding(unit(64),unit(6),unit(16),unit(6));
        fitText(b,12,22);
        b.setFocusable(true);
        b.setOnFocusChangeListener((view,focus)->{
          if(!locked)styleChoice(idx,focus?ChoiceState.FOCUSED:ChoiceState.IDLE);
        });
        b.setOnKeyListener((view,key,event)->key==KeyEvent.KEYCODE_BACK);
        b.setOnClickListener(view->answer(idx));
        cell.addView(b,new FrameLayout.LayoutParams(-1,-1));
        // The button names the shortcut too. The letter is not a second
        // interactive element and must never become a remote focus stop.
        TextView key=keys[idx]=text(17,Color.WHITE,true);
        key.setText(String.valueOf((char)('A'+idx)));
        key.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams kp=new FrameLayout.LayoutParams(unit(34),unit(34),Gravity.START|Gravity.CENTER_VERTICAL);
        kp.leftMargin=unit(16);
        cell.addView(key,kp);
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
    feedbackView=text(17,0xffc1d0e6,false);
    feedbackView.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);
    feedbackView.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    LinearLayout.LayoutParams feedback=rowParams(59);
    feedback.topMargin=unit(7);
    panel.addView(feedbackView,feedback);

    WindowManager.LayoutParams window=new WindowManager.LayoutParams(-1,-1,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN|WindowManager.LayoutParams.FLAG_FULLSCREEN,
      PixelFormat.TRANSLUCENT);
    window.gravity=Gravity.CENTER;
    wm.addView(overlay,window);
  }
  private enum ChoiceState { IDLE, FOCUSED, RIGHT, WRONG }
  private void styleChoice(int idx,ChoiceState state) {
    int bg=0xff1c2b41, edge=0xff384c67, ink=0xfff3f7ff, key=0xff31445f;
    if(state==ChoiceState.FOCUSED){
      bg=0xffdeebff; edge=0xff93bfff; ink=0xff10274c; key=0xff2355af;
    }else if(state==ChoiceState.RIGHT){
      bg=0xff133933; edge=0xff69d8af; key=0xff136b51;
    }else if(state==ChoiceState.WRONG){
      bg=0xff412636; edge=0xffff9fae; key=0xff9f3854;
    }
    GradientDrawable shape=solid(bg,14);
    shape.setStroke(unit(state==ChoiceState.IDLE?1:2),edge);
    choices[idx].setBackground(shape);
    choices[idx].setTextColor(ink);
    keys[idx].setBackground(solid(key,10));
  }
  private void drawProgress() {
    countView.setText("Đúng "+correct+"/"+target+"     ·     Sai "+wrong);
    LinearLayout.LayoutParams fill=(LinearLayout.LayoutParams)progressFill.getLayoutParams();
    fill.weight=(float)correct/target;
    progressFill.setLayoutParams(fill);
  }
  private void nextQuestion() {
    if (overlay==null||finished) return;
    try{current=deck.next();}
    catch(IllegalStateException error){
      Log.e(TAG,"Question bank unavailable",error);
      closeRound(true);
      notifyState("Không đọc được ngân hàng câu hỏi. Hãy cập nhật StudyTV.");
      return;
    }
    questionAskedAt=System.currentTimeMillis();
    questionStartedMs=SystemClock.elapsedRealtime();
    questionId=java.util.UUID.randomUUID().toString();
    if(gateway!=null)gateway.recordQuestionAsked(questionId,current.subject,questionAskedAt);
    asked++;
    locked=false;
    drawProgress();
    subjectView.setText(QuestionBank.SUBJECTS[current.subject]);
    questionView.setGravity(current.visual==null?Gravity.CENTER:Gravity.START|Gravity.CENTER_VERTICAL);
    if(tts!=null)tts.stop();
    boolean listening=false;
    if(tts!=null&&englishReady&&!current.spoken.isEmpty()){
      try{
        listening=tts.speak(current.spoken,TextToSpeech.QUEUE_FLUSH,null,questionId)==TextToSpeech.SUCCESS;
      }catch(RuntimeException error){
        Log.w(TAG,"English playback unavailable; showing reading prompt",error);
      }
    }
    questionView.setText(listening?current.text:current.fallback);
    diagramView.setDiagram(current.visual);
    feedbackView.setTextColor(0xffb9cbe3);
    feedbackView.setText("Dùng phím mũi tên để chọn   ·   Nhấn OK để trả lời");
    for(int i=0;i<4;i++){
      choices[i].setVisibility(View.VISIBLE);
      choices[i].setEnabled(true);
      choices[i].setText(current.options[i]);
      choices[i].setContentDescription(keys[i].getText()+". "+current.options[i]);
      styleChoice(i,choices[i].hasFocus()?ChoiceState.FOCUSED:ChoiceState.IDLE);
    }
    choices[0].requestFocus();
    persist("quiz");
  }
  private void answer(int chosen) {
    if (locked||finished||overlay==null||current==null) return;
    locked=true;
    if(tts!=null)tts.stop();
    boolean good=chosen==current.correct;
    if(gateway!=null)gateway.recordAnswer(
      current.fallback,current.options[chosen],current.options[current.correct],
      good,SystemClock.elapsedRealtime()-questionStartedMs,questionAskedAt,
      questionId,current.subject);
    if(good) correct++; else wrong++;
    drawProgress();
    String answer=keys[current.correct].getText()+". "+current.options[current.correct];
    feedbackView.setText(good
      ? "Chính xác!  "+current.explanation
      : "Chưa đúng. Đáp án: "+answer+".  "+current.explanation);
    feedbackView.setTextColor(good?0xff99efd1:0xffffbcc5);
    for(int i=0;i<choices.length;i++){
      choices[i].setEnabled(false);
      styleChoice(i,i==current.correct?ChoiceState.RIGHT:i==chosen?ChoiceState.WRONG:ChoiceState.IDLE);
    }
    persist("quiz");
    if(correct>=target) handler.postDelayed(this::showSuccess,1900);
    else handler.postDelayed(this::nextQuestion,2100);
  }
  private void showSuccess() {
    if(overlay==null||finished) return;
    finished=true;
    subjectView.setText("Hoàn thành");
    diagramView.setDiagram(null);
    questionView.setGravity(Gravity.CENTER);
    questionView.setText("Con đã trả lời đúng "+target+" câu!");
    feedbackView.setText("Tổng cộng "+asked+" câu. Chuẩn bị xem tiếp nhé!");
    for(Button b:choices)b.setVisibility(View.GONE);
    for(LinearLayout row:answerRows)row.setVisibility(View.GONE);
    panel.requestFocus();
    handler.postDelayed(()->closeRound(false),2400);
  }
  private void removeOverlay() {
    if(tts!=null)tts.stop();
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
    else {
      persist("disabled");
      notifyState("StudyTV đã tắt · API vẫn hoạt động");
    }
  }
  private void scheduleNextRound() {
    watchedMs=0L;
    correct=wrong=asked=0;
    watching=false;
    lastTickMs=0L;
    watchReason="Chờ YouTube phát tiếp";
    if(pendingDeckReset||deck==null){
      deck=gradeStore.newDeck();
      pendingDeckReset=false;
    }
    persist("waiting");
    scheduleTick();
  }
  @Override public void onDestroy() {
    handler.removeCallbacksAndMessages(null);
    removeOverlay();
    media.resume(this);
    if(api!=null)api.stop();
    if(gateway!=null)gateway.destroy();
    if(updater!=null)updater.stop();
    if(tts!=null){tts.shutdown();tts=null;}
    englishReady=false;
    super.onDestroy();
  }
  @Override public IBinder onBind(Intent i) { return null; }
}
