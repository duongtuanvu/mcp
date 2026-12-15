package io.linhsumi.studytv;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Random;

/** Offline grade/level banks are bundled in the APK, not downloaded at runtime. */
public final class GradeQuestionStore {
  private static final String TAG="StudyTV-Bank";
  private final Context ctx;
  private final SharedPreferences pref;
  public GradeQuestionStore(Context context){
    ctx=context.getApplicationContext();
    pref=ctx.getSharedPreferences("grade_bank",Context.MODE_PRIVATE);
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
        try(InputStream in=ctx.getAssets().open(assetName(grade,level,subject))){
          if(in.read()==-1)throw new IllegalArgumentException("Empty bank");
        }
      return pref.edit().putInt("grade",grade).putString("level",level).commit();
    }catch(Exception error){
      Log.e(TAG,"Bank unavailable: grade="+grade+" level="+level,error);
      return false;
    }
  }
  public synchronized void resetForNewAccount(){
    pref.edit().putInt("grade",3).putString("level","medium").commit();
  }
  public Deck newDeck(){return new Deck(this,selectedGrade(),selectedLevel());}
  public static final class Deck {
    private final GradeQuestionStore store;
    private final int grade;
    private final String level;
    private final Random random=new Random();
    private final ArrayList<QuestionBank.Question>[] groups;
    private int nextSubject;
    @SuppressWarnings("unchecked")
    Deck(GradeQuestionStore store,int grade,String level){
      this.store=store;this.grade=grade;this.level=level;
      groups=(ArrayList<QuestionBank.Question>[])new ArrayList[4];
      nextSubject=random.nextInt(4);
    }
    private ArrayList<QuestionBank.Question> readSubject(int subject)throws Exception{
      ByteArrayOutputStream output=new ByteArrayOutputStream(160000);
      try(InputStream input=store.ctx.getAssets().open(assetName(grade,level,subject))){
        byte[] buffer=new byte[8192];int count;
        while((count=input.read(buffer))!=-1){
          output.write(buffer,0,count);
          if(output.size()>512000)throw new IllegalArgumentException("Bank subject too large");
        }
      }
      JSONObject data=new JSONObject(new String(output.toByteArray(),StandardCharsets.UTF_8));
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
          fallback="Đọc tiếng Anh và chọn đáp án phù hợp:\n"+spoken;
          JSONObject labels=speech.optJSONObject("optionLabels");
          if(labels!=null)for(int j=0;j<4;j++)
            options[j]=options[j]+" "+labels.getString(options[j]);
        }
        questions.add(new QuestionBank.Question(subject,text,options,correct,q.getString("explanation"),
          q.optJSONObject("visual"),spoken,fallback));
      }
      Collections.shuffle(questions,random);
      return questions;
    }
    public QuestionBank.Question next(){
      int subject=(nextSubject++)%4;
      if(groups[subject]==null||groups[subject].isEmpty()){
        try{groups[subject]=readSubject(subject);}
        catch(Exception error){
          Log.e(TAG,"Cannot load offline "+grade+"/"+level+"/"+subject,error);
          throw new IllegalStateException("Không thể đọc ngân hàng câu hỏi ngoại tuyến",error);
        }
      }
      return groups[subject].remove(groups[subject].size()-1);
    }
  }
}
