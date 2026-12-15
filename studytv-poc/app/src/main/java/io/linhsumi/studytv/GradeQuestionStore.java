package io.linhsumi.studytv;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Random;

/** Offline grade/level banks are bundled in the APK, not downloaded at runtime. */
public final class GradeQuestionStore {
  private static final String TAG="StudyTV-Bank";
  static final int MAX_BANK_BYTES=2*1024*1024;
  static final int MAX_RECENT=100;
  // Only the bundled asset and a short local list of IDs are needed by Deck.
  interface Storage {
    InputStream open(String asset)throws IOException;
    String recent(String asset);
    void remember(String asset,String ids);
  }
  private final Storage storage;
  private final SharedPreferences pref;
  public GradeQuestionStore(Context context){
    Context ctx=context.getApplicationContext();
    pref=ctx.getSharedPreferences("grade_bank",Context.MODE_PRIVATE);
    storage=new Storage(){
      public InputStream open(String asset)throws IOException{return ctx.getAssets().open(asset);}
      public String recent(String asset){return pref.getString("recent:"+asset,"[]");}
      public void remember(String asset,String ids){pref.edit().putString("recent:"+asset,ids).apply();}
    };
  }
  public synchronized int selectedGrade(){return pref.getInt("grade",3);}
  public synchronized String selectedLevel(){
    String level=pref.getString("level","medium");
    return validLevel(level)?level:"medium";
  }
  public int version(){return 3;}
  private static boolean validLevel(String level){
    return "medium".equals(level)||"hard".equals(level)||"very-hard".equals(level);
  }
  private static boolean validGrade(int grade){return grade>=1&&grade<=5;}
  private static String assetName(int grade,String level,int subject){
    return "banks/"+grade+"_"+subject+"_"+level+".json";
  }
  /** Verify every subject is present before committing a new selection. */
  public synchronized boolean select(int grade,String level){
    if(!validGrade(grade)||!validLevel(level))return false;
    try{
      for(int subject=0;subject<4;subject++)
        try(InputStream in=storage.open(assetName(grade,level,subject))){
          if(in.read()==-1)throw new IllegalArgumentException("Empty bank");
        }
      return pref.edit().putInt("grade",grade).putString("level",level).commit();
    }catch(Exception error){
      Log.e(TAG,"Bank unavailable: grade="+grade+" level="+level,error);
      return false;
    }
  }
  public synchronized void resetForNewAccount(){
    // This file is private to the active account's selection and quiz history.
    pref.edit().clear().putInt("grade",3).putString("level","medium").commit();
  }
  public synchronized Deck newDeck(){
    return new Deck(storage,selectedGrade(),selectedLevel(),new Random());
  }

  static JSONObject readBank(InputStream input)throws IOException,org.json.JSONException{
    ByteArrayOutputStream output=new ByteArrayOutputStream(64*1024);
    byte[] buffer=new byte[8192];int count;
    while((count=input.read(buffer))!=-1){
      if(count>MAX_BANK_BYTES-output.size())throw new IllegalArgumentException("Bank subject too large");
      output.write(buffer,0,count);
    }
    return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
  }

  public static final class Deck {
    private final Storage storage;
    private final int grade;
    private final String level;
    private final Random random;
    private final Bucket[] groups=new Bucket[4];
    private int nextSubject;

    Deck(Storage storage,int grade,String level,Random random){
      this.storage=storage;this.grade=grade;this.level=level;this.random=random;
      nextSubject=random.nextInt(4);
    }

    private final class Bucket {
      final String asset;
      final ArrayList<QuestionBank.Question> remaining;
      final ArrayDeque<Long> recent=new ArrayDeque<>();
      final int limit;

      Bucket(int subject)throws Exception{
        asset=assetName(grade,level,subject);
        remaining=readSubject(subject,asset);
        limit=Math.min(MAX_RECENT,remaining.size()-1);
        try{
          JSONArray ids=new JSONArray(storage.recent(asset));
          for(int i=Math.max(0,ids.length()-limit);i<ids.length();i++)recent.addLast(ids.getLong(i));
        }catch(org.json.JSONException malformed){
          recent.clear(); // History is optional; never block a lesson on it.
        }
      }
      QuestionBank.Question draw(){
        // After k draws, at most max(0, limit-k) IDs from the previous deck
        // still block the n-k remaining cards. With limit < n one is always fresh.
        int i=remaining.size()-1;
        while(i>0&&recent.contains(remaining.get(i).id))i--;
        QuestionBank.Question q=remaining.remove(i);
        if(recent.size()>=limit)recent.removeFirst();
        recent.addLast(q.id);
        storage.remember(asset,new JSONArray(recent).toString());
        return q.shuffled(random);
      }
    }

    private ArrayList<QuestionBank.Question> readSubject(int subject,String asset)throws Exception{
      JSONObject data;
      try(InputStream input=storage.open(asset)){data=readBank(input);}
      if(data.getInt("schemaVersion")!=1||data.getInt("grade")!=grade||
        data.getInt("subject")!=subject||!level.equals(data.getString("level")))
        throw new IllegalArgumentException("Bank metadata mismatch");
      JSONArray arr=data.getJSONArray("questions");
      if(arr.length()<20||arr.length()>4000)throw new IllegalArgumentException("Invalid subject bank count");
      ArrayList<QuestionBank.Question> questions=new ArrayList<>(arr.length());
      for(int i=0;i<arr.length();i++){
        JSONObject q=arr.getJSONObject(i);
        if(q.getInt("subject")!=subject)throw new IllegalArgumentException("Subject mismatch");
        JSONArray raw=q.getJSONArray("options");
        if(raw.length()!=4)throw new IllegalArgumentException("Invalid question options");
        String[] options=new String[4];
        for(int j=0;j<4;j++)options[j]=raw.getString(j);
        int correct=q.getInt("correct");
        if(correct<0||correct>3)throw new IllegalArgumentException("Invalid answer index");
        String text=q.getString("text");
        String context=q.optString("context","");
        if(!context.isEmpty())text=context+"\n"+text;
        JSONObject speech=q.optJSONObject("speech");
        String spoken="",fallback=text;
        if(speech!=null&&speech.has("mode")){
          JSONArray segments=speech.getJSONArray("segments");
          StringBuilder english=new StringBuilder();
          for(int j=0;j<segments.length();j++){
            JSONObject segment=segments.getJSONObject(j);
            if("en-US".equals(segment.getString("lang"))){
              if(english.length()>0)english.append(" ");
              english.append(segment.getString("text"));
            }
          }
          spoken=english.toString();
          fallback=speech.optString("fallbackText","").trim();
          if(fallback.isEmpty())fallback="Đọc tiếng Anh và chọn đáp án phù hợp:\n"+spoken;
          if(!context.isEmpty())fallback=context+"\n"+fallback;
          JSONObject labels=speech.optJSONObject("optionLabels");
          if(labels!=null)for(int j=0;j<4;j++)
            options[j]=options[j]+" "+labels.getString(options[j]);
        }
        questions.add(new QuestionBank.Question(q.getLong("id"),subject,text,options,correct,q.getString("explanation"),
          q.optJSONObject("visual"),spoken,fallback));
      }
      Collections.shuffle(questions,random);
      return questions;
    }
    public QuestionBank.Question next(){
      int subject=nextSubject;
      nextSubject=(nextSubject+1)%groups.length;
      if(groups[subject]==null||groups[subject].remaining.isEmpty()){
        try{groups[subject]=new Bucket(subject);}
        catch(Exception error){
          Log.e(TAG,"Cannot load offline "+grade+"/"+level+"/"+subject,error);
          throw new IllegalStateException("Không thể đọc ngân hàng câu hỏi ngoại tuyến",error);
        }
      }
      return groups[subject].draw();
    }
  }
}
