package io.linhsumi.studytv;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;
import java.util.EnumMap;
import java.util.Map;

/** TV sign-in occurs only after an authenticated iPhone dashboard scans its QR. */
public final class MainActivity extends Activity {
  private TextView status,info,expiry,manualCode;
  private ImageView qrView;
  private LinearLayout qrPanel;
  private Button logoutButton;
  private final Handler main=new Handler(Looper.getMainLooper());
  private StudyTvQrPairing pairing;
  private long codeExpiresAt=0;
  private boolean linkedPending=false;
  private final Runnable clock=new Runnable(){
    @Override public void run(){
      if(codeExpiresAt>0 && expiry!=null){
        long seconds=Math.max(0,(codeExpiresAt-System.currentTimeMillis()+999)/1000);
        expiry.setText(seconds>0?"Mã có hiệu lực: "+seconds+" giây":"Đang tạo mã QR mới...");
      }
      main.postDelayed(this,1000);
    }
  };

  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    LinearLayout box=new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setBackgroundColor(0xff1f265f);
    box.setPadding(24,20,24,20);

    TextView title=text("★ STUDY TV ★",32,0xffffdc79);
    box.addView(title,new LinearLayout.LayoutParams(-1,70));
    TextView sub=text("Vừa xem TV, vừa học vui!",19,Color.WHITE);
    box.addView(sub,new LinearLayout.LayoutParams(-1,45));
    status=text("",19,0xffb5f3d3);
    box.addView(status,new LinearLayout.LayoutParams(-1,68));

    qrPanel=new LinearLayout(this);
    qrPanel.setOrientation(LinearLayout.VERTICAL);
    qrPanel.setGravity(Gravity.CENTER);
    box.addView(qrPanel,new LinearLayout.LayoutParams(-1,-2));
    TextView instruction=text("Trên iPhone: mở StudyTV Dashboard → Liên kết TV → Quét QR",20,Color.WHITE);
    qrPanel.addView(instruction,new LinearLayout.LayoutParams(-1,65));
    qrView=new ImageView(this);
    qrView.setContentDescription("Mã QR liên kết tài khoản StudyTV");
    qrView.setBackgroundColor(Color.WHITE);
    qrView.setPadding(10,10,10,10);
    LinearLayout.LayoutParams qrParams=new LinearLayout.LayoutParams(330,330);
    qrParams.gravity=Gravity.CENTER;
    qrPanel.addView(qrView,qrParams);
    manualCode=text("",16,0xffe0eaff);
    qrPanel.addView(manualCode,new LinearLayout.LayoutParams(-1,38));
    expiry=text("",17,0xffffdc79);
    qrPanel.addView(expiry,new LinearLayout.LayoutParams(-1,40));

    info=text("",16,0xffe0eaff);
    box.addView(info,new LinearLayout.LayoutParams(-1,94));
    logoutButton=new Button(this);
    logoutButton.setText("Đăng xuất");
    logoutButton.setTextSize(20);
    logoutButton.setAllCaps(false);
    logoutButton.setFocusable(true);
    logoutButton.setTextColor(0xff15255a);
    StateListDrawable backgrounds=new StateListDrawable();
    backgrounds.addState(new int[]{android.R.attr.state_focused},buttonBg(0xffffd45e,0xffffffff));
    backgrounds.addState(new int[]{android.R.attr.state_pressed},buttonBg(0xffffeb9d,0xffffffff));
    backgrounds.addState(new int[]{},buttonBg(0xffcbe5ff,0xff5068a6));
    logoutButton.setBackground(backgrounds);
    logoutButton.setOnClickListener(v->logout());
    LinearLayout.LayoutParams buttonParams=new LinearLayout.LayoutParams(540,66);
    buttonParams.gravity=Gravity.CENTER;
    box.addView(logoutButton,buttonParams);

    ScrollView page=new ScrollView(this);
    page.setFillViewport(true);
    page.addView(box);
    setContentView(page);
    pairing=new StudyTvQrPairing(new StudyTvQrPairing.Listener(){
      @Override public void onChallenge(String url,long expiresAt){
        codeExpiresAt=expiresAt;
        manualCode.setText("Mã dự phòng: "+url.substring(url.lastIndexOf("=")+1));
        try{
          Map<EncodeHintType,Object> hints=new EnumMap<>(EncodeHintType.class);
          hints.put(EncodeHintType.MARGIN,1);
          BitMatrix bits=new MultiFormatWriter().encode(url,BarcodeFormat.QR_CODE,340,340,hints);
          Bitmap bitmap=Bitmap.createBitmap(bits.getWidth(),bits.getHeight(),Bitmap.Config.RGB_565);
          for(int y=0;y<bits.getHeight();y++)
            for(int x=0;x<bits.getWidth();x++)
              bitmap.setPixel(x,y,bits.get(x,y)?Color.BLACK:Color.WHITE);
          qrView.setImageBitmap(bitmap);
          status.setText("Đang chờ quét mã QR bằng iPhone...");
        }catch(Exception error){status.setText("Không hiển thị được mã QR: "+error.getClass().getSimpleName());}
      }
      @Override public void onError(String message){status.setText(message);}
      @Override public void onLinked(String username,String token){
        linkedPending=true;
        status.setText("Đang hoàn tất liên kết...");
        try{
          Intent update=new Intent(MainActivity.this,QuizService.class)
            .setAction(QuizService.PREFIX+"ACCOUNT_AUTH_SUCCESS");
          update.putExtra("username",username);
          update.putExtra("deviceToken",token);
          startForegroundService(update);
          main.postDelayed(()->{
            linkedPending=false;
            refreshAuthUi();
            if(!isSignedIn()){
              status.setText("Chưa lưu được tài khoản. Hãy quét lại QR.");
              pairing.start();
            }
          },800);
        }catch(Exception error){
          linkedPending=false;
          status.setText("Không thể liên kết. Hãy thử lại.");
          pairing.start();
        }
      }
    });
    startForegroundService(new Intent(this,QuizService.class).setAction(QuizService.PREFIX+"RESTORE"));
    refreshAuthUi();
  }
  private TextView text(String message,int size,int color){
    TextView result=new TextView(this);
    result.setText(message);
    result.setTextColor(color);
    result.setTextSize(size);
    result.setGravity(Gravity.CENTER);
    return result;
  }
  private GradientDrawable buttonBg(int color,int border){
    GradientDrawable result=new GradientDrawable();
    result.setColor(color);
    result.setCornerRadius(15);
    result.setStroke(3,border);
    return result;
  }
  private boolean isSignedIn(){
    SharedPreferences p=getSharedPreferences("gateway",MODE_PRIVATE);
    return p.getString("linked_username","").matches("[a-z][a-z0-9_]{2,23}") &&
      GatewayClient.validUrl(p.getString("url","")) &&
      p.getString("token","").matches("[0-9a-f]{64}");
  }
  private void refreshAuthUi(){
    boolean signed=isSignedIn();
    qrPanel.setVisibility(signed?View.GONE:View.VISIBLE);
    logoutButton.setVisibility(signed?View.VISIBLE:View.GONE);
    if(signed){
      codeExpiresAt=0;
      String name=getSharedPreferences("gateway",MODE_PRIVATE).getString("linked_username","");
      status.setText("Đã liên kết tài khoản: "+name);
      if(pairing!=null)pairing.stop();
      logoutButton.requestFocus();
    }else if(!linkedPending){
      status.setText("Chưa liên kết — hãy quét mã QR từ Dashboard trên iPhone.");
    }
    info.setText("Overlay: "+(Settings.canDrawOverlays(this)?"OK":"CHƯA CẤP")+
      "   •   Media: "+(MediaListener.enabled(this)?"OK":"CHƯA CẤP")+
      "   •   Usage: "+(PlaybackObserver.usageAccess(this)?"OK":"CHƯA CẤP"));
  }
  private void logout(){
    if(!isSignedIn())return;
    logoutButton.setEnabled(false);
    status.setText("Đang đăng xuất...");
    try{
      startForegroundService(new Intent(this,QuizService.class)
        .setAction(QuizService.PREFIX+"ACCOUNT_LOGOUT"));
      main.postDelayed(()->{
        logoutButton.setEnabled(true);
        refreshAuthUi();
        if(!isSignedIn())pairing.start();
        else status.setText("Không thể đăng xuất. Hãy thử lại.");
      },700);
    }catch(Exception error){
      logoutButton.setEnabled(true);
      status.setText("Không thể đăng xuất. Hãy thử lại.");
    }
  }
  @Override protected void onStart(){
    super.onStart();
    refreshAuthUi();
    if(!isSignedIn()&&!linkedPending)pairing.start();
    main.post(clock);
  }
  @Override protected void onStop(){
    main.removeCallbacks(clock);
    pairing.stop();
    super.onStop();
  }
  @Override protected void onResume(){
    super.onResume();
    refreshAuthUi();
  }
  @Override protected void onDestroy(){
    main.removeCallbacksAndMessages(null);
    if(pairing!=null)pairing.close();
    super.onDestroy();
  }
}
