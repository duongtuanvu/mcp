import {test} from "node:test";
import assert from "node:assert/strict";
import {StudyTvRoom, default as worker} from "../src/index.mjs";
import {CONTROL_HTML, CONTROL_JS} from "../src/control-page.mjs";
import {Script} from "node:vm";

function mockContext(){
  const answers=new Map(),questions=new Map();
  const kv=new Map();
  const sql={
    exec(query,...binds){
      const q=query.trim();
      if(q.startsWith("CREATE TABLE")||q.startsWith("CREATE INDEX"))return {toArray(){return []}};
      if(q.startsWith("INSERT OR IGNORE INTO quiz_question_events")){
        const [id,subject,asked_at,received_at,correct]=binds;
        if(!questions.has(id))questions.set(id,{id,subject,asked_at,received_at,answered:q.includes("VALUES (?,?,?,?,1,?)")?1:0,is_correct:correct||0});
        return {toArray(){return []}};
      }
      if(q.startsWith("UPDATE quiz_question_events")){
        const [is_correct,id]=binds;
        const existing=questions.get(id);
        if(existing&&!existing.answered){existing.answered=1;existing.is_correct=is_correct;}
        return {toArray(){return []}};
      }
      if(q.startsWith("SELECT subject,COUNT(*)")){
        const totals=new Map();
        for(const question of questions.values()){
          const t=totals.get(question.subject)||{subject:question.subject,asked:0,correct:0};
          t.asked++;t.correct+=question.is_correct===1?1:0;totals.set(question.subject,t);
        }
        return {toArray(){return [...totals.values()]}};
      }
      if(q.startsWith("INSERT OR IGNORE")){
        const [id,question,answer,correct_answer,is_correct,response_ms,asked_at,received_at]=binds;
        if(!answers.has(id))answers.set(id,{id,question,answer,correct_answer,is_correct,response_ms,asked_at,received_at});
        return {toArray(){return []}};
      }
      if(q.startsWith("DELETE FROM quiz_answers")||q.startsWith("DELETE FROM quiz_question_events"))return {toArray(){return []}};
      const filtering=q.includes("LIKE ?");
      let rows=Array.from(answers.values());
      if(filtering){
        const needle=String(binds[0]).slice(1,-1).replace(/\\([\\%_])/g,"$1").toLowerCase();
        rows=rows.filter(a=>[a.question,a.answer,a.correct_answer].some(s=>s.toLowerCase().includes(needle)));
      }
      rows.sort((a,b)=>b.asked_at-a.asked_at||b.id.localeCompare(a.id));
      if(q.startsWith("SELECT COUNT(*)"))return {toArray(){return [{total:rows.length}]}};
      if(q.startsWith("SELECT question")){
        const [pageSize,offset]=binds.slice(-2);
        return {toArray(){return rows.slice(offset,offset+pageSize).map(a=>({
          question:a.question,answer:a.answer,correctAnswer:a.correct_answer,isCorrect:a.is_correct,
          responseMs:a.response_ms,askedAt:a.asked_at
        }))}};
      }
      throw Error("SQL not mocked: "+q);
    }
  };
  return {storage:{sql,get:async k=>kv.get(k),put:async(k,v)=>kv.set(k,v)},getWebSockets(){return [];}};
}
test("browser QR scanner script compiles and uses in-page permission flow",()=>{
  assert.doesNotThrow(()=>new Script(CONTROL_JS));
  assert.match(CONTROL_JS,/getUserMedia/);
  assert.match(CONTROL_JS,/auth\/tv-pair\/approve/);
  assert.match(CONTROL_HTML,/id="pair-overlay" hidden/);
});
test("scanner decodes the exact TV URL and approves without manual camera confirmation",()=>{
 const match=CONTROL_JS.match(/function parsePairCode\(input\)\{([\s\S]*?)\n\}/);
 assert.ok(match,"QR parsing function must exist");
 const decode=new Function("input",match[1]);
 const code="0123456789abcdef0123456789abcdef";
 assert.equal(decode("https://study.linhsumi.io.vn/?pair="+code),code);
 assert.equal(decode("STUDYTV:"+code),code);
 assert.equal(decode(code),code);
 assert.equal(decode("https://wrong.example/?pair="+code),"");
 assert.equal(decode("https://study.linhsumi.io.vn/?pair=wrong"),"");
 assert.match(CONTROL_JS,/requestAnimationFrame\(scanFrame\)/);
 assert.match(CONTROL_JS,/approvePair\(code\)/);
 assert.match(CONTROL_HTML,/id="pair-scanner"[^>]*hidden/);
 assert.doesNotMatch(CONTROL_JS,/window\.confirm\(/);
});
test("fixed page with a contained scroll table, Search and pagination",()=>{
  assert.match(CONTROL_HTML,/html,body\{[^}]*overflow:hidden/);
  assert.match(CONTROL_HTML,/\.scroller\{[^}]*overflow:auto/);
  assert.match(CONTROL_HTML,/id="search"/);
  assert.match(CONTROL_HTML,/id="prev"/);
  assert.match(CONTROL_HTML,/id="next"/);
  assert.match(CONTROL_HTML,/id="size"/);
  assert.match(CONTROL_HTML,/Thời gian hệ thống của câu hỏi/);
  assert.match(CONTROL_JS,/history\?page=/);
  assert.match(CONTROL_JS,/encodeURIComponent\(search\)/);
  assert.match(CONTROL_JS,/replaceChildren/);
  assert.doesNotMatch(CONTROL_HTML,/display-name|Tên hiển thị/);
  assert.doesNotMatch(CONTROL_JS,/\.user\.name/);
  assert.match(CONTROL_JS,/result\.user\.username/);
  assert.match(CONTROL_HTML,/id="countdown"/);
  assert.match(CONTROL_HTML,/id="toggle-controls"/);
  assert.match(CONTROL_HTML,/id="control-backdrop"/);
  assert.match(CONTROL_HTML,/control-backdrop\[hidden\]\{display:none\}/);
  assert.match(CONTROL_HTML,/input,select\{font-size:16px/);
  assert.match(CONTROL_HTML,/\.pager-ctrl select\{[^}]*font-size:16px/);
  assert.match(CONTROL_JS,/id\("control-backdrop"\)\.hidden=!open/);
  assert.match(CONTROL_JS,/id\("control-backdrop"\)\.addEventListener\("click"/);
  assert.doesNotMatch(CONTROL_JS,/id\("minutes"\)\.focus\(\)/);
  assert.match(CONTROL_HTML,/id="control-panel" hidden/);
  assert.match(CONTROL_HTML,/id="stats-grid"/);
  assert.match(CONTROL_JS,/async function loadStats/);
  assert.match(CONTROL_JS,/setControlsOpen/);
  // Floating bubble opens a menu, not the configuration form directly.
  assert.match(CONTROL_HTML,/id="menu-settings"/);
  assert.match(CONTROL_HTML,/id="menu-update"[^>]*disabled/);
  assert.match(CONTROL_HTML,/id="menu-history"/);
  assert.match(CONTROL_HTML,/id="settings-pane" hidden/);
  assert.match(CONTROL_HTML,/id="history-section" hidden/);
  assert.match(CONTROL_JS,/id\("menu-settings"\)\.addEventListener\("click",showSettings\)/);
  assert.match(CONTROL_JS,/id\("menu-history"\)\.addEventListener\("click",showHistory\)/);
  assert.match(CONTROL_JS,/id\("history-back"\)\.addEventListener\("click",showOverview\)/);
  assert.match(CONTROL_JS,/id\("control-backdrop"\)\.addEventListener\("click"/);
  assert.doesNotMatch(CONTROL_JS,/id\("menu-update"\)\.addEventListener/);
  assert.match(CONTROL_HTML,/id="menu-pair"/);
  assert.doesNotMatch(CONTROL_HTML,/id="pair-camera"/);
  assert.doesNotMatch(CONTROL_JS,/id\\("pair-camera"\\)/);
  assert.ok(CONTROL_JS.slice(CONTROL_JS.indexOf("function openPair()"),CONTROL_JS.indexOf("async function approvePair")).includes("startPairCamera()"));
  assert.ok(CONTROL_JS.includes('id("menu-pair").addEventListener("click",openPair)'));
  assert.ok(CONTROL_JS.includes('id("qr-shortcut").addEventListener("click"'));
  assert.match(CONTROL_HTML,/id="pair-code"/);
  assert.match(CONTROL_HTML,/id="pair-overlay" hidden/);
  assert.match(CONTROL_HTML,/src="\/jsqr.js"/);
  assert.match(CONTROL_JS,/getUserMedia/);
  assert.match(CONTROL_JS,/auth\/tv-pair\/approve/);
  assert.match(CONTROL_JS,/stopPairCamera/);


  assert.match(CONTROL_JS,/ack\.id===pendingCommand\.id/);
  assert.match(CONTROL_JS,/s\.watching/);
  assert.match(CONTROL_JS,/setInterval\(drawCountdown,1000\)/);
  assert.ok(CONTROL_HTML.includes('id="watch-reason"'));
  assert.ok(CONTROL_JS.includes('s.watchReason'));
  assert.ok(CONTROL_JS.includes('Tạm dừng: '));
  assert.ok(CONTROL_JS.includes('loadStatus();},5000'));

});
test("public dashboard assets never contain admin secrets; API still requires auth",async()=>{
  const env={STUDYTV_ADMIN_TOKEN:"admin-long-test-secret-key-00000000",
    STUDYTV_DEVICE_TOKEN:"device-long-test-secret-key-000000",
    STUDYTV_ROOM:{idFromName:()=>1,get:()=>({fetch:async()=>new Response("{}")})}};
  let response=await worker.fetch(new Request("https://study.example/"),env);
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/text\/html/);
  assert.match(response.headers.get("content-security-policy"),/script-src 'self'/);
  const html=await response.text();
  assert.ok(!html.includes(env.STUDYTV_ADMIN_TOKEN));
  response=await worker.fetch(new Request("https://study.example/jsqr.js"),env);
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/javascript/);
  assert.match(await response.text(),/webpackUniversalModuleDefinition/);
  response=await worker.fetch(new Request("https://study.example/control.js"),env);
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/javascript/);
  assert.ok(!(await response.text()).includes(env.STUDYTV_ADMIN_TOKEN));
  response=await worker.fetch(new Request("https://study.example/api/history"),env);
  assert.equal(response.status,401);
});
test("SQLite history: answer insertion, deduplication, latest-first pagination, search, page size",()=>{
  const room=new StudyTvRoom(mockContext(),{});
  const now=Date.now();
  for(let i=0;i<55;i++) {
    assert.equal(room.saveAnswer({type:"answer",id:"aaaaaaaa-bbbb-4ccc-8ddd-"+String(i).padStart(12,"0"),
      question:"Bài số "+i,answer:i%2===0?"Sai":"Đúng",correctAnswer:"Đúng",
      isCorrect:i%2===1,responseMs:500+i,askedAt:now+i}),true);
  }
  // Duplicate id must not create a new record.
  room.saveAnswer({id:"aaaaaaaa-bbbb-4ccc-8ddd-000000000054",question:"Duplicate",
    answer:"Wrong",correctAnswer:"Right",isCorrect:false,responseMs:10,askedAt:now});
  let p=room.historyPage({page:"1",pageSize:"20"});
  assert.equal(p.total,55);
  assert.equal(p.pages,3);
  assert.equal(p.items.length,20);
  assert.equal(p.items[0].question,"Bài số 54");
  assert.equal(p.items[0].isCorrect,false);
  p=room.historyPage({page:"3",pageSize:"20"});
  assert.equal(p.items.length,15);
  assert.equal(p.items[0].question,"Bài số 14");
  p=room.historyPage({page:"2",pageSize:"10",search:"Bài số 5"});
  assert.equal(p.total,6);
  assert.equal(p.page,1);
  assert.equal(p.items.length,6);
  assert.equal(p.items[0].question,"Bài số 54");
  p=room.historyPage({page:"9999",pageSize:"100",search:"không có"});
  assert.equal(p.total,0);
  assert.equal(p.pageSize,20);
  assert.equal(p.pages,1);
  assert.deepEqual(p.items,[]);
});
test("malformed telemetry rejected",()=>{
  const room=new StudyTvRoom(mockContext(),{});
  assert.equal(room.saveAnswer({id:"hi",question:"x",answer:"1",correctAnswer:"2",isCorrect:true,responseMs:100,askedAt:Date.now()}),false);
  assert.equal(room.saveAnswer({id:"aaaaaaaa-bbbb-4ccc-8ddd-000000000000",question:"question",
    answer:"A",correctAnswer:"B",isCorrect:"true",responseMs:-1,askedAt:Date.now()}),false);
});

test("subject accuracy tracks asked, unanswered and answered questions without duplicates",()=>{
 const room=new StudyTvRoom(mockContext(),{});
 const t=Date.now();
 const q1="aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
 const q2="aaaaaaaa-bbbb-4ccc-8ddd-000000000002";
 const q3="aaaaaaaa-bbbb-4ccc-8ddd-000000000003";
 assert.equal(room.saveQuestionAsked({id:q1,subject:0,askedAt:t}),true);
 assert.equal(room.saveQuestionAsked({id:q1,subject:0,askedAt:t}),true);
 assert.equal(room.saveQuestionAsked({id:q2,subject:0,askedAt:t}),true);
 assert.equal(room.saveQuestionAsked({id:q3,subject:3,askedAt:t}),true);
 const base={question:"2 + 2 = ?",answer:"4",correctAnswer:"4",responseMs:100,askedAt:t,subject:0,questionId:q1,isCorrect:true};
 assert.equal(room.saveAnswer({...base,id:"aaaaaaaa-bbbb-4ccc-8ddd-000000000011"}),true);
 assert.equal(room.saveAnswer({...base,id:"aaaaaaaa-bbbb-4ccc-8ddd-000000000012",isCorrect:false}),true);
 const totals=room.subjectStats();
 assert.deepEqual(totals.items.map(v=>[v.correct,v.asked]),[[1,2],[0,0],[0,0],[0,1]]);
 assert.equal(totals.totalCorrect,1);
 assert.equal(totals.totalAsked,3);
 assert.equal(room.saveQuestionAsked({id:q1,subject:4,askedAt:t}),false);
 assert.equal(room.saveQuestionAsked({id:"bad",subject:0,askedAt:t}),false);
});

test("subject stats support an answered event before the asked event",()=>{
 const room=new StudyTvRoom(mockContext(),{}),t=Date.now();
 const questionId="aaaaaaaa-bbbb-4ccc-8ddd-000000000021";
 assert.equal(room.saveAnswer({id:"aaaaaaaa-bbbb-4ccc-8ddd-000000000022",questionId,subject:1,
  question:"Hello",answer:"Hello",correctAnswer:"Hello",isCorrect:true,responseMs:200,askedAt:t}),true);
 assert.equal(room.saveQuestionAsked({id:questionId,subject:1,askedAt:t}),true);
 assert.equal(room.subjectStats().items[1].asked,1);
 assert.equal(room.subjectStats().items[1].correct,1);
});
