package io.linhsumi.studytv;

import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONObject;
import java.io.IOException;
import java.net.URI;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** Tiny, opt-in TV updater: checks metadata only; never downloads without a click. */
final class StudyTvUpdater {
  private static final String TAG="StudyTV-Update";
  private static final String MANIFEST="https://download.linhsumi.io.vn/studytv/latest.json";
  private static final String APK_HOST="download.linhsumi.io.vn";
  private static final long CHECK_MS=6*60*60*1000L;
  private static final long FIRST_CHECK_MS=60_000L;
  private static final long DEFER_MS=24*60*60*1000L;
  private final Service service;
  private final BooleanSupplier quizVisible;
  private final Handler handler=new Handler(Looper.getMainLooper());
  private final OkHttpClient client=new OkHttpClient.Builder()
    .connectTimeout(12,TimeUnit.SECONDS).readTimeout(15,TimeUnit.SECONDS).build();
  private WindowManager windowManager;
  private FrameLayout prompt;
  private boolean started=false;
  private boolean checking=false;
  private final Runnable regular=new Runnable(){
    @Override public void run(){
      if(!started)return;
      check();
      handler.postDelayed(this,CHECK_MS);
    }
  };
  StudyTvUpdater(Service service,BooleanSupplier quizVisible){
    this.service=service;
    this.quizVisible=quizVisible;
  }
  void start(){
    if(started)return;
    started=true;
    handler.postDelayed(regular,FIRST_CHECK_MS);
  }
  void stop(){
    started=false;
    handler.removeCallbacksAndMessages(null);
    dismiss();
    client.dispatcher().executorService().shutdown();
    client.connectionPool().evictAll();
  }
  private int currentVersion(){
    try{
      return (int)service.getPackageManager().getPackageInfo(service.getPackageName(),0)
        .getLongVersionCode();
    }catch(Exception ignored){return 0;}
  }
  private SharedPreferences prefs(){
    return service.getSharedPreferences("studytv_updater",Service.MODE_PRIVATE);
  }
  static boolean trustedApkUrl(String value){
    try{
      URI u=new URI(value);
      String path=u.getRawPath();
      return "https".equals(u.getScheme())&&APK_HOST.equals(u.getHost())&&
        u.getPort()==-1&&u.getRawUserInfo()==null&&u.getRawQuery()==null&&
        u.getRawFragment()==null&&path!=null&&
        path.matches("/studytv/releases/[a-f0-9]{40}/StudyTV-[A-Za-z0-9._-]+\\.apk");
    }catch(Exception error){return false;}
  }
  private void check(){
    if(checking||!started)return;
    checking=true;
    client.newCall(new Request.Builder().url(MANIFEST)
        .header("Cache-Control","no-cache").build()).enqueue(new Callback(){
      @Override public void onFailure(Call call,IOException error){
        checking=false;
        Log.w(TAG,"Update manifest unavailable: "+error.getClass().getSimpleName());
      }
      @Override public void onResponse(Call call,Response response){
        try(Response resp=response){
          if(!resp.isSuccessful()||resp.body()==null)throw new IOException("HTTP "+resp.code());
          // No unbounded response.
          if(resp.body().contentLength()>8192)throw new IOException("Manifest oversized");
          String payload=resp.body().string();
          if(payload.length()>8192)throw new IOException("Manifest oversized");
          JSONObject info=new JSONObject(payload);
          int code=info.optInt("versionCode",0);
          String version=info.optString("version","");
          String url=info.optString("versionedUrl","");
          String sha=info.optString("sha256","").toLowerCase(Locale.ROOT);
          long size=info.optLong("size",0);
          if(code<=currentVersion()||code<1||code>1000000)return;
          if(!trustedApkUrl(url)||!sha.matches("[a-f0-9]{64}")||
             size<20_000||size>50_000_000L||!version.matches("v[0-9]+(\\.[0-9]+){1,3}"))
            throw new IOException("Invalid release metadata");
          final int nextCode=code;final String nextVersion=version;
          handler.post(()->offer(nextCode,nextVersion,url,sha,size));
        }catch(Exception error){Log.w(TAG,"Bad update manifest: "+error.getMessage());}
        finally{checking=false;}
      }
    });
  }
  private void offer(int code,String version,String url,String sha,long size){
    if(!started||prompt!=null||code<=currentVersion())return;
    if(quizVisible.getAsBoolean()){
      handler.postDelayed(()->offer(code,version,url,sha,size),5*60_000L);
      return;
    }
    long deferredCode=prefs().getLong("deferredCode",0);
    long deferredUntil=prefs().getLong("deferredUntil",0);
    if(deferredCode==code&&System.currentTimeMillis()<deferredUntil)return;
    if(!Settings.canDrawOverlays(service)){
      Log.i(TAG,"Update available but overlay permission not granted");
      return;
    }
    try{showPrompt(code,version,url,sha,size);}
    catch(Exception error){Log.w(TAG,"Cannot show update prompt",error);dismiss();}
  }
  private GradientDrawable bg(int color,int radius){
    GradientDrawable g=new GradientDrawable();g.setColor(color);
    g.setCornerRadius(radius);return g;
  }
  private Button button(String title,int color){
    Button b=new Button(service);
    b.setText(title);b.setAllCaps(false);b.setTextSize(20);b.setTextColor(Color.WHITE);
    b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    b.setFocusable(true);b.setBackground(bg(color,18));
    b.setOnFocusChangeListener((view,focused)->{
      b.setBackground(bg(focused?0xffffd45e:color,18));
      b.setTextColor(focused?0xff15255a:Color.WHITE);
      b.setScaleX(focused?1.04f:1f);b.setScaleY(focused?1.04f:1f);
    });
    return b;
  }
  private void showPrompt(int code,String version,String url,String sha,long size){
    windowManager=(WindowManager)service.getSystemService(Service.WINDOW_SERVICE);
    prompt=new FrameLayout(service);
    prompt.setBackgroundColor(0xc900122c);
    prompt.setFocusableInTouchMode(true);
    LinearLayout panel=new LinearLayout(service);
    panel.setOrientation(LinearLayout.VERTICAL);
    panel.setPadding(32,26,32,30);
    panel.setGravity(Gravity.CENTER);
    panel.setBackground(bg(0xff20365c,24));
    TextView heading=new TextView(service);
    heading.setText("StudyTV có bản mới "+version);
    heading.setTextSize(27);heading.setTextColor(0xffffe082);
    heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
    heading.setGravity(Gravity.CENTER);
    panel.addView(heading,new LinearLayout.LayoutParams(-1,65));
    TextView caption=new TextView(service);
    caption.setText("Bạn có muốn cập nhật StudyTV ngay không?\\n"+
      "Chỉ khi đồng ý mới tải APK. Android sẽ hỏi xác nhận cài đặt.");
    caption.setTextSize(19);caption.setTextColor(Color.WHITE);
    caption.setGravity(Gravity.CENTER);
    panel.addView(caption,new LinearLayout.LayoutParams(-1,105));
    LinearLayout actions=new LinearLayout(service);
    actions.setGravity(Gravity.CENTER);actions.setOrientation(LinearLayout.HORIZONTAL);
    Button later=button("Để sau",0xff66768f);
    Button update=button("Cập nhật",0xff2e70d5);
    LinearLayout.LayoutParams each=new LinearLayout.LayoutParams(0,75,1);
    each.setMargins(8,0,8,0);
    actions.addView(later,each);
    LinearLayout.LayoutParams second=new LinearLayout.LayoutParams(0,75,1);
    second.setMargins(8,0,8,0);actions.addView(update,second);
    panel.addView(actions,new LinearLayout.LayoutParams(-1,95));
    FrameLayout.LayoutParams pp=new FrameLayout.LayoutParams(750,-2,Gravity.CENTER);
    prompt.addView(panel,pp);
    WindowManager.LayoutParams wp=new WindowManager.LayoutParams(
      -1,-1,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
    windowManager.addView(prompt,wp);
    later.setOnClickListener(v->{
      prefs().edit().putLong("deferredCode",code)
        .putLong("deferredUntil",System.currentTimeMillis()+DEFER_MS).apply();
      dismiss();
    });
    update.setOnClickListener(v->{
      dismiss();
      Intent intent=new Intent(service,StudyTvUpdateActivity.class)
        .putExtra("versionCode",code).putExtra("version",version)
        .putExtra("url",url).putExtra("sha256",sha).putExtra("size",size)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      try{service.startActivity(intent);}
      catch(Exception error){Log.e(TAG,"Cannot open installer",error);}
    });
    update.requestFocus();
    Log.i(TAG,"Update prompt displayed for "+version);
  }
  private void dismiss(){
    if(prompt!=null&&windowManager!=null)
      try{windowManager.removeViewImmediate(prompt);}catch(Exception ignored){}
    prompt=null;
  }
}
