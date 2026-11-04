import { test } from "node:test";
import assert from "node:assert/strict";
import { generateGradeBank } from "../src/question-generator.mjs";
import { StudyTvRoom } from "../src/index.mjs";

for (let grade=1;grade<=5;grade++){
  test("Grade "+grade+": exactly 250 questions per subject, with valid answers",()=>{
    const bank=generateGradeBank(grade);
    assert.equal(bank.grade,grade);
    assert.equal(bank.questions.length,1000);
    assert.deepEqual(bank.counts,[250,250,250,250]);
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
        const expected=q.explanation.match(/= (\d+)/) ||
          q.explanation.match(/(?:Đáp án là|answer is) (\d+)/);
        assert.ok(expected,"Missing computed explanation: "+q.explanation);
        assert.equal(q.options[q.correct],expected[1]);
      }
    }
  });
}
test("Gateway generate/select/status APIs work in offline Durable Object mock",async()=>{
  const map=new Map();
  const storage={get:async k=>map.get(k),put:async(k,v)=>{map.set(k,v);}};
  const ctx={storage,getWebSockets:()=>[]};
  const room=new StudyTvRoom(ctx,{});
  const call=async(path,body={},method="POST")=>{
    const req=new Request("https://room/internal/api",{method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({path,body,method})});
    const response=await room.fetch(req);
    return {status:response.status,data:await response.json()};
  };
  let r=await call("/api/banks/generate",{grade:3});
  assert.equal(r.status,200);
  assert.equal(r.data.total,1000);
  assert.deepEqual(r.data.counts,[250,250,250,250]);
  for(let i=0;i<4;i++)assert.equal((await storage.get("bank:3:"+i)).length,250);
  r=await call("/api/banks/select",{grade:3});
  assert.equal(r.status,202);
  assert.equal(r.data.appliedToTv,"on-next-connection");
  r=await call("/api/status",{},"GET");
  assert.equal(r.status,200);
  assert.equal(r.data.selectedGrade,3);
  assert.equal(r.data.online,false);
  r=await call("/api/banks/3",{},"GET");
  assert.equal(r.data.questions.length,1000);
  r=await call("/api/start",{minutes:5,questions:5});
  assert.equal(r.status,409);
});
