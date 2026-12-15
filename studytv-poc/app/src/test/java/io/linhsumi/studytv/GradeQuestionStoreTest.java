package io.linhsumi.studytv;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** Test the TV's actual reader and next() path; only AssetManager and preferences are substituted. */
public class GradeQuestionStoreTest {
  private static final String[] LEVELS={"medium","hard","very-hard"};

  private static class FilesAndHistory implements GradeQuestionStore.Storage {
    final Map<String,String> saved=new HashMap<>();
    public InputStream open(String asset)throws IOException{
      return Files.newInputStream(Paths.get("src/main/assets",asset));
    }
    public String recent(String asset){return saved.getOrDefault(asset,"[]");}
    public void remember(String asset,String ids){saved.put(asset,ids);}
  }

  private static JSONObject asset(int grade,int subject,String level)throws Exception{
    Path path=Paths.get("src/main/assets/banks",grade+"_"+subject+"_"+level+".json");
    return new JSONObject(new String(Files.readAllBytes(path),StandardCharsets.UTF_8));
  }

  @Test public void allSixtyFilesCanBePlayedWithoutDroppingCards()throws Exception{
    FilesAndHistory files=new FilesAndHistory();
    for(int grade=1;grade<=5;grade++)for(String level:LEVELS){
      Map<Long,JSONObject> unseen=new HashMap<>();
      int[] sizes=new int[4];
      for(int subject=0;subject<4;subject++){
        JSONArray list=asset(grade,subject,level).getJSONArray("questions");
        sizes[subject]=list.length();
        for(int i=0;i<list.length();i++){
          JSONObject q=list.getJSONObject(i);
          assertNull(unseen.put(q.getLong("id"),q));
        }
      }
      GradeQuestionStore.Deck deck=new GradeQuestionStore.Deck(files,grade,level,new Random(1234));
      int max=Arrays.stream(sizes).max().getAsInt();
      for(int round=0;round<max;round++){
        Set<Integer> subjects=new HashSet<>();
        for(int i=0;i<4;i++){
          QuestionBank.Question shown=deck.next();
          assertTrue(subjects.add(shown.subject));
          if(round>=sizes[shown.subject])continue; // shorter subjects have started a new cycle
          JSONObject original=unseen.remove(shown.id);
          assertNotNull("Dropped or repeated card "+shown.id,original);
          assertEquals(original.getInt("subject"),shown.subject);
          String context=original.optString("context","");
          String prefix=context.isEmpty()?"":context+"\n";
          assertEquals(prefix+original.getString("text"),shown.text);
          assertEquals(original.getString("explanation"),shown.explanation);
          JSONObject speech=original.optJSONObject("speech");
          JSONObject labels=null;
          if(speech!=null&&speech.has("mode")){
            labels=speech.getJSONObject("optionLabels");
            assertFalse(shown.spoken.isEmpty());
            if(!speech.optString("fallbackText","").trim().isEmpty())
              assertEquals(prefix+speech.getString("fallbackText").trim(),shown.fallback);
            else assertTrue(shown.fallback.contains(shown.spoken));
          }else assertEquals(shown.text,shown.fallback);
          Set<String> options=new HashSet<>();
          for(int k=0;k<4;k++){
            String option=original.getJSONArray("options").getString(k);
            if(labels!=null)option+=" "+labels.getString(option);
            options.add(option);
            if(k==original.getInt("correct"))assertEquals(option,shown.options[shown.correct]);
          }
          assertEquals(options,new HashSet<>(Arrays.asList(shown.options)));
          if(original.has("visual")){
            assertNotNull(shown.visual);
            JSONArray shapes=shown.visual.getJSONArray("primitives");
            for(int k=0;k<shapes.length();k++){
              JSONObject shape=shapes.getJSONObject(k);
              if("polygon".equals(shape.getString("type")))
                assertNotNull(QuestionDiagramView.polygonPoints(shape.getJSONArray("points")));
            }
          }else assertNull(shown.visual);
        }
      }
      assertTrue(unseen.isEmpty());
    }
    assertEquals(60,files.saved.size());
  }

  @Test public void eachAnswerCanReachAllFourPositionsWithoutMutatingSource(){
    Random random=new Random(42);
    String[] source={"one","two","three","four"};
    for(int correct=0;correct<4;correct++){
      QuestionBank.Question original=new QuestionBank.Question(0,"prompt",source.clone(),correct,"why");
      Set<Integer> positions=new HashSet<>();
      for(int i=0;i<100;i++){
        QuestionBank.Question shuffled=original.shuffled(random);
        assertArrayEquals(source,original.options);
        assertEquals(source[correct],shuffled.options[shuffled.correct]);
        positions.add(shuffled.correct);
      }
      assertEquals(4,positions.size());
    }
  }

  @Test public void recentIdsSurviveDeckRecreationAndExhaustion()throws Exception{
    Map<Integer,ArrayDeque<Long>> history=new HashMap<>();
    FilesAndHistory files=new FilesAndHistory();
    int[] limits=new int[4];
    for(int subject=0;subject<4;subject++)
      limits[subject]=Math.min(100,asset(1,subject,"medium").getJSONArray("questions").length()-1);
    for(int pass=0;pass<2;pass++){
      // Deliberately replay the same RNG seed. A memory-only history would repeat immediately.
      GradeQuestionStore.Deck deck=new GradeQuestionStore.Deck(files,1,"medium",new Random(810));
      int rounds=pass==0?GradeQuestionStore.MAX_RECENT:124;
      for(int i=0;i<rounds*4;i++){
        QuestionBank.Question q=deck.next();
        ArrayDeque<Long> prior=history.computeIfAbsent(q.subject,key->new ArrayDeque<>());
        assertFalse(prior.contains(q.id));
        prior.addLast(q.id);
        if(prior.size()>limits[q.subject])prior.removeFirst();
      }
      FilesAndHistory restart=new FilesAndHistory();
      restart.saved.putAll(files.saved);
      files=restart;
      for(int subject=0;subject<4;subject++)
        assertEquals(limits[subject],new JSONArray(files.recent("banks/1_"+subject+"_medium.json")).length());
    }
    Map<String,String> saved=new HashMap<>(files.saved);
    new GradeQuestionStore.Deck(files,2,"hard",new Random(810)).next();
    assertEquals(5,files.saved.size());
    for(String key:saved.keySet())assertEquals(saved.get(key),files.saved.get(key));
  }

  @Test public void oldHistoryGrowsToOneHundredWithoutSkippingCardsAcrossRefills()throws Exception{
    int[] sizes={80,101,200,240};
    int[] limits={79,100,100,100};
    Map<String,byte[]> banks=new HashMap<>();
    for(int subject=0;subject<4;subject++){
      JSONArray questions=new JSONArray();
      for(int i=0;i<sizes[subject];i++){
        long id=8_000_000_000L+subject*1000+i;
        questions.put(new JSONObject().put("id",id).put("subject",subject).put("text","Q"+id)
          .put("options",new JSONArray(Arrays.asList("A","B","C","D"))).put("correct",0).put("explanation","A"));
      }
      JSONObject bank=new JSONObject().put("schemaVersion",1).put("grade",3).put("subject",subject)
        .put("level","hard").put("questions",questions);
      banks.put("banks/3_"+subject+"_hard.json",bank.toString().getBytes(StandardCharsets.UTF_8));
    }
    FilesAndHistory files=new FilesAndHistory(){
      @Override public InputStream open(String asset){return new ByteArrayInputStream(banks.get(asset));}
    };
    Map<Integer,ArrayDeque<Long>> history=new HashMap<>();
    // Restart with a legacy 24-ID history, then with a full window. Reuse the seed to force collisions.
    for(int rounds:new int[]{24,100,481}){
      GradeQuestionStore.Deck deck=new GradeQuestionStore.Deck(files,3,"hard",new Random(770));
      Map<Integer,Set<Long>> cycle=new HashMap<>();
      for(int i=0;i<rounds*4;i++){
        QuestionBank.Question q=deck.next();
        ArrayDeque<Long> prior=history.computeIfAbsent(q.subject,key->new ArrayDeque<>());
        assertFalse("Repeated within recent window: "+q.id,prior.contains(q.id));
        prior.addLast(q.id);
        if(prior.size()>limits[q.subject])prior.removeFirst();
        assertEquals(new JSONArray(prior).toString(),files.recent("banks/3_"+q.subject+"_hard.json"));
        Set<Long> seen=cycle.computeIfAbsent(q.subject,key->new HashSet<>());
        assertTrue("Repeated before exhaustion: "+q.id,seen.add(q.id));
        if(seen.size()==sizes[q.subject])seen.clear();
      }
    }
  }

  @Test public void corruptHistoryDoesNotBlockLearning(){
    FilesAndHistory files=new FilesAndHistory();
    for(int i=0;i<4;i++)files.saved.put("banks/1_"+i+"_medium.json","[malformed");
    GradeQuestionStore.Deck deck=new GradeQuestionStore.Deck(files,1,"medium",new Random(42));
    for(int i=0;i<4;i++)assertNotNull(deck.next());
  }

  @Test public void fiveHundredAuthoredRowsFitAtByteLimitAndOverflowIsRejected()throws Exception{
    // Reader stress fixture only: pool existing same-subject items in memory; no generated APK content.
    int subject=new Random(99).nextInt(4);
    JSONObject header=asset(1,subject,"medium");
    JSONArray pool=new JSONArray();
    for(int grade=1;grade<=5;grade++)for(String level:LEVELS){
      JSONArray set=asset(grade,subject,level).getJSONArray("questions");
      for(int i=0;i<set.length()&&pool.length()<500;i++)pool.put(set.getJSONObject(i));
    }
    assertEquals(500,pool.length());
    header.put("questions",pool);
    byte[] raw=header.toString().getBytes(StandardCharsets.UTF_8);
    assertTrue(raw.length<=GradeQuestionStore.MAX_BANK_BYTES);
    byte[] padded=Arrays.copyOf(raw,GradeQuestionStore.MAX_BANK_BYTES);
    Arrays.fill(padded,raw.length,padded.length,(byte)' ');
    FilesAndHistory files=new FilesAndHistory(){
      @Override public InputStream open(String asset){return new ByteArrayInputStream(padded);}
    };
    assertEquals(subject,new GradeQuestionStore.Deck(files,1,"medium",new Random(99)).next().subject);
    byte[] tooLarge=Arrays.copyOf(padded,padded.length+1);
    assertThrows(IllegalArgumentException.class,
      ()->GradeQuestionStore.readBank(new ByteArrayInputStream(tooLarge)));
  }

  @Test public void polygonsKeepVertexOrderAndRejectIncompleteShapes()throws Exception{
    assertArrayEquals(new float[]{52,103,80,47,108,103},
      QuestionDiagramView.polygonPoints(new JSONArray("[[52,103],[80,47],[108,103]]")),0f);
    assertNull(QuestionDiagramView.polygonPoints(new JSONArray("[[1,2],[3,4]]")));
    assertNull(QuestionDiagramView.polygonPoints(new JSONArray("[[1,2],[3],[4,5]]")));
    assertNull(QuestionDiagramView.polygonPoints(new JSONArray("[[1,2],[3,4],[5,null]]")));
  }
}

