package io.linhsumi.studytv;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.MediaType;
import okhttp3.RequestBody;
import java.io.IOException;
import android.widget.Toast;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.UUID;

/** One outbound TLS WebSocket. Uses small messages and reconnects with capped backoff. */
public final class GatewayClient {
  private static final String TAG="StudyTV-Gateway";
  public interface Listener {
    boolean onRemoteCommand(String name,int minutes,int questions);
    void onBankActivated(int grade,int version);
  }
  private static final String OUTBOX="answer_outbox";
  private final Context ctx;
  private final GradeQuestionStore store;
  private final Listener listener;
  private final Handler main=new Handler(Looper.getMainLooper());
  private final OkHttpClient client=new OkHttpClient.Builder()
      .pingInterval(60,TimeUnit.SECONDS)
      .connectTimeout(12,TimeUnit.SECONDS)
      .retryOnConnectionFailure(true).build();
  private WebSocket socket;
  private boolean running=false,online=false;
  private int backoffSeconds=5;
  private final Runnable retry=this::connect;
  private final Runnable statusTick=new Runnable(){
    @Override public void run(){
      if(!running)return;
      sendStatus();
      main.postDelayed(this,30000L);
    }
  };
  GatewayClient(Context context,GradeQuestionStore bank,Listener listener){
    this.ctx=context.getApplicationContext();
    this.store=bank;
    this.listener=listener;
  }
  private SharedPreferences prefs(){return ctx.getSharedPreferences("gateway",Context.MODE_PRIVATE);}
  public static boolean validUrl(String url){
    if(url==null||url.length()>250||!url.startsWith("wss://"))return false;
    try {
      java.net.URI uri=new java.net.URI(url);
      return uri.getHost()!=null && uri.getUserInfo()==null &&
          uri.getPort()==-1 && "/ws/tv".equals(uri.getPath()) &&
          uri.getQuery()==null && uri.getFragment()==null;
    }catch(Exception e){return false;}
  }
  public void configure(String url,String token){
    if(!validUrl(url)||token==null||token.length()<24||token.length()>256)
      throw new IllegalArgumentException("Gateway URL must be wss://host/ws/tv and token >= 24 characters");
    prefs().edit().putString("url",url).putString("token",token).apply();
    stop();
    start();
  }
  public boolean isConfigured(){return validUrl(prefs().getString("url",""))&&prefs().getString("token","").length()>=24;}
  public boolean isOnline(){return online;}
  public String configuredUrl(){return prefs().getString("url","");}
  public void start(){
    if(running)return;
    running=true;
    backoffSeconds=5;
    main.post(retry);
    main.postDelayed(statusTick,30000L);
  }
  public void stop(){
    running=false;online=false;
    main.removeCallbacks(retry);
    main.removeCallbacks(statusTick);
    WebSocket old=socket;socket=null;
    if(old!=null)old.close(1000,"StudyTV client stopped");
  }
  public void destroy(){
    stop();
    client.dispatcher().executorService().shutdown();
    client.connectionPool().evictAll();
  }
  private void connect(){
    if(!running||!isConfigured())return;
    String url=prefs().getString("url","");
    String token=prefs().getString("token","");
    Request request=new Request.Builder().url(url)
      .header("Authorization","Bearer "+token)
      .build();
    try {
      socket=client.newWebSocket(request,new WebSocketListener(){
        @Override public void onOpen(WebSocket ws,Response response){
          main.post(()->{
            if(!running)return;
            socket=ws;online=true;backoffSeconds=5;
            try{
              ws.send(new JSONObject().put("type","hello")
                .put("grade",store.selectedGrade()).put("version",store.version()).toString());
            }catch(Exception error){Log.e(TAG,"Cannot send hello",error);}
            sendStatus();
            sendQueuedAnswers();
            Log.i(TAG,"Connected to StudyTV gateway");
          });
        }
        @Override public void onMessage(WebSocket ws,String message) {
          if(message.length()>140000){
            Log.w(TAG,"Rejected oversized gateway message");return;
          }
          try{
            JSONObject data=new JSONObject(message);
            String type=data.optString("type","");
            if("command".equals(type)){
              String name=data.optString("name","");
              String id=data.optString("id","");
              int minutes=data.optInt("minutes",5);
              int questions=data.optInt("questions",5);
              main.post(()->{
                boolean ok=false;
                try {
                  if("START".equals(name)||"STOP".equals(name)||"QUIZ".equals(name))
                    ok=listener.onRemoteCommand(name,minutes,questions);
                }catch(Exception e){Log.e(TAG,"Remote command rejected",e);}
                try{ws.send(new JSONObject().put("type","ack")
                  .put("id",id).put("success",ok).toString());}
                catch(Exception ignored){}
                sendStatus();
              });
            }else if("bank-chunk".equals(type)){
              store.receiveChunk(data);
            }else if("bank-complete".equals(type)){
              int grade=data.getInt("grade"),version=data.getInt("version");
              store.finish(grade,version);
              main.post(()->listener.onBankActivated(grade,version));
              ws.send(new JSONObject().put("type","ack").put("id","bank-"+grade+"-"+version)
                 .put("success",true).toString());
              sendStatus();
            }else if("answer-ack".equals(type)){
              String ackId=data.optString("id","");
              boolean accepted=data.optBoolean("success",false);
              main.post(()->acknowledgeAnswer(ackId,accepted));
            }else if("grade".equals(type)){
              Log.i(TAG,"Gateway selected grade "+data.optInt("grade",3)
                +" revision "+data.optInt("version",0));
            }
          }catch(Exception error){
            Log.e(TAG,"Gateway message rejected: "+error.getClass().getSimpleName());
            // Bad bank chunk never changes the active grade.
            try{ws.send(new JSONObject().put("type","ack")
              .put("id","bank-import").put("success",false).toString());}
            catch(Exception ignored){}
          }
        }
        @Override public void onClosing(WebSocket ws,int code,String reason){ws.close(1000,null);}
        @Override public void onClosed(WebSocket ws,int code,String reason){
          main.post(()->disconnected(ws,"closed "+code));
        }
        @Override public void onFailure(WebSocket ws,Throwable error,Response response){
          Log.w(TAG,"Gateway offline: "+error.getClass().getSimpleName());
          main.post(()->disconnected(ws,"failed"));
        }
      });
    }catch(Exception e){Log.e(TAG,"Cannot connect gateway",e);scheduleReconnect();}
  }
  private void disconnected(WebSocket ws,String reason){
    if(ws!=socket)return;
    socket=null;online=false;
    if(running)scheduleReconnect();
  }
  private void scheduleReconnect(){
    if(!running||!isConfigured())return;
    main.removeCallbacks(retry);
    int delay=backoffSeconds;
    backoffSeconds=Math.min(60,backoffSeconds*2);
    main.postDelayed(retry,delay*1000L);
  }
  /** Answer telemetry queued on Android internal storage until the gateway acknowledges. */
  public void recordAnswer(String question,String answer,String correctAnswer,
                           boolean correct,long responseMs,long askedAt){
    try{
      JSONObject event=new JSONObject();
      event.put("type","answer").put("id",UUID.randomUUID().toString())
          .put("question",question).put("answer",answer)
          .put("correctAnswer",correctAnswer).put("isCorrect",correct)
          .put("responseMs",Math.max(0,Math.min(responseMs,3600_000L)))
          .put("askedAt",askedAt);
      SharedPreferences pref=ctx.getSharedPreferences("gateway_outbox",Context.MODE_PRIVATE);
      JSONArray existing=new JSONArray(pref.getString(OUTBOX,"[]"));
      JSONArray next=new JSONArray();
      // Bounded persistent queue; retain 149 newest pending entries.
      for(int i=Math.max(0,existing.length()-149);i<existing.length();i++)
        next.put(existing.getJSONObject(i));
      next.put(event);
      pref.edit().putString(OUTBOX,next.toString()).apply();
      sendQueuedAnswers();
    }catch(Exception error){Log.e(TAG,"Cannot queue answer",error);}
  }
  private void sendQueuedAnswers(){
    if(!online||socket==null)return;
    try{
      String queued=ctx.getSharedPreferences("gateway_outbox",Context.MODE_PRIVATE)
         .getString(OUTBOX,"[]");
      JSONArray items=new JSONArray(queued);
      for(int i=0;i<items.length();i++){
        if(!socket.send(items.getJSONObject(i).toString()))break;
      }
    }catch(Exception error){Log.w(TAG,"Cannot flush answer queue",error);}
  }
  private void acknowledgeAnswer(String answerId,boolean success){
    if(answerId==null||answerId.isEmpty())return;
    try{
      SharedPreferences pref=ctx.getSharedPreferences("gateway_outbox",Context.MODE_PRIVATE);
      JSONArray items=new JSONArray(pref.getString(OUTBOX,"[]"));
      JSONArray remaining=new JSONArray();
      for(int i=0;i<items.length();i++){
        JSONObject item=items.getJSONObject(i);
        if(!answerId.equals(item.optString("id")))remaining.put(item);
      }
      pref.edit().putString(OUTBOX,remaining.toString()).apply();
      if(!success)Log.w(TAG,"Gateway rejected answer telemetry");
    }catch(Exception e){Log.w(TAG,"Cannot acknowledge answer",e);}
  }
  /** Redeem a one-time web pairing code over HTTPS; never send a login password to the TV. */
  public void pairAccount(String code){
    final String normalized=code==null?"":code.trim().toUpperCase(java.util.Locale.ROOT);
    if(!normalized.matches("[A-HJ-NP-Z2-9]{12}")){
      Toast.makeText(ctx,"Mã ghép tài khoản phải có 12 ký tự",Toast.LENGTH_LONG).show();
      return;
    }
    try{
      String payload=new JSONObject().put("code",normalized).toString();
      Request req=new Request.Builder()
        .url("https://study.linhsumi.io.vn/api/auth/pair/claim")
        .post(RequestBody.create(payload,MediaType.parse("application/json; charset=utf-8")))
        .build();
      client.newCall(req).enqueue(new Callback(){
        @Override public void onFailure(Call call,IOException error){
          main.post(()->Toast.makeText(ctx,"Không kết nối được StudyTV Gateway",Toast.LENGTH_LONG).show());
        }
        @Override public void onResponse(Call call,Response response){
          try(Response resp=response){
            String body=resp.body()==null?"":resp.body().string();
            if(!resp.isSuccessful())throw new IOException("Pairing rejected: HTTP "+resp.code());
            JSONObject data=new JSONObject(body);
            String deviceToken=data.getString("deviceToken");
            JSONObject user=data.getJSONObject("user");
            String username=user.getString("username");
            String displayName=user.getString("name");
            if(deviceToken.length()!=64||username.length()>40)throw new IOException("Invalid server response");
            main.post(()->{
              try{
                // Never replay unassigned legacy answers into a different account.
                ctx.getSharedPreferences("gateway_outbox",Context.MODE_PRIVATE).edit().clear().apply();
                store.resetForNewAccount();
                listener.onBankActivated(store.selectedGrade(),store.version());
                ctx.getSharedPreferences("gateway",Context.MODE_PRIVATE).edit()
                  .putString("linked_username",username)
                  .putString("linked_name",displayName).apply();
                configure("wss://study.linhsumi.io.vn/ws/tv",deviceToken);
                Toast.makeText(ctx,"StudyTV đã liên kết tài khoản: "+displayName,Toast.LENGTH_LONG).show();
              }catch(Exception e){Log.e(TAG,"Cannot configure paired account",e);}
            });
          }catch(Exception error){
            Log.w(TAG,"Pairing rejected: "+error.getClass().getSimpleName());
            main.post(()->Toast.makeText(ctx,"Mã ghép sai, hết hạn hoặc đã dùng",Toast.LENGTH_LONG).show());
          }
        }
      });
    }catch(Exception error){Log.w(TAG,"Invalid pairing code",error);}
  }
  public void sendStatus(){
    if(!online||socket==null)return;
    try{
      SharedPreferences pref=ctx.getSharedPreferences("config",Context.MODE_PRIVATE);
      long watched=Math.max(0,pref.getLong("watchedMs",0));
      int minutes=pref.getInt("minutes",5);
      JSONObject result=new JSONObject()
        .put("type","status")
        .put("phase",pref.getString("phase","unknown"))
        .put("enabled",pref.getBoolean("enabled",false))
        .put("watching",pref.getBoolean("watching",false))
        .put("remainingSeconds",Math.max(0,(minutes*60000L-watched+999)/1000))
        .put("grade",store.selectedGrade())
        .put("version",store.version());
      socket.send(result.toString());
    }catch(Exception error){Log.w(TAG,"Status send failed",error);}
  }
}
