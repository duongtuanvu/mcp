import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync,readdirSync } from "node:fs";
import { bankInfo } from "../src/bank-info.mjs";
import { StudyTvRoom } from "../src/index.mjs";
const directory=new URL("../../studytv-poc/app/src/main/assets/banks/",import.meta.url);
const levels=["medium","hard","very-hard"];
test("All 60 authored offline banks are complete and TV-compatible",()=>{
  assert.equal(readdirSync(directory).filter(f=>f.endsWith(".json")).length,60);
  const ids=new Set();let total=0;
  const clean=x=>typeof x==="string"&&x.trim().length>0;
  for(let grade=1;grade<=5;grade++)for(const level of levels)for(let subject=0;subject<4;subject++){
    const key=grade+"_"+subject+"_"+level;
    const raw=readFileSync(new URL(key+".json",directory),"utf8");
    assert.ok(Buffer.byteLength(raw)<=512000,key);
    const bank=JSON.parse(raw);
    assert.equal(bank.schemaVersion,1);assert.equal(bank.grade,grade);
    assert.equal(bank.subject,subject);assert.equal(bank.level,level);
    assert.equal(bank.questions.length,bankInfo(grade,level).counts[subject]);
    const prompts=new Set();
    for(const q of bank.questions){
      assert.ok(Number.isSafeInteger(q.id)&&!ids.has(q.id),key+" id");ids.add(q.id);
      assert.equal(q.subject,subject);assert.ok(clean(q.text)&&clean(q.explanation)&&clean(q.topic));
      assert.equal(q.options.length,4);assert.ok(q.options.every(clean));
      assert.equal(new Set(q.options.map(x=>x.normalize("NFC").trim().toLowerCase())).size,4);
      assert.ok(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4);
      const identity=JSON.stringify([q.text.normalize("NFC").trim(),q.context??"",q.speech?.segments??[],q.speech?.mode?[...q.options].sort():[],q.visual??null]);
      assert.ok(!prompts.has(identity),key+" duplicate "+q.id);prompts.add(identity);
      if(q.speech?.mode){
        assert.ok(q.speech.segments.some(s=>s.lang==="en-US"&&clean(s.text)));
        assert.ok(q.options.every(o=>clean(q.speech.optionLabels[o])));
      }
      if(q.visual){
        assert.equal(q.visual.format,"diagram-v1");
        assert.ok(q.visual.width>0&&q.visual.height>0);
        for(const p of q.visual.primitives)assert.ok(["rect","text","line","circle"].includes(p.type),"Unsupported diagram "+p.type);
      }
      total++;
    }
  }
  assert.equal(total,3150);
});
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

