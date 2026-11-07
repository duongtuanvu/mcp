import { test } from "node:test";
import assert from "node:assert/strict";
import { generateGradeBank } from "../src/question-generator.mjs";
import { StudyTvRoom } from "../src/index.mjs";

for (let grade=1;grade<=5;grade++)for(const level of ["medium","hard","very-hard"]){
  test("Grade "+grade+" / "+level+": 500 questions per subject and valid answers",()=>{
    const bank=generateGradeBank(grade,level);
    assert.equal(bank.level,level);
    assert.equal(bank.grade,grade);
    assert.equal(bank.questions.length,2000);
    assert.deepEqual(bank.counts,[500,500,500,500]);
    const keys=new Set();
    for(const q of bank.questions){
      assert.ok(q.subject>=0&&q.subject<=3);
      assert.equal(q.options.length,4);
      assert.equal(new Set(q.options).size,4);
      assert.ok(q.correct>=0&&q.correct<4);
      const key=q.subject+"|"+q.text;
      assert.ok(!keys.has(key),"duplicate "+key);
      keys.add(key);
      assert.ok(q.text.length>8);
      assert.ok(q.explanation.length>0);
      if(q.subject===0||q.subject===2){
        const computed=[...q.explanation.matchAll(/= (\d+)/g)];
        const expected=computed.length?computed[computed.length-1][1]:
          q.explanation.match(/(?:Đáp án là|answer is) (\d+)/)?.[1];
        assert.ok(expected,"Missing computed explanation: "+q.explanation);
        assert.equal(q.options[q.correct],expected);
      }
    }
  });
}
test("Gateway offline selection is persisted for the TV's next connection",async()=>{
  const map=new Map();
  const storage={get:async key=>map.get(key),put:async(key,value)=>{map.set(key,value);}};
  const ctx={storage,getWebSockets:()=>[]};
  const room=new StudyTvRoom(ctx,{});
  const call=async(path,body={},method="POST")=>{
    const req=new Request("https://room/internal/api",{method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({path,body,method})});
    const response=await room.fetch(req);
    return {status:response.status,data:await response.json()};
  };
  let result=await call("/api/status",{},"GET");
  assert.equal(result.data.selectedGrade,3);
  assert.equal(result.data.selectedLevel,"medium");
  result=await call("/api/banks",{},"GET");
  assert.equal(result.data.banks.length,15);
  result=await call("/api/banks/select",{grade:4,level:"very-hard"});
  assert.equal(result.status,202);
  assert.equal(result.data.appliedToTv,"on-next-connection");
  result=await call("/api/status",{},"GET");
  assert.equal(result.data.selectedGrade,4);
  assert.equal(result.data.selectedLevel,"very-hard");
  result=await call("/api/banks/select",{grade:6,level:"medium"});
  assert.equal(result.status,400);
  result=await call("/api/start",{minutes:5,questions:5});
  assert.equal(result.status,409);
});

test("No repeated question text across the three levels for each grade",()=>{
 for(let grade=1;grade<=5;grade++){
  const seen=new Set();
  for(const level of ["medium","hard","very-hard"])
   for(const q of generateGradeBank(grade,level).questions){
     const key=q.subject+"|"+q.text;
     assert.ok(!seen.has(key),"Cross-level duplicate: "+grade+" "+key);
     seen.add(key);
   }
  assert.equal(seen.size,6000);
 }
});
