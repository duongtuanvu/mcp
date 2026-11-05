package io.linhsumi.studytv;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ScrollView;
import android.view.View;
import android.content.SharedPreferences;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.Callback;
import okhttp3.RequestBody;
import okhttp3.MediaType;
import org.json.JSONObject;
import java.io.IOException;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.app.AlertDialog;
import android.os.Handler;
import android.os.Looper;

public final class MainActivity extends Activity {
  private TextView status;
  private EditText username,password;
  private TextView info;
  private LinearLayout authPanel;
  private Button logoutButton;
  private boolean permissionSetup=false,permissionDialogShowing=false;
  private boolean authenticating=false;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setBackgroundColor(0xff1f265f);
    box.setPadding(24,24,24,24);
    TextView title=new TextView(this);
    title.setText("★ STUDY TV ★");
    title.setTextSize(33);
    title.setTextColor(0xffffdc79);
    title.setGravity(Gravity.CENTER);
    box.addView(title,new LinearLayout.LayoutParams(-1,85));
    TextView sub=new TextView(this);
    sub.setText("Vừa xem TV, vừa học vui!\nĐăng nhập trên TV, xem kết quả từ iPhone.");
    sub.setTextSize(20);
    sub.setTextColor(Color.WHITE);
    sub.setGravity(Gravity.CENTER);
    box.addView(sub,new LinearLayout.LayoutParams(-1,85));
    status=new TextView(this);
    status.setTextColor(0xffb5f3d3);
    status.setGravity(Gravity.CENTER);
    status.setTextSize(18);
    box.addView(status,new LinearLayout.LayoutParams(-1,135));
    info=new TextView(this);
    info.setTextColor(0xffe0eaff);
    info.setGravity(Gravity.CENTER);
    info.setTextSize(16);
    box.addView(info,new LinearLayout.LayoutParams(-1,95));
    authPanel=new LinearLayout(this);
    authPanel.setOrientation(LinearLayout.VERTICAL);
    box.addView(authPanel,new LinearLayout.LayoutParams(-1,-2));
    TextView authTitle=new TextView(this);
    authTitle.setText("Tài khoản StudyTV — dùng chung trên TV và iPhone");
    authTitle.setTextColor(0xffffdc79);
    authTitle.setTextSize(22);
    authTitle.setGravity(Gravity.CENTER);
    authPanel.addView(authTitle,new LinearLayout.LayoutParams(-1,48));
    username=input(authPanel,"Tên đăng nhập (ví dụ: phong)",false);
    password=input(authPanel,"Mật khẩu (ít nhất 10 ký tự, có hoa, thường, số, ký tự đặc biệt)",true);
    Button loginButton=addButton(authPanel,"Đăng nhập",()->authenticate(false));
    addButton(authPanel,"Tạo tài khoản",()->authenticate(true));
    logoutButton=addButton(box,"Đăng xuất",this::logout);
    refreshAuthUi();
    if(!isSignedIn())loginButton.requestFocus();
    ScrollView scroll=new ScrollView(this);
    scroll.setFillViewport(true);
    scroll.addView(box);
    setContentView(scroll);
    startForegroundService(new Intent(this,QuizService.class).setAction(QuizService.PREFIX+"RESTORE"));
  }
  private EditText input(LinearLayout box,String hint,boolean secret){
    EditText field=new EditText(this);
    field.setSingleLine(true);
    field.setTextColor(Color.WHITE);
    field.setHintTextColor(0xffafbfe7);
    field.setHint(hint);
    field.setTextSize(18);
    field.setInputType(secret?
      android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD:
      android.text.InputType.TYPE_CLASS_TEXT);
    LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(760,61);
    params.gravity=Gravity.CENTER_HORIZONTAL;
    params.bottomMargin=7;
    box.addView(field,params);
    return field;
  }
  private void authenticate(boolean create){
    if(authenticating)return;
    String u=username.getText().toString().trim().toLowerCase(java.util.Locale.ROOT);
    String pw=password.getText().toString();
    if(!u.matches("[a-z][a-z0-9_]{2,23}")||pw.isEmpty()){
      status.setText("Nhập username (3–24 ký tự) và mật khẩu");
      return;
    }
    if(create&&(pw.length()<10||!pw.matches("(?s).*[A-Z].*")||
       !pw.matches("(?s).*[a-z].*")||!pw.matches("(?s).*[0-9].*")||
       !pw.matches("(?s).*[^A-Za-z0-9].*"))){
      status.setText("Mật khẩu: tối thiểu 10 ký tự, có hoa/thường/số/ký tự đặc biệt");
      return;
    }
    authenticating=true;
    status.setText(create?"Đang tạo tài khoản...":"Đang đăng nhập...");
    try{
      JSONObject data=new JSONObject().put("username",u).put("password",pw).put("device",true);
      String path=create?"register":"login";
      Request request=new Request.Builder()
        .url("https://study.linhsumi.io.vn/api/auth/"+path)
        .post(RequestBody.create(data.toString(),MediaType.parse("application/json; charset=utf-8")))
        .build();
      OkHttpClient client=new OkHttpClient();
      client.newCall(request).enqueue(new Callback(){
        @Override public void onFailure(okhttp3.Call call,IOException error){
          runOnUiThread(()->{
            authenticating=false;
            status.setText("Không kết nối được Internet. Kiểm tra Wi-Fi rồi thử lại.");
          });
        }
        @Override public void onResponse(okhttp3.Call call,Response response){
          String result="Lỗi đăng nhập";
          JSONObject account=null;
          try(Response resp=response){
            String contentType=resp.header("Content-Type","");
            if(!contentType.toLowerCase(java.util.Locale.ROOT).contains("application/json")){
              android.util.Log.w("StudyTV-Auth","Non-JSON auth response: HTTP "+resp.code());
              throw new IOException("Máy chủ StudyTV đang gặp lỗi HTTP "+resp.code()+". Vui lòng thử lại.");
            }
            String responseText=resp.body()==null?"":resp.body().string();
            JSONObject json;
            try{json=new JSONObject(responseText);}
            catch(org.json.JSONException parseError){
              android.util.Log.w("StudyTV-Auth","Malformed auth JSON: HTTP "+resp.code());
              throw new IOException("Dữ liệu phản hồi máy chủ không hợp lệ (HTTP "+resp.code()+")");
            }
            if(!resp.isSuccessful()){
              String reason=json.optString("error","Máy chủ từ chối yêu cầu");
              throw new IOException(reason+" (HTTP "+resp.code()+")");
            }
            account=json.getJSONObject("user");
            String key=json.getString("deviceToken");
            if(!key.matches("[0-9a-f]{64}"))throw new IOException("Thiếu khóa thiết bị");
            JSONObject finalAccount=account;
            runOnUiThread(()->{
              try{
                Intent intent=new Intent(MainActivity.this,QuizService.class)
                  .setAction(QuizService.PREFIX+"ACCOUNT_AUTH_SUCCESS");
                intent.putExtra("username",finalAccount.optString("username"));
                intent.putExtra("deviceToken",key);
                startForegroundService(intent);
                password.setText("");
                status.setText("Thành công! Username: "+finalAccount.optString("username")+
                  ". Đăng nhập cùng tài khoản tại study.linhsumi.io.vn trên iPhone.");
                permissionSetup=true;
                new Handler(Looper.getMainLooper()).postDelayed(()->{
                  refreshAuthUi();
                  showNextPermission();
                },350);
              }catch(Exception e){status.setText("Không thể lưu đăng nhập: "+e.getClass().getSimpleName());}
              finally{authenticating=false;}
            });
            return;
          }catch(Exception error){result=error.getMessage();}
          String message=result;
          runOnUiThread(()->{authenticating=false;status.setText(message);});
        }
      });
    }catch(Exception error){authenticating=false;status.setText("Lỗi yêu cầu: "+error.getClass().getSimpleName());}
  }
  private boolean isSignedIn(){
    SharedPreferences p=getSharedPreferences("gateway",MODE_PRIVATE);
    return p.getString("linked_username","").matches("[a-z][a-z0-9_]{2,23}") &&
      GatewayClient.validUrl(p.getString("url","")) &&
      p.getString("token","").matches("[0-9a-f]{64}");
  }
  private void refreshAuthUi(){
    boolean signedIn=isSignedIn();
    if(authPanel!=null)authPanel.setVisibility(signedIn?View.GONE:View.VISIBLE);
    if(logoutButton!=null){
      boolean wasVisible=logoutButton.getVisibility()==View.VISIBLE;
      logoutButton.setVisibility(signedIn?View.VISIBLE:View.GONE);
      if(signedIn&&!wasVisible)logoutButton.requestFocus();
    }
    if(info!=null){
      String linked=getSharedPreferences("gateway",MODE_PRIVATE)
        .getString("linked_username","");
      info.setText((signedIn?"Username: "+linked:"Chưa đăng nhập")+
        "\nOverlay: "+(Settings.canDrawOverlays(this)?"OK":"CHƯA CẤP")+
        "  •  Media: "+(MediaListener.enabled(this)?"OK":"CHƯA CẤP")+
        "  •  Usage: "+(PlaybackObserver.usageAccess(this)?"OK":"CHƯA CẤP"));
    }
  }
  private void logout(){
    if(!isSignedIn())return;
    try{
      startForegroundService(new Intent(this,QuizService.class)
        .setAction(QuizService.PREFIX+"ACCOUNT_LOGOUT"));
      status.setText("Đang đăng xuất...");
      permissionSetup=false;
      new Handler(Looper.getMainLooper()).postDelayed(()->{
        refreshAuthUi();
        if(!isSignedIn()){
          username.setText("");password.setText("");
          status.setText("Đã đăng xuất. Có thể đăng nhập tài khoản khác.");
        }else status.setText("Chưa thể đăng xuất. Vui lòng thử lại.");
      },550);
    }catch(Exception error){status.setText("Không thể đăng xuất: "+error.getClass().getSimpleName());}
  }
  // Show Login/Register only when signed out; show Logout when signed in.
  // Request the essential Android permissions after successful login.
  private void showNextPermission(){
    if(!permissionSetup||permissionDialogShowing||isFinishing())return;
    final Intent settings;
    final String permission;
    if(!Settings.canDrawOverlays(this)){
      permission="Hiển thị trên ứng dụng khác (Overlay)";
      settings=new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:"+getPackageName()));
    }else if(!MediaListener.enabled(this)){
      permission="Truy cập thông báo / MediaSession";
      settings=new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
    }else if(!PlaybackObserver.usageAccess(this)){
      permission="Quyền truy cập dữ liệu sử dụng (Usage Access)";
      settings=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
    }else{
      permissionSetup=false;
      status.setText("Tài khoản sẵn sàng! Mở study.linhsumi.io.vn trên iPhone để điều khiển.");
      return;
    }
    permissionDialogShowing=true;
    new AlertDialog.Builder(this)
      .setTitle("Cần cấp quyền cho StudyTV")
      .setMessage("Để tạm dừng YouTube và hiển thị bài học, hãy cấp quyền: "+permission)
      .setPositiveButton("Mở cài đặt",(dialog,which)->{
        permissionDialogShowing=false;
        try{startActivity(settings);}
        catch(Exception error){
          permissionSetup=false;
          startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
      })
      .setNegativeButton("Để sau",(dialog,which)->{
        permissionDialogShowing=false;permissionSetup=false;
      })
      .setOnCancelListener(dialog->{
        permissionDialogShowing=false;permissionSetup=false;
      })
      .show();
  }
  private GradientDrawable buttonBackground(int color,int border){
    GradientDrawable d=new GradientDrawable();
    d.setColor(color);
    d.setCornerRadius(15);
    d.setStroke(3,border);
    return d;
  }
  private Button addButton(LinearLayout box,String label,Runnable action) {
    Button b=new Button(this);
    b.setText(label);b.setTextSize(20);b.setAllCaps(false);
    b.setFocusable(true);
    b.setTextColor(0xff15255a);
    StateListDrawable backgrounds=new StateListDrawable();
    backgrounds.addState(new int[]{android.R.attr.state_pressed},
      buttonBackground(0xffffeb9d,0xffffffff));
    backgrounds.addState(new int[]{android.R.attr.state_focused},
      buttonBackground(0xffffd45e,0xffffffff));
    backgrounds.addState(new int[]{},
      buttonBackground(0xffcbe5ff,0xff5068a6));
    b.setBackground(backgrounds);
    b.setOnFocusChangeListener((view,focused)->{
      view.setScaleX(focused?1.04f:1f);
      view.setScaleY(focused?1.04f:1f);
    });
    b.setOnClickListener(v->action.run());
    LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(760,72);
    p.bottomMargin=14;box.addView(b,p);
    return b;
  }
  @Override protected void onResume(){
    super.onResume();
    refreshAuthUi();
    if(permissionSetup)
      new Handler(Looper.getMainLooper()).postDelayed(this::showNextPermission,450);
  }
}
