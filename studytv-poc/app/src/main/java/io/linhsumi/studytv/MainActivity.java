package io.linhsumi.studytv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;
import java.io.IOException;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.json.JSONObject;

/** TV shows a QR challenge; authenticated iPhone dashboard approves it. */
public final class MainActivity extends Activity {
  private static final String API="https://study.linhsumi.io.vn/api/auth/tv-pair/";
  private final Handler main=new Handler(Looper.getMainLooper());
  private final OkHttpClient http=new OkHttpClient.Builder()
    .callTimeout(18,TimeUnit.SECONDS).build();
  private TextView status,info,codeLabel;
  private LinearLayout qrPanel;
  private ImageView qrImage;
  private Button logoutButton;
  private boolean active=false,working=false,permissionSetup=false,permissionDialogShowing=false;
  private String code="",secret="";
  private long expiresAt=0;
  private final Runnable nextPoll=this::poll;

  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    LinearLayout root=new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setGravity(Gravity.CENTER);
    root.setPadding(26,16,26,16);
    root.setBackgroundColor(0xff1f265f);

    TextView title=text("★ STUDY TV ★",34,0xffffdc79);
    root.addView(title,new LinearLayout.LayoutParams(-1,60));
    TextView subtitle=text("Vừa xem TV, vừa học vui!",19,Color.WHITE);
    root.addView(subtitle,new LinearLayout.LayoutParams(-1,46));

    info=text("",16,0xffe0eaff);
    root.addView(info,new LinearLayout.LayoutParams(-1,80));

    qrPanel=new LinearLayout(this);
    qrPanel.setOrientation(LinearLayout.VERTICAL);
    qrPanel.setGravity(Gravity.CENTER);
    root.addView(qrPanel,new LinearLayout.LayoutParams(-1,-2));
    qrPanel.addView(text("Mở StudyTV Dashboard trên iPhone → Liên kết TV → Quét QR",19,Color.WHITE),
      new LinearLayout.LayoutParams(-1,64));

    qrImage=new ImageView(this);
    qrImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
    LinearLayout.LayoutParams imgParams=new LinearLayout.LayoutParams(350,350);
    imgParams.gravity=Gravity.CENTER;
    qrPanel.addView(qrImage,imgParams);

    codeLabel=text("Đang tạo mã liên kết...",16,0xffffdc79);
    qrPanel.addView(codeLabel,new LinearLayout.LayoutParams(-1,68));
    qrPanel.addView(text("Mã QR tự làm mới khi hết hạn. Không cần nhập mật khẩu trên TV.",15,0xffc9d6f4),
      new LinearLayout.LayoutParams(-1,60));

    status=text("",16,0xffb5f3d3);
    root.addView(status,new LinearLayout.LayoutParams(-1,75));

    logoutButton=addButton(root,"Đăng xuất",this::logout);
    refreshUi();

    ScrollView scroll=new ScrollView(this);
    scroll.setFillViewport(true);
    scroll.addView(root);
    setContentView(scroll);
    startForegroundService(new Intent(this,QuizService.class).setAction(QuizService.PREFIX+"RESTORE"));
  }

  private TextView text(String label,int size,int color){
    TextView t=new TextView(this);
    t.setText(label);t.setTextSize(size);t.setTextColor(color);
    t.setGravity(Gravity.CENTER);
    return t;
  }
  private GradientDrawable background(int color,int border){
    GradientDrawable d=new GradientDrawable();
    d.setColor(color);d.setCornerRadius(15);d.setStroke(3,border);
    return d;
  }
  private Button addButton(LinearLayout root,String caption,Runnable action){
    Button b=new Button(this);
    b.setText(caption);b.setTextSize(20);b.setAllCaps(false);b.setFocusable(true);
    b.setTextColor(0xff15255a);
    StateListDrawable states=new StateListDrawable();
    states.addState(new int[]{android.R.attr.state_pressed},background(0xffffeb9d,0xffffffff));
    states.addState(new int[]{android.R.attr.state_focused},background(0xffffd45e,0xffffffff));
    states.addState(new int[]{},background(0xffcbe5ff,0xff5068a6));
    b.setBackground(states);b.setOnClickListener(v->action.run());
    LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(650,76);
    params.gravity=Gravity.CENTER;
    params.bottomMargin=10;
    root.addView(b,params);
    return b;
  }
  private boolean signedIn(){
    SharedPreferences p=getSharedPreferences("gateway",MODE_PRIVATE);
    return p.getString("linked_username","").matches("[a-z][a-z0-9_]{2,23}") &&
      GatewayClient.validUrl(p.getString("url","")) &&
      p.getString("token","").matches("[0-9a-f]{64}");
  }
  private void refreshUi(){
    boolean signed=signedIn();
    qrPanel.setVisibility(signed?View.GONE:View.VISIBLE);
    logoutButton.setVisibility(signed?View.VISIBLE:View.GONE);
    String username=getSharedPreferences("gateway",MODE_PRIVATE)
      .getString("linked_username","");
    info.setText((signed?"Tài khoản: "+username:"Chưa đăng nhập")+
      "\nOverlay: "+(Settings.canDrawOverlays(this)?"OK":"CHƯA CẤP")+
      "  •  Media: "+(MediaListener.enabled(this)?"OK":"CHƯA CẤP")+
      "  •  Usage: "+(PlaybackObserver.usageAccess(this)?"OK":"CHƯA CẤP"));
    if(signed){
      status.setText("Đã liên kết! Điều khiển và xem thống kê trên iPhone.");
      main.removeCallbacks(nextPoll);
      if(logoutButton.isShown())logoutButton.requestFocus();
    }else if(active && !working){
      if(code.isEmpty()||System.currentTimeMillis()>=expiresAt)createChallenge();
      else schedulePoll(100);
    }
  }

  private Request post(String endpoint,JSONObject data){
    return new Request.Builder().url(API+endpoint)
      .post(RequestBody.create(data.toString(),
        MediaType.parse("application/json; charset=utf-8"))).build();
  }
  private void createChallenge(){
    if(!active||working||signedIn())return;
    working=true;
    main.removeCallbacks(nextPoll);
    status.setText("Đang kết nối Gateway để tạo QR...");
    http.newCall(post("start",new JSONObject())).enqueue(new Callback(){
      @Override public void onFailure(Call call,IOException error){
        main.post(()->{
          working=false;
          if(active&&!signedIn()){
            status.setText("Không tạo được QR. Kiểm tra Wi-Fi TV.");
            main.postDelayed(()->createChallenge(),6000);
          }
        });
      }
      @Override public void onResponse(Call call,Response response){
        try(Response res=response){
          if(!res.isSuccessful())throw new IOException("HTTP "+res.code());
          JSONObject payload=new JSONObject(res.body()==null?"":res.body().string());
          String newCode=payload.getString("code"),newSecret=payload.getString("secret");
          long expiry=payload.getLong("expiresAt");
          if(!newCode.matches("[0-9a-f]{32}") || !newSecret.matches("[0-9a-f]{64}"))
            throw new IOException("Invalid challenge");
          main.post(()->{
            working=false;
            if(!active||signedIn())return;
            code=newCode;secret=newSecret;expiresAt=expiry;
            showQrCode(newCode);
            status.setText("Đang chờ iPhone xác nhận liên kết...");
            schedulePoll(1500);
          });
        }catch(Exception error){
          main.post(()->{
            working=false;
            if(active&&!signedIn()){
              status.setText("Chưa tạo được QR: thử lại sau...");
              main.postDelayed(()->createChallenge(),6000);
            }
          });
        }
      }
    });
  }

  private void showQrCode(String challenge){
    try{
      BitMatrix matrix=new MultiFormatWriter().encode("STUDYTV:"+challenge,
        BarcodeFormat.QR_CODE,320,320);
      Bitmap bitmap=Bitmap.createBitmap(matrix.getWidth(),matrix.getHeight(),Bitmap.Config.ARGB_8888);
      for(int y=0;y<matrix.getHeight();y++)
        for(int x=0;x<matrix.getWidth();x++)
          bitmap.setPixel(x,y,matrix.get(x,y)?Color.BLACK:Color.WHITE);
      qrImage.setImageBitmap(bitmap);
      codeLabel.setText("Quét QR trong Dashboard · Mã: "+challenge.toUpperCase(Locale.ROOT));
    }catch(Exception error){
      status.setText("Không hiển thị được QR. Mã: "+challenge.toUpperCase(Locale.ROOT));
    }
  }
  private void schedulePoll(long delay){
    main.removeCallbacks(nextPoll);
    if(active&&!signedIn())main.postDelayed(nextPoll,delay);
  }
  private void poll(){
    if(!active||signedIn()||working)return;
    if(code.isEmpty()||System.currentTimeMillis()>=expiresAt){
      code="";secret="";createChallenge();return;
    }
    working=true;
    try{
      http.newCall(post("poll",new JSONObject().put("code",code).put("secret",secret)))
        .enqueue(new Callback(){
          @Override public void onFailure(Call call,IOException error){
            main.post(()->{working=false;if(active&&!signedIn())schedulePoll(5000);});
          }
          @Override public void onResponse(Call call,Response response){
            try(Response res=response){
              if(res.code()==410){
                main.post(()->{
                  working=false;code="";secret="";
                  if(active&&!signedIn())createChallenge();
                });return;
              }
              if(!res.isSuccessful())throw new IOException("HTTP "+res.code());
              JSONObject result=new JSONObject(res.body()==null?"":res.body().string());
              if(!"linked".equals(result.optString("status"))){
                main.post(()->{working=false;if(active&&!signedIn())schedulePoll(3000);});
                return;
              }
              String username=result.getJSONObject("user").getString("username");
              String deviceToken=result.getString("deviceToken");
              if(!username.matches("[a-z][a-z0-9_]{2,23}") ||
                 !deviceToken.matches("[0-9a-f]{64}"))throw new IOException("Invalid login response");
              main.post(()->{
                working=false;
                try{
                  startForegroundService(new Intent(MainActivity.this,QuizService.class)
                    .setAction(QuizService.PREFIX+"ACCOUNT_AUTH_SUCCESS")
                    .putExtra("username",username).putExtra("deviceToken",deviceToken));
                  code="";secret="";expiresAt=0;
                  permissionSetup=true;
                  status.setText("Liên kết thành công! Đang khởi tạo phiên TV...");
                  main.postDelayed(()->{refreshUi();showNextPermission();},650);
                }catch(Exception error){
                  status.setText("Không thể lưu phiên TV. Mở lại ứng dụng để quét QR mới.");
                }
              });
            }catch(Exception error){
              main.post(()->{
                working=false;
                if(active&&!signedIn()){
                  status.setText("Kết nối QR bị gián đoạn, đang thử lại...");
                  schedulePoll(4000);
                }
              });
            }
          }
        });
    }catch(Exception error){
      working=false;schedulePoll(5000);
    }
  }
  private void logout(){
    if(!signedIn())return;
    try{
      startForegroundService(new Intent(this,QuizService.class)
        .setAction(QuizService.PREFIX+"ACCOUNT_LOGOUT"));
      permissionSetup=false;code="";secret="";expiresAt=0;
      qrImage.setImageDrawable(null);
      codeLabel.setText("Đang tạo mã liên kết mới...");
      status.setText("Đang đăng xuất...");
      main.postDelayed(()->{refreshUi();},700);
    }catch(Exception error){status.setText("Không thể đăng xuất, thử lại.");}
  }
  private void showNextPermission(){
    if(!permissionSetup||permissionDialogShowing||isFinishing()||!signedIn())return;
    final Intent screen;final String permission;
    if(!Settings.canDrawOverlays(this)){
      permission="Hiển thị trên ứng dụng khác (Overlay)";
      screen=new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:"+getPackageName()));
    }else if(!MediaListener.enabled(this)){
      permission="Truy cập thông báo / MediaSession";
      screen=new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
    }else if(!PlaybackObserver.usageAccess(this)){
      permission="Quyền truy cập dữ liệu sử dụng (Usage Access)";
      screen=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
    }else{
      permissionSetup=false;
      refreshUi();
      return;
    }
    permissionDialogShowing=true;
    new AlertDialog.Builder(this)
      .setTitle("Cần cấp quyền cho StudyTV")
      .setMessage("Có thể cấp qua VRLink ADB trên iPhone, hoặc mở Settings TV: "+permission)
      .setPositiveButton("Mở cài đặt",(dialog,which)->{
        permissionDialogShowing=false;
        try{startActivity(screen);}catch(Exception error){permissionSetup=false;}
      })
      .setNegativeButton("Để sau",(dialog,which)->{
        permissionDialogShowing=false;permissionSetup=false;
      })
      .setOnCancelListener(dialog->{
        permissionDialogShowing=false;permissionSetup=false;
      }).show();
  }
  @Override protected void onStart(){
    super.onStart();
    active=true;refreshUi();
  }
  @Override protected void onStop(){
    active=false;
    main.removeCallbacks(nextPoll);
    http.dispatcher().cancelAll();
    super.onStop();
  }
  @Override protected void onResume(){
    super.onResume();
    refreshUi();
    if(permissionSetup)main.postDelayed(this::showNextPermission,400);
  }
  @Override protected void onDestroy(){
    http.dispatcher().executorService().shutdown();
    http.connectionPool().evictAll();
    super.onDestroy();
  }
}
