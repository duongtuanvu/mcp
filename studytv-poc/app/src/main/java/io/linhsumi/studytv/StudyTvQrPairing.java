package io.linhsumi.studytv;

import android.os.Handler;
import android.os.Looper;
import android.util.Log;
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

/** TV creates a short-lived QR challenge and redeems it only after web approval. */
final class StudyTvQrPairing {
  interface Listener {
    void onChallenge(String link,long expiresAt);
    void onLinked(String username,String deviceToken);
    void onError(String error);
  }
  private static final String BASE="https://study.linhsumi.io.vn/api/auth/tv-pair/";
  private final Handler main=new Handler(Looper.getMainLooper());
  private final OkHttpClient http=new OkHttpClient.Builder()
      .connectTimeout(10,TimeUnit.SECONDS).readTimeout(10,TimeUnit.SECONDS).build();
  private final Listener listener;
  private boolean running=false;
  private int generation=0;
  private String code="",secret="";
  private long expiresAt=0;

  StudyTvQrPairing(Listener listener){this.listener=listener;}

  void start(){
    stop();
    running=true;
    requestChallenge(generation);
  }
  void stop(){
    running=false;
    generation++;
    main.removeCallbacksAndMessages(null);
    code="";secret="";expiresAt=0;
  }
  void close(){
    stop();
    http.dispatcher().cancelAll();
    http.dispatcher().executorService().shutdown();
    http.connectionPool().evictAll();
  }
  private boolean active(int gen){return running&&gen==generation;}
  private void retryChallenge(int gen,String problem){
    main.post(()->{
      if(!active(gen))return;
      listener.onError(problem);
      main.postDelayed(()->requestChallenge(gen),5000);
    });
  }
  private void requestChallenge(int gen){
    if(!active(gen))return;
    call("start","{}",new Callback(){
      @Override public void onFailure(Call call,IOException error){
        retryChallenge(gen,"Không kết nối được máy chủ. Sẽ thử lại.");
      }
      @Override public void onResponse(Call call,Response response){
        try(Response r=response){
          if(!r.isSuccessful())throw new IOException("HTTP "+r.code());
          JSONObject data=new JSONObject(r.body()==null?"":r.body().string());
          String nextCode=data.getString("code");
          String nextSecret=data.getString("secret");
          long until=data.getLong("expiresAt");
          if(!nextCode.matches("[0-9a-f]{32}")||!nextSecret.matches("[0-9a-f]{64}")
              ||until<=System.currentTimeMillis())throw new IOException("Invalid challenge");
          main.post(()->{
            if(!active(gen))return;
            code=nextCode;secret=nextSecret;expiresAt=until;
            // The QR never contains the private challenge secret.
            listener.onChallenge("https://study.linhsumi.io.vn/?pair="+code,expiresAt);
            main.postDelayed(()->poll(gen),2500);
          });
        }catch(Exception error){retryChallenge(gen,"Không tạo được mã QR. Sẽ thử lại.");}
      }
    });
  }
  private void poll(int gen){
    if(!active(gen))return;
    if(System.currentTimeMillis()+1500>=expiresAt){
      requestChallenge(gen);
      return;
    }
    try{
      String payload=new JSONObject().put("code",code).put("secret",secret).toString();
      call("poll",payload,new Callback(){
        @Override public void onFailure(Call call,IOException error){schedulePoll(gen);}
        @Override public void onResponse(Call call,Response response){
          try(Response r=response){
            if(r.code()==410){main.post(()->{if(active(gen))requestChallenge(gen);});return;}
            if(!r.isSuccessful())throw new IOException("HTTP "+r.code());
            JSONObject data=new JSONObject(r.body()==null?"":r.body().string());
            if(!"linked".equals(data.optString("status"))){schedulePoll(gen);return;}
            String username=data.getJSONObject("user").getString("username");
            String token=data.getString("deviceToken");
            if(!username.matches("[a-z][a-z0-9_]{2,23}")||!token.matches("[0-9a-f]{64}"))
              throw new IOException("Invalid account");
            main.post(()->{
              if(!active(gen))return;
              stop();
              listener.onLinked(username,token);
            });
          }catch(Exception error){schedulePoll(gen);}
        }
      });
    }catch(Exception error){schedulePoll(gen);}
  }
  private void schedulePoll(int gen){
    main.post(()->{if(active(gen))main.postDelayed(()->poll(gen),3000);});
  }
  private void call(String endpoint,String payload,Callback callback){
    Request request=new Request.Builder().url(BASE+endpoint)
        .post(RequestBody.create(payload,MediaType.parse("application/json; charset=utf-8")))
        .build();
    http.newCall(request).enqueue(callback);
  }
}
