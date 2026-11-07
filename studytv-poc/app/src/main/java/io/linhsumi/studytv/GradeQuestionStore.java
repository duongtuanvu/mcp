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
  public int version(){return 2;}
  private static boolean validLevel(String level){
    return "medium".equals(level)||"hard".equals(level)||"very-hard".equals(level);
  }
  private static boolean validGrade(int grade){return grade>=1&&grade<=5;}
  private static String assetName(int grade,String level,int subject){
    return "banks/grade-"+grade+"-"+level+"-subject-"+subject+".json";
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
      JSONArray arr=new JSONArray(new String(output.toByteArray(),StandardCharsets.UTF_8));
      if(arr.length()!=500)throw new IllegalArgumentException("Subject bank expected 500 questions");
      ArrayList<QuestionBank.Question> questions=new ArrayList<>(500);
      for(int i=0;i<arr.length();i++){
        JSONObject q=arr.getJSONObject(i);
        if(q.getInt("subject")!=subject)throw new IllegalArgumentException("Subject mismatch");
        JSONArray raw=q.getJSONArray("options");
        if(raw.length()!=4)throw new IllegalArgumentException("Invalid question options");
        String[] options=new String[4];
        for(int j=0;j<4;j++)options[j]=raw.getString(j);
        int correct=q.getInt("correct");
        if(correct<0||correct>3)throw new IllegalArgumentException("Invalid answer index");
        questions.add(new QuestionBank.Question(subject,q.getString("text"),
          options,correct,q.getString("explanation")));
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
          return new QuestionBank.Question(subject,
            "Không thể đọc bộ câu hỏi. Hãy cập nhật lại ứng dụng StudyTV nhé!",
            new String[]{"Đã hiểu","Báo bố mẹ","Kiểm tra ứng dụng","Thử lại"},0,
            "Dữ liệu câu hỏi ngoại tuyến không hợp lệ.");
        }
      }
      return groups[subject].remove(groups[subject].size()-1);
    }
  }
}
