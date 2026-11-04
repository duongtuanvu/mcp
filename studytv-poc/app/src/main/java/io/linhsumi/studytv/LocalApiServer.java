package io.linhsumi.studytv;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Base64;
import android.util.Log;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Enumeration;

/**
 * Lightweight HTTP/1.1 API for private LAN only. Single background thread,
 * fixed request limit, non-CORS responses, constant-time bearer token check.
 */
public final class LocalApiServer {
  public static final int PORT=8765;
  private static final String TAG="StudyTV-API";
  private static final String TOKEN_PREF="api_token";
  private final Context context;
  private volatile boolean running;
  private ServerSocket server;
  private Thread thread;

  LocalApiServer(Context ctx) {
    context=ctx.getApplicationContext();
    getOrCreateToken(context);
  }
  public static synchronized String getOrCreateToken(Context ctx) {
    SharedPreferences pref=ctx.getSharedPreferences("config",Context.MODE_PRIVATE);
    String token=pref.getString(TOKEN_PREF,"");
    if(token.length()<24) {
      byte[] bytes=new byte[24];new SecureRandom().nextBytes(bytes);
      token=Base64.encodeToString(bytes,Base64.NO_PADDING|Base64.NO_WRAP|Base64.URL_SAFE);
      pref.edit().putString(TOKEN_PREF,token).apply();
    }
    return token;
  }
  public static String localIp() {
    try {
      Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();
      while(interfaces.hasMoreElements()) {
        NetworkInterface nic=interfaces.nextElement();
        if(!nic.isUp()||nic.isLoopback())continue;
        Enumeration<InetAddress> ips=nic.getInetAddresses();
        while(ips.hasMoreElements()) {
          InetAddress addr=ips.nextElement();
          if(addr instanceof java.net.Inet4Address&&addr.isSiteLocalAddress())
            return addr.getHostAddress();
        }
      }
    } catch(Exception ignored) { }
    return "TV_IP";
  }
  public synchronized void start() {
    if(running)return;
    running=true;
    thread=new Thread(this::serve,"StudyTV-HTTP");
    thread.setDaemon(true);
    thread.start();
  }
  public synchronized void stop() {
    running=false;
    try {if(server!=null)server.close();}catch(Exception ignored){}
    server=null;
  }
  private void serve() {
    try(ServerSocket sock=new ServerSocket()){
      server=sock;
      sock.setReuseAddress(true);
      sock.bind(new InetSocketAddress(PORT));
      sock.setSoTimeout(1500);
      Log.i(TAG,"HTTP API listening on port "+PORT);
      while(running) {
        try(Socket client=sock.accept()){
          client.setSoTimeout(2000);
          handle(client);
        }catch(java.net.SocketTimeoutException ignored) {
        }catch(Exception error) {
          if(running)Log.w(TAG,"HTTP request failed",error);
        }
      }
    }catch(Exception e) {
      if(running)Log.e(TAG,"Cannot bind HTTP port "+PORT,e);
    }finally {server=null;running=false;}
  }
  private static String readLine(InputStream in,int max)throws Exception{
    ByteArrayOutputStream b=new ByteArrayOutputStream();
    int ch;
    while((ch=in.read())!=-1){
      if(ch==10)break;
      if(ch!=13)b.write(ch);
      if(b.size()>max)throw new IllegalArgumentException("Headers too long");
    }
    return b.toString("UTF-8");
  }
  private static void reply(Socket socket,int code,String json)throws Exception{
    String reason=code==200?"OK":code==202?"Accepted":code==400?"Bad Request":
       code==401?"Unauthorized":code==403?"Forbidden":code==404?"Not Found":
       code==405?"Method Not Allowed":"Error";
    byte[] body=json.getBytes(StandardCharsets.UTF_8);
    String head="HTTP/1.1 "+code+" "+reason+"\r\nContent-Type: application/json; charset=utf-8"+
      "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff"+
      "\r\nContent-Length: "+body.length+"\r\nConnection: close\r\n\r\n";
    OutputStream out=socket.getOutputStream();
    out.write(head.getBytes(StandardCharsets.UTF_8));out.write(body);out.flush();
  }
  private static String error(String message) throws Exception {
    return new JSONObject().put("error",message).toString();
  }
  private boolean authorized(String key){
    if(key==null)return false;
    return MessageDigest.isEqual(getOrCreateToken(context).getBytes(StandardCharsets.UTF_8),
      key.getBytes(StandardCharsets.UTF_8));
  }
  private void handle(Socket client)throws Exception {
    InetAddress address=client.getInetAddress();
    if(!(address.isSiteLocalAddress()||address.isLoopbackAddress())){
      reply(client,403,error("LAN only"));return;
    }
    InputStream in=new BufferedInputStream(client.getInputStream());
    String request=readLine(in,1024);
    String[] parts=request.split(" ");
    if(parts.length<2){reply(client,400,error("Invalid HTTP request"));return;}
    String method=parts[0],path=parts[1].split("\\?")[0];
    int length=0,total=0;
    String token=null;
    while(true){
      String h=readLine(in,2048);
      if(h.isEmpty())break;
      total+=h.length();
      if(total>8192){reply(client,400,error("Headers too big"));return;}
      int sep=h.indexOf(':');
      if(sep<0)continue;
      String name=h.substring(0,sep).trim().toLowerCase(java.util.Locale.ROOT);
      String value=h.substring(sep+1).trim();
      if(name.equals("x-studytv-key"))token=value;
      if(name.equals("content-length"))length=Integer.parseInt(value);
    }
    if(!authorized(token)){reply(client,401,error("Invalid API key"));return;}
    if(length<0||length>2048){reply(client,400,error("Body too large"));return;}
    if(!path.startsWith("/api/")){reply(client,404,error("Unknown endpoint"));return;}
    if(path.equals("/api/status")) {
      if(!method.equals("GET")){reply(client,405,error("Use GET"));return;}
      reply(client,200,status());return;
    }
    if(!method.equals("POST")){reply(client,405,error("Use POST"));return;}
    byte[] bytes=new byte[length];int p=0;
    while(p<length){
      int n=in.read(bytes,p,length-p);
      if(n<0)throw new IllegalArgumentException("Truncated request body");
      p+=n;
    }
    JSONObject body=length==0?new JSONObject():new JSONObject(new String(bytes,StandardCharsets.UTF_8));
    Intent intent=new Intent(context,QuizService.class);
    if(path.equals("/api/start")) {
      int minutes=body.optInt("minutes",5);
      int questions=body.optInt("questions",5);
      if(minutes<1||minutes>180||questions<1||questions>30) {
        reply(client,400,error("minutes: 1..180; questions: 1..30"));return;
      }
      intent.setAction(QuizService.PREFIX+"START");
      intent.putExtra("minutes",minutes);
      intent.putExtra("questions",questions);
    }else if(path.equals("/api/stop")) {
      intent.setAction(QuizService.PREFIX+"STOP");
    }else if(path.equals("/api/quiz")) {
      intent.setAction(QuizService.PREFIX+"SHOW");
    }else {
      reply(client,404,error("Unknown endpoint"));return;
    }
    context.startService(intent);
    reply(client,202,new JSONObject().put("accepted",true).put("command",path)
        .put("statusEndpoint","/api/status").toString());
  }
  private String status() throws Exception {
    SharedPreferences p=context.getSharedPreferences("config",Context.MODE_PRIVATE);
    boolean enabled=p.getBoolean("enabled",false);
    int minutes=p.getInt("minutes",5),questions=p.getInt("target",5);
    long watched=Math.max(0,p.getLong("watchedMs",0));
    JSONObject j=new JSONObject();
    j.put("enabled",enabled);
    j.put("minutes",minutes);
    j.put("questions",questions);
    j.put("phase",p.getString("phase","idle"));
    j.put("watching",p.getBoolean("watching",false));
    j.put("remainingSeconds",Math.max(0,(minutes*60000L-watched+999)/1000));
    j.put("watchSeconds",watched/1000);
    j.put("correct",p.getInt("correct",0));
    j.put("wrong",p.getInt("wrong",0));
    j.put("reason",p.getString("watchReason","Chưa kiểm tra"));
    j.put("usageAccess",PlaybackObserver.usageAccess(context));
    j.put("notificationAccess",MediaListener.enabled(context));
    SharedPreferences gradePref=context.getSharedPreferences("grade_bank",Context.MODE_PRIVATE);
    int bankVersion=gradePref.getInt("version",0);
    j.put("selectedGrade",gradePref.getInt("grade",3));
    j.put("bankVersion",bankVersion);
    j.put("questionBankCount",bankVersion>0?1000:QuestionBank.count());
    SharedPreferences gatewayPref=context.getSharedPreferences("gateway",Context.MODE_PRIVATE);
    j.put("gatewayConfigured",GatewayClient.validUrl(gatewayPref.getString("url","")));
    return j.toString();
  }
}
