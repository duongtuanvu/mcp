import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { verifyBanks } from "../../studytv-poc/scripts/verify-banks.mjs";
import { checkMath } from "../../studytv-poc/scripts/check-bank-math.mjs";

// Deliberately tiny fixtures never enter assets. Each test asserts specific
// findings rather than pretending a partial directory is an acceptable bank.
const question={
  id:1,subject:0,semester:1,effort:"mental",topic:"sum",topicName:"Addition",
  text:"Tính 2 + 3.",options:["4","5","6","7"],correct:1,explanation:"2 + 3 = 5."
};
const bank=(questions,level="medium")=>({schemaVersion:1,grade:1,subject:0,level,questions});
function audit(t,files,incremental=true) {
  const dir=mkdtempSync(join(tmpdir(),"studytv-audit-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for (const [file,data] of Object.entries(files)) {
    writeFileSync(join(dir,file),typeof data==="string"?data:JSON.stringify(data));
  }
  return verifyBanks({dir,incremental});
}
const findings=r=>r.errors.map(e=>e.code);
test("strict requires exactly 500, never accepts an incomplete matrix or wrong bank metadata",t=>{
  const r=audit(t,{
    "1_0_medium.json":bank([question]),"1_0_hard.json":bank([question]),
    "1_1_medium.json":"{","1_1_hard.json":" ".repeat(2097153),"other.json":"{}"
  },false);
  assert.equal(r.automatedChecksPassed,false);
  assert.equal(r.exactCounts,false);
  for (const code of ["file.missing","file.invalid","file.unexpected","file.too-large","bank.size","bank.metadata"]) {
    assert.ok(findings(r).includes(code),code);
  }
  assert.equal(r.errors.find(e=>e.code==="bank.size").min,500);
});

test("incremental cannot conceal new missing semesters, wrong keys or malformed explanations",t=>{
  const r=audit(t,{"1_0_medium.json":bank([
    {...question,semester:undefined,options:["5","5 ","7","6"],correct:4,explanation:"TODO"},
    {...question,id:2,text:"Tính 3 + 5.",subject:3,semester:3,effort:"",topicName:"",options:["5",2,"7","8"]}
  ])});
  assert.equal(r.debt.length,0);
  for (const code of ["schema.semester","schema.effort","schema.subject","schema.topicName","answer.options",
    "answer.index","answer.distinct","explanation.placeholder","distribution.single-topic"]) {
    assert.ok(findings(r).includes(code),code);
  }
});

test("detects global repeated IDs and normalized prompt clones despite reordered distractors",t=>{
  const r=audit(t,{
    "1_0_medium.json":bank([question]),
    "1_0_hard.json":bank([{...question,text:"  TI\u0301NH   2+3?",options:["3","6","5","8"],correct:2}],"hard")
  });
  assert.ok(findings(r).includes("id.duplicate"));
  assert.ok(findings(r).includes("prompt.duplicate"));
  assert.equal(r.errors.find(x=>x.code==="prompt.duplicate").other.file,"1_0_medium.json");
});

test("context matters, and numerical template reuse is reported for review",t=>{
  const r=audit(t,{"1_0_medium.json":bank([
    {...question,text:"How many now?",context:"The box holds 2 apples and 3 oranges."},
    {...question,id:2,text:"How many now?",context:"The box holds 4 apples and 1 orange."}
  ])});
  assert.ok(!findings(r).includes("prompt.duplicate"));
  assert.equal(r.near[0].id,2);
  assert.equal(r.near[0].other.id,1);
});

test("diagrams: accept drawable polygons, reject degenerate polygons and off-canvas shapes",t=>{
  const withShape=(id,shape)=>({...question,id,visual:{format:"diagram-v1",width:64,height:64,primitives:[shape]}});
  const r=audit(t,{"1_0_medium.json":bank([
    withShape(1,{type:"polygon",points:[[1,1],[2,3],[3,1]]}),
    withShape(2,{type:"polygon",points:[[1,1],[2,2],[3,3]]}),
    withShape(3,{type:"circle",x:60,y:60,r:10}),
    withShape(4,{type:"rect",x:1,y:1,w:-4,h:2}),
    withShape(5,{type:"line",x1:1,y1:2,x2:64,y2:64}),
    withShape(6,{type:"image",url:"broken"})
  ])});
  assert.deepEqual(r.errors.filter(e=>e.code==="visual.invalid").map(e=>e.id),[2,3,4,6]);
});

test("listening requires spoken content, fallback and unambiguous option labels",t=>{
  const s={mode:"listen-picture",segments:[{lang:"en-US",text:"five"}],readOptions:false,
    fallbackText:"Choose five.",optionLabels:{"4":"four","5":"five","6":"six","7":"seven"}};
  const r=audit(t,{"1_0_medium.json":bank([
    {...question,speech:s},{...question,id:2,speech:{...s,optionLabels:{"4":"four"}}},
    {...question,id:3,speech:{...s,segments:[{lang:"vi-VN",text:"hình"}]}},
    {...question,id:4,speech:{...s,fallbackText:"six"}},
    {...question,id:5,speech:{...s,optionSegments:{}}}
  ])});
  assert.equal(r.banks[0].listening,1);
  assert.deepEqual(r.errors.filter(e=>e.code==="speech.invalid").map(e=>e.id),[2,3,4,5]);
});

test("independent solutions use exact arithmetic; never trust equations or a plausible key",()=>{
  const problems=[];
  function check(data) {return checkMath({...question,...data},code=>problems.push(code));}
  assert.ok(check({text:"Tính (0,1 + 0,2) × 10.",options:["1","3","2","5"]}).derived);
  assert.ok(check({text:"Find 25% of 20."}).derived);
  assert.ok(check({text:"Calculate 1/4 + 1/4.",options:["3/4","1/2","1/5","1/3"]}).derived);
  assert.ok(check({text:"What is the ones digit of 15?"}).derived);
  assert.deepEqual(problems,[]);
  check({correct:3,explanation:"2 + 3 = 7."});
  check({text:"Calculate 1/4 + 1/4.",options:["2/4","1/2","1/5","1/3"]});
  check({text:"Tính 2 : 0."});
  assert.deepEqual(problems,["explanation.equation","answer.math","answer.math","math.undefined"]);
  const result=check({text:"Which collection belongs to Hoa?"});
  assert.equal(result.derived,false);
  assert.equal(result.checked,1);
});

test("distribution and effort counts are measured rather than inferred from the level",t=>{
  const r=audit(t,{"1_0_medium.json":bank([
    question,
    {...question,id:2,text:"Tính 6 − 1.",effort:"paper",explanation:"6 − 1 = 5."},
    {...question,id:3,text:"Tính 15 : 3.",topic:"division",explanation:"15 : 3 = 5."}
  ])});
  assert.ok(findings(r).includes("distribution.answers"));
  assert.deepEqual(r.banks[0].answers,[0,3,0,0]);
  assert.equal(r.banks[0].effort.paper,1);
  assert.equal(r.banks[0].topics.division,1);
});

test("the starter debt is not a blanket exemption for a reused ID",t=>{
  const data={...question,id:71010000000,subject:3,semester:undefined};
  const r=audit(t,{"1_3_medium.json":{...bank([data]),subject:3}});
  assert.ok(findings(r).includes("schema.semester"));
  assert.equal(r.debt.length,0);
});
