import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyBanks } from "../../studytv-poc/scripts/verify-banks.mjs";
import { bankInfo } from "../src/bank-info.mjs";
import { StudyTvRoom } from "../src/index.mjs";

test("Every offline bank passes incremental validation and matches Gateway metadata",t=>{
  const result=verifyBanks({incremental:true});
  assert.equal(result.errors.length,0,JSON.stringify(result.errors.slice(0,5)));
  assert.equal(result.files,60);
  assert.equal(result.banks.length,60);
  for (const {grade,subject,level,file,size} of result.banks) {
    assert.equal(size,bankInfo(grade,level).counts[subject],file);
  }
  const expected=Array.from({length:5},(_,i)=>
    ["medium","hard","very-hard"].reduce((n,level)=>n+bankInfo(i+1,level).total,0)
  ).reduce((a,b)=>a+b,0);
  assert.equal(result.total,expected);
  t.diagnostic(result.total+"/30000; "+result.debt.length+" starter issues, "+
    result.near.length+" similarity candidates; not a release check");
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
