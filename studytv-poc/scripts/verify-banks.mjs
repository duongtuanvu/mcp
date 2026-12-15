#!/usr/bin/env node
// Read-only audit: node studytv-poc/scripts/verify-banks.mjs [--incremental] [--json]
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { checkMath } from "./check-bank-math.mjs";

const directory=fileURLToPath(new URL("../app/src/main/assets/banks/",import.meta.url));
const baseline=JSON.parse(readFileSync(new URL("./bank-debt.json",import.meta.url),"utf8"));
const recorded=new Set(baseline.issues);
// Pinned diagnostic snapshot, not a growing waiver file.
const fingerprint=createHash("sha256").update(JSON.stringify(baseline.issues)).digest("hex");
if (baseline.commit!=="1a96efbc6f9d3bfa0b6c1924906ae94766548368" ||
    fingerprint!=="86292cc554627a5cc25fd7eadd405ad873ce06af7e22863ab5da3f7903c729e6") {
  throw new Error("Unexpected starter debt list; do not baseline new defects.");
}
const levels=["medium","hard","very-hard"];
const object=x=>!!x && typeof x==="object" && !Array.isArray(x);
const present=x=>typeof x==="string" && x.trim()!=="" && !x.includes("\uFFFD");
const positive=x=>Number.isFinite(x) && x>0;
const count=(dict,key)=>{dict[key]=(dict[key]??0)+1;};
const normalize=s=>s.normalize("NFC").toLowerCase().replace(/[\u200B\uFEFF\uFE0E\uFE0F]/gu,"")
  .replace(/[“”]/gu,'"').replace(/[‘’]/gu,"'").trim().replace(/\s+/gu," ");
const prompt=s=>normalize(s).replace(/[.?!]+$/u,"").replace(/\s*([+−×÷=*/:;,!?])\s*/gu,"$1").trim();
const distinct=values=>new Set(values.map(normalize)).size===values.length;
function stable(x) {
  if (Array.isArray(x)) return x.map(stable);
  if (object(x)) return Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));
  return x;
}
const digest=x=>createHash("sha256").update(JSON.stringify(stable(x))).digest("base64url").slice(0,22);

function validDiagram(v) {
  if (!object(v) || v.format!=="diagram-v1" || !positive(v.width) || !positive(v.height) ||
      !Array.isArray(v.primitives) || !v.primitives.length) return false;
  const inside=(x,y)=>Number.isFinite(x) && Number.isFinite(y) && x>=0 && x<=v.width && y>=0 && y<=v.height;
  const color=s=>typeof s==="string" && /^(?:#[\da-f]{6}(?:[\da-f]{2})?|white|black|red|green|blue|yellow|gray|cyan|magenta|transparent)$/iu.test(s);
  return v.primitives.every(p=>{
    if (!object(p) || ("width" in p && !positive(p.width)) ||
        ("fill" in p && !color(p.fill)) || ("stroke" in p && !color(p.stroke))) return false;
    switch (p.type) {
      case "text": return inside(p.x,p.y) && present(p.value) && (!("size" in p) || positive(p.size));
      case "rect": return inside(p.x,p.y) && positive(p.w) && positive(p.h) && inside(p.x+p.w,p.y+p.h);
      case "circle": {
        const x=p.cx??p.x, y=p.cy??p.y;
        return inside(x,y) && positive(p.r) && inside(x-p.r,y-p.r) && inside(x+p.r,y+p.r);
      }
      case "line": return inside(p.x1,p.y1) && inside(p.x2,p.y2) && (p.x1!==p.x2 || p.y1!==p.y2);
      case "polygon": {
        const pts=p.points;
        if (!Array.isArray(pts) || pts.length<3 ||
            !pts.every(pair=>Array.isArray(pair) && pair.length===2 && inside(...pair))) return false;
        const vertices=new Set(pts.map(pair=>pair.join(",")));
        if (vertices.size!==pts.length) return false;
        return pts.reduce((area,[x,y],i)=>{
          const [u,v]=pts[(i+1)%pts.length];
          return area+x*v-y*u;
        },0)!==0;
      }
      default: return false;
    }
  });
}

function validSpeech(s,options) {
  const segments=list=>Array.isArray(list) && list.length>0 &&
    list.every(p=>object(p) && ["vi-VN","en-US"].includes(p.lang) && present(p.text));
  if (!object(s) || !segments(s.segments) || typeof s.readOptions!=="boolean") return false;
  const mapping=(labels,test)=>object(labels) && Object.keys(labels).length===options.length &&
    options.every(o=>Object.hasOwn(labels,o) && test(labels[o]));
  if ("optionSegments" in s && !mapping(s.optionSegments,segments)) return false;
  if ("optionLabels" in s && (!mapping(s.optionLabels,present) || !distinct(Object.values(s.optionLabels)))) return false;
  if ("fallbackText" in s && !present(s.fallbackText)) return false;
  if (!("mode" in s)) return true;
  const heard=s.segments.filter(t=>t.lang==="en-US").map(t=>t.text).join(" ");
  return s.mode==="listen-picture" && !s.readOptions && present(heard) && !!s.optionLabels &&
    present(s.fallbackText) && prompt(s.fallbackText).includes(prompt(heard));
}

// Distractor shuffles or a different ID must not turn one question into two.
// A diagram and the actual spoken clue matter; routine TTS narration doesn't.
function identity(q) {
  const spoken=q.speech?.mode ? q.speech.segments.filter(s=>s.lang==="en-US").map(s=>s.text).join(" ") : "";
  return [prompt(q.context??""),prompt(spoken||q.text),stable(q.visual??null)];
}

function checkQuestion(q,subject,fail,legacy) {
  if (!object(q)) {fail("schema.object");return false;}
  if (q.subject!==subject) fail("schema.subject");
  if (!Number.isSafeInteger(q.id) || q.id<=0) fail("schema.id");
  if (!("semester" in q)) legacy("schema.semester");
  else if (![1,2].includes(q.semester)) fail("schema.semester");
  for (const f of ["text","topic","topicName","explanation"]) if (!present(q[f])) fail("schema."+f);
  if ("context" in q && !present(q.context)) fail("schema.context");
  if (!["mental","paper"].includes(q.effort)) fail("schema.effort");
  if (!Number.isInteger(q.correct) || q.correct<0 || q.correct>3) fail("answer.index");
  if (!Array.isArray(q.options) || q.options.length!==4 || !q.options.every(present)) {
    fail("answer.options");
    return false;
  }
  if (!distinct(q.options)) fail("answer.distinct");
  if ("visual" in q && !validDiagram(q.visual)) {fail("visual.invalid");return false;}
  if ("speech" in q && !validSpeech(q.speech,q.options)) {fail("speech.invalid");return false;}
  if ("image" in q || "audio" in q || "imageUrl" in q || "audioUrl" in q) fail("unsupported.media");
  if (!present(q.text) || !present(q.explanation) || ("context" in q && !present(q.context))) return false;
  if (normalize(q.text)===normalize(q.explanation)) fail("explanation.repeats-prompt");
  if (/^(?:[.?!\s]+|todo|tbd|fixme|n\/a)$/iu.test(q.explanation.trim())) fail("explanation.placeholder");
  return true;
}

// Numbers are collapsed only for finding review pairs.
// Bound candidate lookups even for long runs of clones; return the closest
// earlier item, not every possible pair. Exact matching above is exhaustive.
function findSimilar(items) {
  const signatures=new Map(), groups=new Map(), candidates=[];
  for (const {key,ref} of items) {
    const text=(key[0]+" "+key[1]).trim();
    const words=text.replace(/\d+(?:[.,]\d+)?/gu,"#").match(/[\p{L}\p{M}]+|#|[+×÷−*/-]/gu)??[];
    if (words.length<3) continue;
    const signature=words.join(" ");
    const prior=signatures.get(signature);
    if (prior) {
      candidates.push({...ref,other:prior,reason:"same pattern"});
      continue;
    }
    signatures.set(signature,ref);
    if (words.length<7) continue;
    const grams=new Set(words.slice(1).map((word,i)=>words[i]+" "+word));
    // Smallest inverted lists favour rare phrases over "how many".
    const buckets=[...grams].map(x=>groups.get(x)).filter(Boolean).sort((a,b)=>a.length-b.length).slice(0,5);
    let best=null,score=0.74;
    for (const other of new Set(buckets.flat())) {
      if (Math.abs(other.grams.size-grams.size)>grams.size/2) continue;
      let overlap=0;
      for (const g of grams) if (other.grams.has(g)) overlap++;
      const dice=2*overlap/(grams.size+other.grams.size);
      if (dice>=score) {best=other.ref;score=dice;}
    }
    if (best) candidates.push({...ref,other:best,reason:"word pairs",score:Number(score.toFixed(3))});
    const entry={ref,grams};
    for (const g of grams) {
      if (!groups.has(g)) groups.set(g,[]);
      const list=groups.get(g);
      if (list.length===24) list.shift();
      list.push(entry);
    }
  }
  return candidates;
}

export function verifyBanks({dir=directory,incremental=false}={}) {
  const errors=[],debt=[],banks=[],items=[],ids=new Map(),prompts=new Map(),grades={};
  const math={questions:0,derived:0,equations:0,manual:[]};
  const files=new Set(readdirSync(dir).filter(name=>name.toLowerCase().endsWith(".json")));
  const report={mode:incremental?"incremental":"strict",baseline:baseline.commit,
    files:files.size,total:0,target:30000,grades,banks,math,errors,debt};
  for (let grade=1;grade<=5;grade++) {
    const group=grades[grade]={total:0,levels:{},subjects:[0,0,0,0]};
    for (const level of levels) for (let subject=0;subject<4;subject++) {
      const file=grade+"_"+subject+"_"+level+".json";
      if (!files.delete(file)) {errors.push({file,code:"file.missing"});continue;}
      let data,bytes;
      try {
        const raw=readFileSync(join(dir,file));
        bytes=raw.length;
        if (bytes>2097152) {errors.push({file,code:"file.too-large",bytes});continue;}
        data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
      } catch (e) {
        errors.push({file,code:"file.invalid",detail:e.message});continue;
      }
      if (!object(data) || data.schemaVersion!==1 || data.grade!==grade || data.level!==level ||
          data.subject!==subject || !Array.isArray(data.questions)) {
        errors.push({file,code:"bank.metadata"});continue;
      }
      const size=data.questions.length;
      const min=incremental ? (grade===3 && subject===0 ? 100 : 50) : 500;
      if (size<min || size>500) errors.push({file,code:"bank.size",size,min,max:500});
      const stats={file,grade,subject,level,size,remaining:500-size,bytes,
        topics:Object.create(null),effort:Object.create(null),semester:Object.create(null),
        answers:[0,0,0,0],diagrams:0,speech:0,listening:0,derived:0};
      banks.push(stats);
      group.total+=size;
      group.levels[level]=(group.levels[level]??0)+size;
      group.subjects[subject]+=size;
      report.total+=size;
      for (const [index,q] of data.questions.entries()) {
        const ref={file,index,id:q?.id};
        const fail=(code,detail)=>errors.push({...ref,code,detail});
        // Only byte-equivalent canonical question data from the original
        // starter set may be tracked as debt; edits lose the exemption.
        const legacy=(code,other)=>{
          const hash=digest([code,file,q,other?.hash]);
          const known=recorded.has(hash);
          const issue={...ref,code,other:other?.ref,hash,known};
          (known && incremental ? debt : errors).push(issue);
        };
        if (Number.isSafeInteger(q?.id)) {
          if (ids.has(q.id)) fail("id.duplicate",ids.get(q.id));
          else ids.set(q.id,ref);
        }
        if (!checkQuestion(q,subject,fail,legacy)) continue;
        const key=identity(q), fingerprint=JSON.stringify(key);
        if (prompts.has(fingerprint)) legacy("prompt.duplicate",prompts.get(fingerprint));
        else {
          prompts.set(fingerprint,{ref,hash:digest([file,q])});
          items.push({ref,key});
        }
        if (typeof q.topic==="string") count(stats.topics,q.topic);
        if (typeof q.effort==="string") count(stats.effort,q.effort);
        if ([1,2].includes(q.semester)) count(stats.semester,q.semester);
        if (Number.isInteger(q.correct) && q.correct>=0 && q.correct<=3) stats.answers[q.correct]++;
        if (q.visual) stats.diagrams++;
        if (q.speech) stats.speech++;
        if (q.speech?.mode) stats.listening++;
        if (subject===0 || subject===2) {
          math.questions++;
          const result=checkMath(q,fail);
          math.equations+=result.checked;
          if (result.derived) {stats.derived++;math.derived++;}
          else math.manual.push(ref);
        }
      }
      if (stats.answers.some(n=>Math.abs(n-size/4)>(incremental ? Math.max(2,size*0.05) : 5))) {
        errors.push({file,code:"distribution.answers",answers:stats.answers});
      }
      if (Object.keys(stats.topics).length<2) errors.push({file,code:"distribution.single-topic"});
    }
  }
  for (const file of [...files].sort()) errors.push({file,code:"file.unexpected"});
  report.near=findSimilar(items);
  report.remaining=report.target-report.total;
  report.exactCounts=report.files===60 && banks.length===60 && banks.every(b=>b.size===500);
  report.automatedChecksPassed=errors.length===0;
  report.manualReviewRequired=true;
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const args=process.argv.slice(2);
  if (args.some(s=>!["--json","--incremental"].includes(s))) {
    throw new Error("Usage: node verify-banks.mjs [--incremental] [--json]");
  }
  const r=verifyBanks({incremental:args.includes("--incremental")});
  if (args.includes("--json")) console.log(JSON.stringify(r,null,2));
  else {
    console.log(r.mode+": "+r.files+"/60 files, "+r.total+"/"+r.target+" questions, "+
      r.errors.length+" errors, "+r.debt.length+" starter issues deferred");
    console.log("Grade totals:",Object.values(r.grades).map(g=>g.total).join(", "));
    console.log("Math: "+r.math.derived+"/"+r.math.questions+" keys derived, "+r.math.equations+
      " explanation equations checked. Similarity review: "+r.near.length+" candidates.");
    for (const label of ["errors","debt"]) {
      const counts={};
      for (const issue of r[label]) count(counts,issue.code);
      console.log(label,counts);
    }
    if (r.errors.length) console.error(r.errors.slice(0,3));
    console.log("Use --json for all findings. Editorial and device review still required.");
  }
  if (!r.automatedChecksPassed) process.exitCode=1;
}
