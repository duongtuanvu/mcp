package io.linhsumi.studytv;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;

/** User initiated standard Android download/install, with APK checks. */
public final class StudyTvUpdateActivity extends Activity {
  private TextView status;
  private long id=-1, size;
  private int code;
  private String sha, url;
  private BroadcastReceiver receiver;
  private File apk;
  private boolean verified;
  private void message(String value){runOnUiThread(()->status.setText(value));}
  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    LinearLayout layout=new LinearLayout(this);
    layout.setBackgroundColor(0xff172c50);
    layout.setPadding(30,30,30,30);
    layout.setGravity(android.view.Gravity.CENTER);
    layout.setOrientation(LinearLayout.VERTICAL);
    status=new TextView(this);status.setTextSize(22);status.setTextColor(-1);
    layout.addView(status,new LinearLayout.LayoutParams(-1,140));
    Button close=new Button(this);close.setText("Đóng");
    close.setOnClickListener(v->finish());
    layout.addView(close,new LinearLayout.LayoutParams(320,80));
    setContentView(layout);
    code=getIntent().getIntExtra("versionCode",0);
    size=getIntent().getLongExtra("size",0);
    sha=getIntent().getStringExtra("sha256");
    url=getIntent().getStringExtra("url");
    if(!StudyTvUpdater.trustedApkUrl(url)||sha==null||
        !sha.matches("[a-f0-9]{64}")||size<20000||size>50_000_000||
        code<=currentVersion()){message("Thông tin cập nhật không hợp lệ");return;}
    apk=new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),"studytv-pending.apk");
    if(apk.exists())apk.delete();
    DownloadManager dm=(DownloadManager)getSystemService(DOWNLOAD_SERVICE);
    DownloadManager.Request req=new DownloadManager.Request(Uri.parse(url));
    req.setTitle("Cập nhật StudyTV");
    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
    req.setDestinationInExternalFilesDir(this,Environment.DIRECTORY_DOWNLOADS,apk.getName());
    id=dm.enqueue(req);
    message("Đang tải bản cập nhật StudyTV...");
    receiver=new BroadcastReceiver(){
      @Override public void onReceive(Context c,Intent intent){
        if(intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID,-1)==id)checkDownload();
      }
    };
    registerReceiver(receiver,new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
  }
  private long currentVersion(){
    try{return getPackageManager().getPackageInfo(getPackageName(),0).getLongVersionCode();}
    catch(Exception e){return 0;}
  }
  private void checkDownload(){
    DownloadManager dm=(DownloadManager)getSystemService(DOWNLOAD_SERVICE);
    try(Cursor cursor=dm.query(new DownloadManager.Query().setFilterById(id))){
      if(!cursor.moveToFirst()||cursor.getInt(cursor.getColumnIndexOrThrow(
          DownloadManager.COLUMN_STATUS))!=DownloadManager.STATUS_SUCCESSFUL){
        message("Tải APK thất bại");return;
      }
    }
    message("Đang xác minh APK...");
    new Thread(()->{
      try{
        if(!apk.isFile()||apk.length()!=size)throw new Exception("Sai kích thước");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(apk)){
          byte[] buf=new byte[16384];int n;
          while((n=in.read(buf))!=-1)digest.update(buf,0,n);
        }
        StringBuilder result=new StringBuilder();
        for(byte b:digest.digest())result.append(String.format(Locale.ROOT,"%02x",b&255));
        if(!sha.equals(result.toString()))throw new Exception("Sai mã SHA-256");
        PackageManager pm=getPackageManager();
        int flags=PackageManager.GET_SIGNING_CERTIFICATES;
        PackageInfo old=pm.getPackageInfo(getPackageName(),flags);
        PackageInfo next=pm.getPackageArchiveInfo(apk.getAbsolutePath(),flags);
        if(next==null||!getPackageName().equals(next.packageName)||
           next.getLongVersionCode()!=code||code<=old.getLongVersionCode()||
           next.signingInfo==null||old.signingInfo==null||
           !Arrays.equals(old.signingInfo.getApkContentsSigners(),
                          next.signingInfo.getApkContentsSigners()))
          throw new Exception("Sai ứng dụng, phiên bản hoặc chữ ký");
        verified=true;
        runOnUiThread(this::install);
      }catch(Exception e){message("Không thể cập nhật: "+e.getMessage());}
    },"verify-studytv").start();
  }
  private void install(){
    if(!verified)return;
    if(!getPackageManager().canRequestPackageInstalls()){
      message("Cấp quyền cho StudyTV cài ứng dụng rồi trở lại.");
      startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:"+getPackageName())),42);
      return;
    }
    Uri uri=FileProvider.getUriForFile(this,getPackageName()+".updateprovider",apk);
    Intent intent=new Intent(Intent.ACTION_VIEW);
    intent.setDataAndType(uri,"application/vnd.android.package-archive");
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    message("Đã xác minh. Xác nhận Cài đặt trên Android TV.");
    startActivity(intent);
  }
  @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
    super.onActivityResult(requestCode,resultCode,data);
    if(requestCode==42&&getPackageManager().canRequestPackageInstalls())install();
  }
  @Override protected void onDestroy(){
    if(receiver!=null)unregisterReceiver(receiver);
    super.onDestroy();
  }
}
