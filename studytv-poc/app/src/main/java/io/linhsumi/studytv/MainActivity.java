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

public final class MainActivity extends Activity {
  private TextView status;
  private EditText username,password,displayName;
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
    addButton(box,"1. Cấp quyền hiển thị trên ứng dụng khác",()->{
      try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName()))); }
      catch(Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    });
    addButton(box,"2. Cho phép MediaSession (bắt buộc)",()->{
      try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
      catch(Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    });
    addButton(box,"3. Cấp quyền Usage Access (bắt buộc)",()->{
      try { startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); }
      catch(Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    });
    TextView authTitle=new TextView(this);
    authTitle.setText("Tài khoản StudyTV — dùng chung trên TV và iPhone");
    authTitle.setTextColor(0xffffdc79);
    authTitle.setTextSize(22);
    authTitle.setGravity(Gravity.CENTER);
    box.addView(authTitle,new LinearLayout.LayoutParams(-1,48));
    username=input(box,"Tên đăng nhập (ví dụ: phong)",false);
    password=input(box,"Mật khẩu (ít nhất 10 ký tự, có hoa, thường, số, ký tự đặc biệt)",true);
    displayName=input(box,"Tên hiển thị (chỉ dùng khi tạo tài khoản)",false);
    addButton(box,"4. Tạo tài khoản và bắt đầu sử dụng",()->authenticate(true));
    addButton(box,"5. Đăng nhập tài khoản đã có",()->authenticate(false));
    addButton(box,"6. Thử ngay 5 câu hỏi",()->send("SHOW",0,0));
    addButton(box,"7. Bật: 5 phút YouTube, 5 câu đúng",()->send("START",5,5));
    addButton(box,"8. Tắt học",()->send("STOP",0,0));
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
    String name=displayName.getText().toString().trim();
    if(!u.matches("[a-z][a-z0-9_]{2,23}")||pw.isEmpty()||(create&&name.isEmpty())){
      status.setText("Nhập tên đăng nhập, mật khẩu"+(create?" và tên hiển thị":""));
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
      if(create)data.put("name",name);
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
                intent.putExtra("name",finalAccount.optString("name"));
                intent.putExtra("deviceToken",key);
                startForegroundService(intent);
                password.setText("");
                status.setText("Thành công! Tài khoản: "+finalAccount.optString("name")+
                  ". Mở study.linhsumi.io.vn trên iPhone và đăng nhập cùng tài khoản.");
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
  private void send(String name,int minutes,int count) {
    if(!"STOP".equals(name) && !Settings.canDrawOverlays(this)) {
      status.setText("Hãy cấp quyền Overlay ở bước 1");
      return;
    }
    Intent command=new Intent(this,QuizService.class)
      .setAction(QuizService.PREFIX+name);
    if("START".equals(name)) {
      command.putExtra("minutes",minutes);
      command.putExtra("questions",count);
    }
    startForegroundService(command);
    if(!"STOP".equals(name))finish();
    else status.setText("Đã dừng chế độ học; API Wi-Fi vẫn đang mở");
  }
  private void addButton(LinearLayout box,String label,Runnable action) {
    Button b=new Button(this);
    b.setText(label);b.setTextSize(18);b.setAllCaps(false);
    b.setBackgroundColor(0xffcbe5ff);b.setTextColor(0xff15255a);
    b.setOnClickListener(v->action.run());
    LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(760,64);
    p.bottomMargin=10;box.addView(b,p);
  }
  @Override protected void onResume() {
    super.onResume();
    if(status!=null) status.setText("Overlay: "+(Settings.canDrawOverlays(this)?"OK":"CHƯA CẤP")+
       " | Usage: "+(PlaybackObserver.usageAccess(this)?"OK":"CHƯA CẤP")+
       " | Media: "+(MediaListener.enabled(this)?"OK":"CHƯA CẤP")+
       "\nAPI: http://"+LocalApiServer.localIp()+":8765"+
       "\nKEY: "+LocalApiServer.getOrCreateToken(this)+
       "\nTài khoản: "+getSharedPreferences("gateway",MODE_PRIVATE).getString("linked_name","CHƯA ĐĂNG NHẬP")+
       "\nLớp: "+getSharedPreferences("grade_bank",MODE_PRIVATE).getInt("grade",3)+
       "  •  Gateway: "+
          (GatewayClient.validUrl(getSharedPreferences("gateway",MODE_PRIVATE).getString("url",""))
          ?"ĐÃ CẤU HÌNH":"CHƯA CẤU HÌNH"));
  }
}
