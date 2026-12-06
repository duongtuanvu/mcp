import {generatePriorityPreviewBank} from '../scripts/curriculum-generator.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {BANK_VERSION} from '../src/game/rules.mjs';
let Miniflare,build;
try{({Miniflare}=await import('miniflare'));({build}=await import('esbuild'));}catch{}
test('Classrooms: owner isolation, consent, server scoring, idempotent submissions, revocation and cascade',{skip:!Miniflare||!build,timeout:120000},async()=>{
 const bundle=await build({entryPoints:[fileURLToPath(new URL('../worker/index.ts',import.meta.url))],bundle:true,format:'esm',target:'es2022',write:false,logLevel:'silent'});
 const bank=generatePriorityPreviewBank(3,'medium',0);
 const questions=bank.questions.map((q,i)=>({...q,text:'Fixture question '+i,options:['A','B','C','D'],correct:0,visual:{format:'diagram-v1',width:100,height:80,primitives:[{type:'line',x1:10,y1:10,x2:90,y2:70,stroke:'#24374b',width:2}]}}));
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-10-01',d1Databases:{DB:'classes-test'},bindings:{AUTH_PEPPER:'p'.repeat(64)},serviceBindings:{ASSETS:async()=>new Response(JSON.stringify({...bank,version:BANK_VERSION,questions}),{headers:{'Content-Type':'application/json'}})}});
 const cookies={};
 const call=async(actor,path,method='GET',body)=>{
  const response=await mf.dispatchFetch('https://game.test/api/'+path,{method,headers:{Origin:'https://game.test',...(cookies[actor]?{Cookie:cookies[actor]}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const cookie=response.headers.get('set-cookie');if(cookie)cookies[actor]=cookie.split(';')[0];return {status:response.status,data:await response.json()};
 };
 try{
  const db=await mf.getD1Database('DB');
  for(const f of ['0001_init.sql','0002_profiles_modes_state.sql','0003_contact.sql','0004_classrooms.sql']){
   const sql=(await fs.readFile(new URL('../migrations/'+f,import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n').split(';').map(s=>s.trim()).filter(Boolean);
   for(const stmt of sql)await db.prepare(stmt).run();
  }
  assert.equal((await call('anon','classrooms')).status,401);
  for(const actor of ['teacher','parent','other'])assert.equal((await call(actor,'auth/register','POST',{email:actor+'@example.test',password:'Monster-Math-2026!'})).status,201);
  const p=await call('parent','profiles','POST',{name:'Fixture',grade:3,difficulty:'medium',subject:0});
  assert.equal(p.status,201);const profileId=p.data.profile.id;
  const created=await call('teacher','classrooms','POST',{title:'Fixture class',grade:3,consent:true});
  assert.equal(created.status,201);const id=created.data.id,code=created.data.inviteCode,base='classrooms/'+id;
  assert.match(code,/^[a-f0-9]{32}$/);
  assert.equal((await call('other',base)).status,404);
  assert.equal((await call('other','classrooms/join','POST',{code,profileId,alias:'Fixture',consent:true})).status,404);
  assert.equal((await call('parent','classrooms/join','POST',{code,profileId,alias:'Star',consent:false})).status,400);
  assert.equal((await call('parent','classrooms/join','POST',{code,profileId,alias:'Star',consent:true})).status,201);
  assert.equal((await call('parent','classrooms/join','POST',{code,profileId,alias:'Star',consent:true})).status,200);
  assert.equal((await call('parent',base)).status,404);
  const detail=await call('teacher',base);assert.equal(detail.data.members.length,1);assert.equal(detail.data.members[0].alias,'Star');assert.ok(!('profile_id' in detail.data.members[0]));
  const spec={title:'Practice',subject:0,level:'medium',count:5,dueAt:Date.now()+86400000};
  assert.equal((await call('parent',base+'/assignments','POST',spec)).status,404);
  const a=await call('teacher',base+'/assignments','POST',spec);assert.equal(a.status,201);
  const work=base+'/work/'+a.data.id,report=base+'/assignments/'+a.data.id+'/report';
  assert.equal((await call('other',work+'?profileId='+profileId)).status,404);
  assert.equal((await call('parent',report)).status,404);
  const w=await call('parent',work+'?profileId='+profileId);assert.equal(w.status,200);assert.equal(w.data.questions.length,5);assert.ok(w.data.questions.every(q=>!('correct' in q)&&q.visual?.format==='diagram-v1'));
  const answers=w.data.questions.map(q=>q.options.indexOf('A'));
  assert.equal((await call('parent',work,'POST',{profileId,answers:[0],correct:5})).status,400);
  const scored=await call('parent',work,'POST',{profileId,answers,correct:0});assert.equal(scored.status,200);assert.equal(scored.data.submission.correct,5);
  const repeat=await call('parent',work,'POST',{profileId,answers:answers.map(x=>(x+1)%4)});assert.deepEqual(repeat.data.submission,scored.data.submission);
  const result=await call('teacher',report);assert.equal(result.data.rows[0].correct,5);
  await call('teacher',base+'/invite','POST',{disable:true});
  assert.equal((await call('parent','classrooms/join','POST',{code,profileId,alias:'Star',consent:true})).status,404);
  assert.equal((await call('parent',base+'/leave','POST',{profileId})).status,200);
  assert.equal((await call('teacher',report)).data.rows.length,0);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM classroom_submissions').first()).n,0);
  assert.equal((await call('teacher',base,'DELETE',{})).status,200);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM classroom_assignments').first()).n,0);
 }finally{await mf.dispose();}
});
