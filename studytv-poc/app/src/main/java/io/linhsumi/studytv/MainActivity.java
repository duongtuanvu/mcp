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
import android.widget.LinearLayout;
import android.widget.TextView;
import android.graphics.drawable.GradientDrawable;

public final class MainActivity extends Activity {
  private TextView status;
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
    sub.setText("Vừa xem TV, vừa học vui!\nĐiều khiển hẹn giờ từ iPhone bằng VRLink.");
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
    EditText pair=new EditText(this);
    pair.setSingleLine(true);
    pair.setTextColor(Color.WHITE);
    pair.setHintTextColor(0xffafbfe7);
    pair.setHint("Mã ghép tài khoản (12 ký tự)");
    pair.setTextSize(19);
    pair.setInputType(android.text.InputType.TYPE_CLASS_TEXT|
      android.text.InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
    box.addView(pair,new LinearLayout.LayoutParams(760,55));
    addButton(box,"4. Ghép TV với tài khoản",()->{
      Intent command=new Intent(this,QuizService.class)
        .setAction(QuizService.PREFIX+"PAIR_ACCOUNT");
      command.putExtra("code",pair.getText().toString());
      startForegroundService(command);
      status.setText("Đang ghép tài khoản qua StudyTV Gateway...");
    });
    addButton(box,"5. Thử ngay 5 câu hỏi",()->send("SHOW",0,0));
    addButton(box,"6. Bật: 5 phút YouTube, 5 câu đúng",()->send("START",5,5));
    addButton(box,"7. Tắt học (API vẫn hoạt động)",()->send("STOP",0,0));
    setContentView(box);
    startForegroundService(new Intent(this,QuizService.class).setAction(QuizService.PREFIX+"RESTORE"));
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
       "\nTài khoản: "+getSharedPreferences("gateway",MODE_PRIVATE).getString("linked_name","CHƯA GHÉP")+
       "\nLớp: "+getSharedPreferences("grade_bank",MODE_PRIVATE).getInt("grade",3)+
       "  •  Gateway: "+
          (GatewayClient.validUrl(getSharedPreferences("gateway",MODE_PRIVATE).getString("url",""))
          ?"ĐÃ CẤU HÌNH":"CHƯA CẤU HÌNH"));
  }
}
