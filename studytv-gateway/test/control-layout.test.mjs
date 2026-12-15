import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {CONTROL_HTML, CONTROL_JS} from "../src/control-page.mjs";

test("control page keeps client hooks, accessible references and same-origin scripts",()=>{
  const ids=[...CONTROL_HTML.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
  const targets=new Set(ids);
  assert.equal(ids.length,targets.size,"duplicate id");
  for(const [,id] of CONTROL_JS.matchAll(/\bid\("([\w-]+)"\)/g))assert.ok(targets.has(id),id);
  for(const [,id] of CONTROL_HTML.matchAll(/\b(?:for|aria-controls|aria-labelledby)="([^"]+)"/g)){
    for(const target of id.split(/\s+/))assert.ok(targets.has(target),target);
  }
  assert.deepEqual([...CONTROL_HTML.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]),["/jsqr.js","/control.js"]);
  assert.doesNotMatch(CONTROL_HTML+CONTROL_JS,/2\.000 câu/,"do not advertise an unverified question count");
});

test("subject bars follow subject ids, count unanswered questions and clear stale progress",async()=>{
  const elements=new Map([...CONTROL_HTML.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],{style:{}}]));
  const id=key=>elements.get(key);
  const stats={items:[{subject:2,asked:3,correct:2},{subject:0,asked:5,correct:0}],totalCorrect:2,totalAsked:8};
  const source=CONTROL_JS.match(/async function loadStats\(\)\{[\s\S]*?\n\}/)[0];
  const update=runInNewContext(source+"\nloadStats",{id,token:"fixture",api:async()=>stats});
  await update();
  assert.equal(id("stats-total").textContent,"2/8 câu đúng");
  assert.equal(id("percent-0").textContent,"0%");
  assert.equal(id("percent-1").textContent,"");
  assert.equal(id("stat-2").textContent,"2/3");
  assert.equal(id("bar-2").style.width,"67%");
  stats.items=[];
  await update();
  for(let i=0;i<4;i++){
    assert.equal(id("stat-"+i).textContent,"0/0");
    assert.equal(id("percent-"+i).textContent,"");
    assert.equal(id("bar-"+i).style.width,"0%");
  }
});
