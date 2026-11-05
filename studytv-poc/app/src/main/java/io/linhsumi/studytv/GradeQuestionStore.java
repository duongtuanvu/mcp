package io.linhsumi.studytv;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/** Stores bank files on internal storage; only loads the chosen grade into a quiz deck. */
public final class GradeQuestionStore {
  private static final String TAG="StudyTV-Bank";
  private final Context ctx;
  private final File root;
  private final SharedPreferences pref;
  public GradeQuestionStore(Context ctx) {
    this.ctx=ctx.getApplicationContext();
    root=new File(this.ctx.getFilesDir(),"grade-banks");
    if(!root.exists()&&!root.mkdirs())Log.w(TAG,"Cannot create grade store");
    pref=this.ctx.getSharedPreferences("grade_bank",Context.MODE_PRIVATE);
    if(!hasActiveBank())bootstrapGrade3();
  }

  private void bootstrapGrade3(){
    try(java.io.InputStream input=ctx.getAssets().open("default-grade-3.json")){
      java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream(200000);
      byte[] buf=new byte[8192];int n;
      while((n=input.read(buf))!=-1){
        out.write(buf,0,n);
        if(out.size()>300000)throw new IllegalArgumentException("Default bank too large");
      }
      JSONObject bank=new JSONObject(out.toString("UTF-8"));
      JSONArray all=bank.getJSONArray("questions");
      if(all.length()!=1000)throw new IllegalArgumentException("Default bank must contain 1000 questions");
      for(int subject=0;subject<4;subject++){
        JSONArray group=new JSONArray();
        for(int i=0;i<all.length();i++){
          JSONObject q=all.getJSONObject(i);
          if(q.getInt("subject")==subject)group.put(q);
        }
        receiveChunk(new JSONObject().put("grade",3).put("version",1)
          .put("subject",subject).put("questions",group));
      }
      finish(3,1);
      Log.i(TAG,"Default grade-3 bank extracted on first launch");
    }catch(Exception error){
      Log.e(TAG,"Cannot initialize bundled grade-3 bank",error);
    }
  }
  private static boolean validGrade(int g){return g>=1&&g<=5;}
  public synchronized int selectedGrade(){return pref.getInt("grade",3);}
  public synchronized int version(){return pref.getInt("version",0);}
  public synchronized boolean hasActiveBank(){
    return version()>0 && activeFolder().isDirectory();
  }
  private File activeFolder(){
    return new File(root,"active-"+selectedGrade()+"-"+version());
  }
  private File staging(int grade,int version){
    return new File(root,"stage-"+grade+"-"+version);
  }
  private static byte[] read(File file)throws Exception{
    if(!file.isFile()||file.length()>140000)throw new IllegalArgumentException("File absent or oversized");
    try(FileInputStream in=new FileInputStream(file)){
      byte[] data=new byte[(int)file.length()];int offset=0;
      while(offset<data.length){
        int n=in.read(data,offset,data.length-offset);
        if(n<0)throw new Exception("Truncated question file");
        offset+=n;
      }
      return data;
    }
  }
  public synchronized void receiveChunk(JSONObject message)throws Exception{
    int grade=message.getInt("grade"),version=message.getInt("version"),subject=message.getInt("subject");
    if(!validGrade(grade)||version<1||version>1000000||subject<0||subject>3)
      throw new IllegalArgumentException("Invalid bank metadata");
    JSONArray questions=message.getJSONArray("questions");
    if(questions.length()!=250)throw new IllegalArgumentException("Expected 250 questions per subject");
    for(int i=0;i<questions.length();i++){
      JSONObject question=questions.getJSONObject(i);
      if(question.getInt("subject")!=subject)throw new IllegalArgumentException("Subject mismatch");
      JSONArray choices=question.getJSONArray("options");
      if(choices.length()!=4)throw new IllegalArgumentException("Invalid choices");
      int c=question.getInt("correct");
      if(c<0||c>=4)throw new IllegalArgumentException("Invalid correct answer");
      String text=question.getString("text");
      if(text.length()<8||text.length()>600)throw new IllegalArgumentException("Invalid question text");
      String a=question.getString("explanation");
      if(a.length()>500)throw new IllegalArgumentException("Explanation too long");
      for(int j=0;j<4;j++){
        String opt=choices.getString(j);
        if(opt.length()>250)throw new IllegalArgumentException("Choice too long");
        for(int k=0;k<j;k++)if(opt.equals(choices.getString(k)))
          throw new IllegalArgumentException("Duplicate choices");
      }
    }
    byte[] data=questions.toString().getBytes(StandardCharsets.UTF_8);
    if(data.length>120000)throw new IllegalArgumentException("Subject bank too large");
    File folder=staging(grade,version);
    if(!folder.isDirectory()&&!folder.mkdirs())throw new Exception("Cannot create bank directory");
    File target=new File(folder,"subject-"+subject+".json");
    File tmp=new File(folder,"subject-"+subject+".tmp");
    try(FileOutputStream out=new FileOutputStream(tmp)){
      out.write(data);out.flush();out.getFD().sync();
    }
    if(!tmp.renameTo(target))throw new Exception("Cannot save bank file");
  }
  public synchronized void finish(int grade,int version)throws Exception{
    if(!validGrade(grade)||version<1||version>1000000)throw new IllegalArgumentException("Invalid bank version");
    File folder=staging(grade,version);
    int total=0;
    for(int subject=0;subject<4;subject++){
      byte[] data=read(new File(folder,"subject-"+subject+".json"));
      JSONArray arr=new JSONArray(new String(data,StandardCharsets.UTF_8));
      if(arr.length()!=250)throw new Exception("Incomplete bank section "+subject);
      total+=arr.length();
    }
    if(total!=1000)throw new Exception("Incomplete grade bank");
    File dest=new File(root,"active-"+grade+"-"+version);
    if(dest.exists())delete(dest);
    if(!folder.renameTo(dest))throw new Exception("Cannot activate bank");
    pref.edit().putInt("grade",grade).putInt("version",version).apply();
    // Keep only the currently selected bank to minimize storage & memory.
    File[] files=root.listFiles();
    if(files!=null)for(File old:files){
      if(old.isDirectory()&&!old.equals(dest)&&old.getName().startsWith("active-"))delete(old);
    }
    Log.i(TAG,"Activated grade "+grade+" with 1000 verified offline questions");
  }
  private static void delete(File f){
    if(f.isDirectory()){
      File[] children=f.listFiles();if(children!=null)for(File c:children)delete(c);
    }
    if(!f.delete())Log.w(TAG,"Cannot remove stale bank file "+f.getName());
  }
  /** A newly linked account cannot accidentally reuse another user's custom question bank. */
  public synchronized void resetForNewAccount(){
    pref.edit().putInt("grade",3).putInt("version",0).commit();
    File[] files=root.listFiles();
    if(files!=null)for(File folder:files){
      if(folder.isDirectory()&&(folder.getName().startsWith("active-")||
          folder.getName().startsWith("stage-")))delete(folder);
    }
    bootstrapGrade3();
  }
  public Deck newDeck(){return new Deck(this);}
  public static final class Deck {
    private final GradeQuestionStore store;
    private final QuestionBank.Deck fallback;
    private final Random random=new Random();
    private final ArrayList<QuestionBank.Question>[] groups;
    private int nextSubject;
    @SuppressWarnings("unchecked") Deck(GradeQuestionStore store){
      this.store=store;
      fallback=store.hasActiveBank()?null:new QuestionBank.Deck();
      groups=(ArrayList<QuestionBank.Question>[])new ArrayList[4];
      nextSubject=random.nextInt(4);
    }
    public QuestionBank.Question next(){
      if(fallback!=null)return fallback.next();
      int subject=(nextSubject++)%4;
      if(groups[subject]==null||groups[subject].isEmpty()){
        try{
          File file=new File(store.activeFolder(),"subject-"+subject+".json");
          JSONArray arr=new JSONArray(new String(read(file),StandardCharsets.UTF_8));
          ArrayList<QuestionBank.Question> parsed=new ArrayList<>(250);
          for(int i=0;i<arr.length();i++){
            JSONObject obj=arr.getJSONObject(i);
            JSONArray raw=obj.getJSONArray("options");
            String[] options=new String[4];
            for(int j=0;j<4;j++)options[j]=raw.getString(j);
            parsed.add(new QuestionBank.Question(subject,obj.getString("text"),
                options,obj.getInt("correct"),obj.getString("explanation")));
          }
          Collections.shuffle(parsed,random);
          groups[subject]=parsed;
        }catch(Exception error){
          Log.e(TAG,"Cannot read selected grade question file",error);
          // Do not substitute the wrong grade when a selected bank is corrupt.
          return new QuestionBank.Question(subject,
            "Bộ câu hỏi đang bị lỗi. Hãy nhờ bố mẹ đồng bộ lại bộ đề nhé!",
            new String[]{"Đã hiểu","Báo bố mẹ","Tạo bộ đề","Đồng bộ lại"},0,
            "Nhờ bố mẹ kiểm tra kết nối StudyTV.");
        }
      }
      return groups[subject].remove(groups[subject].size()-1);
    }
  }
}
