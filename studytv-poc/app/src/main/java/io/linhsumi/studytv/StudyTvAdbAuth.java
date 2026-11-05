package io.linhsumi.studytv;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.json.JSONObject;

/**
 * ADB-only account setup. QuizReceiver is protected by android.permission.DUMP,
 * so an ordinary third-party app cannot submit these broadcasts.
 * Credentials only exist in memory for this request and are never logged/stored.
 */
final class StudyTvAdbAuth {
  private static final String TAG="StudyTV-ADBAuth";
  interface LoginSuccess { void onSuccess(String username,String deviceToken); }
  private final ExecutorService queue=Executors.newSingleThreadExecutor();
  private final Handler main=new Handler(Looper.getMainLooper());
  private final OkHttpClient client=new OkHttpClient.Builder()
      .connectTimeout(12,TimeUnit.SECONDS)
      .readTimeout(15,TimeUnit.SECONDS)
      .callTimeout(25,TimeUnit.SECONDS).build();

  void submit(boolean register,String inputUsername,String password,LoginSuccess callback) {
    final String username=inputUsername==null?"":inputUsername.trim().toLowerCase(Locale.ROOT);
    if(!username.matches("[a-z][a-z0-9_]{2,23}") || password==null || password.isEmpty()
       || password.length()>128) {
      Log.w(TAG,"AUTH_INVALID_INPUT: username or password format");
      return;
    }
    if(register && (password.length()<10 || !password.matches("(?s).*[A-Z].*")
       || !password.matches("(?s).*[a-z].*") || !password.matches("(?s).*[0-9].*")
       || !password.matches("(?s).*[^A-Za-z0-9].*"))) {
      Log.w(TAG,"REGISTER_INVALID_PASSWORD: need 10+ chars, uppercase, lowercase, digit and symbol");
      return;
    }
    queue.execute(()->{
      String operation=register?"REGISTER":"LOGIN";
      try {
        JSONObject body=new JSONObject()
            .put("username",username).put("password",password)
            // Registration does not sign the TV in. A subsequent LOGIN command
            // obtains the device credential and binds this TV to the account.
            .put("device",!register);
        Request request=new Request.Builder()
            .url("https://study.linhsumi.io.vn/api/auth/"+(register?"register":"login"))
            .post(RequestBody.create(body.toString(),
                  MediaType.parse("application/json; charset=utf-8")))
            .build();
        try(Response response=client.newCall(request).execute()) {
          String contentType=response.header("Content-Type","");
          if(!contentType.toLowerCase(Locale.ROOT).contains("application/json")) {
            Log.w(TAG,operation+"_FAILED: HTTP "+response.code()+" non-JSON response");
            return;
          }
          JSONObject json=new JSONObject(response.body()==null?"":response.body().string());
          if(!response.isSuccessful()) {
            // Do not log the raw server body, which may contain sensitive data.
            String reason=json.optString("error","Server rejected request");
            Log.w(TAG,operation+"_FAILED: HTTP "+response.code()+" "+
                reason.replace('\n',' ').replace('\r',' ').substring(0,Math.min(120,reason.length())));
            return;
          }
          String canonical=json.getJSONObject("user").getString("username");
          if(!canonical.matches("[a-z][a-z0-9_]{2,23}")) {
            Log.w(TAG,operation+"_FAILED: invalid account response");
            return;
          }
          if(register) {
            Log.i(TAG,"REGISTER_OK username="+canonical);
          } else {
            String token=json.getString("deviceToken");
            if(!token.matches("[0-9a-f]{64}")) {
              Log.w(TAG,"LOGIN_FAILED: invalid device token");
              return;
            }
            main.post(()->callback.onSuccess(canonical,token));
          }
        }
      } catch(Exception error) {
        // Never include raw HTTP payloads, passwords or credentials in logs.
        Log.w(TAG,operation+"_FAILED: "+error.getClass().getSimpleName());
      }
    });
  }

  void close() {
    queue.shutdownNow();
    client.dispatcher().executorService().shutdown();
    client.connectionPool().evictAll();
  }

  static void logLoginSuccess(String username) {
    Log.i(TAG,"LOGIN_OK username="+username);
  }
  static void logLoginFailure() {
    Log.w(TAG,"LOGIN_FAILED: could not save account or quiz currently displayed");
  }
}
