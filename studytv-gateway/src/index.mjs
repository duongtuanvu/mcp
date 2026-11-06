import { generateGradeBank } from "./question-generator.mjs";
import { CONTROL_HTML, CONTROL_JS } from "./control-page.mjs";
import { JSQR_SOURCE } from "./jsqr-vendor.mjs";
import { StudyTvAccounts } from "./accounts.mjs";
export { StudyTvAccounts } from "./accounts.mjs";

const PAGE_HEADERS = {
  "content-security-policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-frame-options":"DENY",
  "referrer-policy":"no-referrer",
  "x-content-type-options":"nosniff",
  "cache-control":"no-store",
};
const JSON_HEADERS = {
  "content-type":"application/json; charset=utf-8",
  "cache-control":"no-store",
  "x-content-type-options":"nosniff",
};
function respond(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});
}
function safeEqual(a,b) {
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length||a.length>512)return false;
  let difference=0;
  for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);
  return difference===0;
}
function tokenOf(request) {
  const header=request.headers.get("Authorization")||"";
  return header.startsWith("Bearer ")?header.slice(7):"";
}
async function smallBody(request) {
  const reader=request.body?.getReader();
  if(!reader)return {};
  let total=0, chunks=[];
  while(true) {
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>2048){await reader.cancel();throw Error("BODY_TOO_LARGE");}
    chunks.push(value);
  }
  const bytes=new Uint8Array(total);let pos=0;
  for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.byteLength;}
  return total?JSON.parse(new TextDecoder().decode(bytes)):{};
}

const SESSION_PATHS=new Set(["/api/auth/login","/api/auth/register","/api/auth/pair/claim",
  "/api/auth/me","/api/auth/logout","/api/auth/pair/create",
  "/api/auth/tv-pair/start","/api/auth/tv-pair/poll","/api/auth/tv-pair/approve"]);
async function accountsRequest(registry,path,payload) {
  return registry.fetch(new Request("https://accounts"+path,{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify(payload)
  }));
}
async function identifySession(registry,token) {
  if(!token||token.length!==64)return null;
  const result=await accountsRequest(registry,"/session",{token});
  if(!result.ok)return null;
  return (await result.json()).user;
}
export default {
  async fetch(request,env) {
    if(!env.STUDYTV_ADMIN_TOKEN || !env.STUDYTV_DEVICE_TOKEN)
      return respond({error:"Gateway secrets not configured"},503);
    const url=new URL(request.url);
    if(request.method==="GET"&&(url.pathname==="/"||url.pathname==="/control")){
      return new Response(CONTROL_HTML,{headers:{...PAGE_HEADERS,"content-type":"text/html; charset=utf-8"}});
    }
    if(request.method==="GET"&&url.pathname==="/jsqr.js"){
      return new Response(JSQR_SOURCE,{headers:{...PAGE_HEADERS,"content-type":"application/javascript; charset=utf-8"}});
    }
    if(request.method==="GET"&&url.pathname==="/control.js"){
      return new Response(CONTROL_JS,{headers:{...PAGE_HEADERS,"content-type":"application/javascript; charset=utf-8"}});
    }
    if(request.url.length>1300)return respond({error:"Request URL too long"},414);
    const auth=tokenOf(request);
    const legacyAdmin=safeEqual(auth,env.STUDYTV_ADMIN_TOKEN);
    const registry=env.STUDYTV_ACCOUNTS?.get(
      env.STUDYTV_ACCOUNTS.idFromName("studytv-account-registry")
    );
    if(url.pathname==="/ws/tv") {
      if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")
        return respond({error:"WebSocket required"},426);
      let roomName="primary-tv";
      if(!safeEqual(auth,env.STUDYTV_DEVICE_TOKEN)){
        if(!registry)return respond({error:"User account service unavailable"},503);
        const deviceResponse=await accountsRequest(registry,"/device",{token:auth});
        if(!deviceResponse.ok)return respond({error:"Unauthorized"},401);
        const device=await deviceResponse.json();
        roomName="user:"+device.user.id;
      }
      const room=env.STUDYTV_ROOM.get(env.STUDYTV_ROOM.idFromName(roomName));
      return room.fetch(new Request("https://room/internal/ws",{headers:{"Upgrade":"websocket"}}));
    }
    if(url.pathname==="/api/auth/device/logout"){
      if(request.method!=="POST")return respond({error:"Method not allowed"},405);
      if(!registry)return respond({error:"Account service unavailable"},503);
      return accountsRequest(registry,"/device/logout",{token:auth});
    }
    if(SESSION_PATHS.has(url.pathname)){
      if(!registry)return respond({error:"Account service unavailable"},503);
      if(request.method!=="POST"&&url.pathname!=="/api/auth/me")
        return respond({error:"Method not allowed"},405);
      let body={};
      if(request.method==="POST")try{body=await smallBody(request);}
      catch{return respond({error:"Invalid request body"},400);}
      if(url.pathname==="/api/auth/register"){
        // The client IP is supplied only by Cloudflare; ignore user-provided clientIp.
        return accountsRequest(registry,"/register",{...body,
          clientIp:request.headers.get("CF-Connecting-IP")||"unknown"});
      }
      if(url.pathname==="/api/auth/login")return accountsRequest(registry,"/login",body);
      if(url.pathname==="/api/auth/tv-pair/start")
        return accountsRequest(registry,"/tv-pair/start",{clientIp:request.headers.get("CF-Connecting-IP")||"unknown"});
      if(url.pathname==="/api/auth/tv-pair/poll")
        return accountsRequest(registry,"/tv-pair/poll",body);
      if(url.pathname==="/api/auth/pair/claim")return accountsRequest(registry,"/pair/claim",body);
      if(url.pathname==="/api/auth/tv-pair/start")
        return accountsRequest(registry,"/tv-pair/start",{
          clientIp:request.headers.get("CF-Connecting-IP")||"unknown"
        });
      if(url.pathname==="/api/auth/tv-pair/poll")
        return accountsRequest(registry,"/tv-pair/poll",body);
      const user=await identifySession(registry,auth);
      if(!user)return respond({error:"Unauthorized"},401);
      if(url.pathname==="/api/auth/me")return respond({user});
      if(url.pathname==="/api/auth/logout")return accountsRequest(registry,"/logout",{token:auth});
      if(url.pathname==="/api/auth/tv-pair/approve")
        return accountsRequest(registry,"/tv-pair/approve",{userId:user.id,code:body.code});
      if(url.pathname==="/api/auth/pair/create")
        return accountsRequest(registry,"/pair/create",{userId:user.id});
      if(url.pathname==="/api/auth/tv-pair/approve")
        return accountsRequest(registry,"/tv-pair/approve",{userId:user.id,code:body.code});
    }
    if(!url.pathname.startsWith("/api/"))return respond({error:"Not found"},404);
    let roomName="primary-tv";
    if(!legacyAdmin){
      if(!auth)return respond({error:"Unauthorized"},401);
      if(!registry)return respond({error:"Account service unavailable"},503);
      const user=await identifySession(registry,auth);
      if(!user)return respond({error:"Unauthorized"},401);
      roomName="user:"+user.id;
    }
    if(!["GET","POST"].includes(request.method))
      return respond({error:"Method not allowed"},405);
    let body={};
    if(request.method==="POST"){
      try{body=await smallBody(request);}
      catch(error){return respond({error:error.message==="BODY_TOO_LARGE"?"Body too large":"Invalid JSON"},400);}
    }
    const room=env.STUDYTV_ROOM.get(env.STUDYTV_ROOM.idFromName(roomName));
    try {
      return await room.fetch(new Request("https://room/internal/api",{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({method:request.method,path:url.pathname,
          query:Object.fromEntries(url.searchParams),body})
      }));
    }catch(error){
      return respond({error:"Gateway internal failure"},502);
    }
  }
};

export class StudyTvRoom {
  constructor(ctx,env) {
    this.ctx=ctx; this.env=env;
    this.messagesSinceClean=0;
    if(ctx.storage.sql) {
      ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS quiz_answers (
        id TEXT PRIMARY KEY,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        correct_answer TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        response_ms INTEGER NOT NULL,
        asked_at INTEGER NOT NULL,
        received_at INTEGER NOT NULL
      )`);
      ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS quiz_answers_time ON quiz_answers (asked_at DESC, id DESC)");
      ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS quiz_question_events (
        id TEXT PRIMARY KEY,
        subject INTEGER NOT NULL CHECK(subject BETWEEN 0 AND 3),
        asked_at INTEGER NOT NULL,
        received_at INTEGER NOT NULL,
        answered INTEGER NOT NULL DEFAULT 0,
        is_correct INTEGER NOT NULL DEFAULT 0
      )`);
      ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS quiz_questions_time ON quiz_question_events (asked_at DESC)");
    }
  }
  cleanupHistory(now){
    this.messagesSinceClean++;
    if(this.messagesSinceClean!==1&&this.messagesSinceClean<100)return;
    this.messagesSinceClean=0;
    this.ctx.storage.sql.exec("DELETE FROM quiz_answers WHERE received_at < ?",now-90*86400_000);
    this.ctx.storage.sql.exec(`DELETE FROM quiz_answers WHERE id IN (
      SELECT id FROM quiz_answers ORDER BY asked_at DESC, id DESC LIMIT -1 OFFSET 5000
    )`);
    this.ctx.storage.sql.exec("DELETE FROM quiz_question_events WHERE received_at < ?",now-90*86400_000);
    this.ctx.storage.sql.exec(`DELETE FROM quiz_question_events WHERE id IN (
      SELECT id FROM quiz_question_events ORDER BY asked_at DESC, id DESC LIMIT -1 OFFSET 5000
    )`);
  }
  saveQuestionAsked(data){
    if(!this.ctx.storage.sql)return false;
    const id=String(data.id||"");
    const subject=data.subject;
    const askedAt=Number(data.askedAt),now=Date.now();
    if(!/^[0-9a-f-]{30,45}$/i.test(id)||
      !Number.isInteger(subject)||subject<0||subject>3||
      !Number.isInteger(askedAt)||askedAt<now-7*86400_000||askedAt>now+86400_000)
      return false;
    this.ctx.storage.sql.exec(`INSERT OR IGNORE INTO quiz_question_events
      (id,subject,asked_at,received_at,answered,is_correct)
      VALUES (?,?,?,?,0,0)`,id,subject,askedAt,now);
    this.cleanupHistory(now);
    return true;
  }
  subjectStats(){
    const items=["Toán","Tiếng Anh","Toán tiếng Anh","Tiếng Việt"]
      .map((name,subject)=>({subject,name,correct:0,asked:0}));
    if(!this.ctx.storage.sql)return {items,totalCorrect:0,totalAsked:0};
    const rows=this.ctx.storage.sql.exec(`SELECT subject,COUNT(*) AS asked,
      SUM(CASE WHEN is_correct=1 THEN 1 ELSE 0 END) AS correct
      FROM quiz_question_events GROUP BY subject`).toArray();
    for(const row of rows){
      const subject=Number(row.subject);
      if(!Number.isInteger(subject)||subject<0||subject>3)continue;
      items[subject].asked=Number(row.asked)||0;
      items[subject].correct=Number(row.correct)||0;
    }
    return {items,totalCorrect:items.reduce((n,v)=>n+v.correct,0),
      totalAsked:items.reduce((n,v)=>n+v.asked,0)};
  }
  saveAnswer(data){
    if(!this.ctx.storage.sql)return false;
    const id=String(data.id||"");
    const question=String(data.question||"");
    const answer=String(data.answer||"");
    const correctAnswer=String(data.correctAnswer||"");
    const responseMs=Number(data.responseMs);
    const askedAt=Number(data.askedAt);
    const now=Date.now();
    if(!/^[0-9a-f-]{30,45}$/i.test(id) || !question || question.length>600 ||
       !answer || answer.length>250 || !correctAnswer || correctAnswer.length>250 ||
       !Number.isInteger(responseMs)||responseMs<0||responseMs>3600_000 ||
       !Number.isInteger(askedAt)||askedAt<now-7*86400_000||askedAt>now+86400_000 ||
       typeof data.isCorrect!=="boolean")return false;
    const hasTracking=data.questionId!==undefined||data.subject!==undefined;
    const questionId=hasTracking?String(data.questionId||""):"";
    const subject=data.subject;
    if(hasTracking&&(!/^[0-9a-f-]{30,45}$/i.test(questionId)||
       !Number.isInteger(subject)||subject<0||subject>3))return false;
    this.ctx.storage.sql.exec(`INSERT OR IGNORE INTO quiz_answers
      (id,question,answer,correct_answer,is_correct,response_ms,asked_at,received_at)
      VALUES (?,?,?,?,?,?,?,?)`,id,question,answer,correctAnswer,data.isCorrect?1:0,responseMs,askedAt,now);
    if(hasTracking){
      // Answer may arrive before its "asked" event after an offline replay.
      this.ctx.storage.sql.exec(`INSERT OR IGNORE INTO quiz_question_events
        (id,subject,asked_at,received_at,answered,is_correct)
        VALUES (?,?,?,?,1,?)`,questionId,subject,askedAt,now,data.isCorrect?1:0);
      // Never overwrite a previously recorded answer on duplicate delivery.
      this.ctx.storage.sql.exec(`UPDATE quiz_question_events
        SET answered=1,is_correct=? WHERE id=? AND answered=0`,
        data.isCorrect?1:0,questionId);
    }
    this.cleanupHistory(now);
    return true;
  }
  historyPage(query={}){
    if(!this.ctx.storage.sql)return {items:[],total:0,page:1,pageSize:20,pages:1};
    const pg=Math.max(1,Math.min(100000,Number.parseInt(query.page,10)||1));
    const ps=[10,20,50].includes(Number(query.pageSize))?Number(query.pageSize):20;
    const search=String(query.search||"").trim().slice(0,100);
    const like="%"+search.replace(/[\\%_]/g,x=>"\\"+x)+"%";
    const clause=search?" WHERE question LIKE ? ESCAPE '\\' OR answer LIKE ? ESCAPE '\\' OR correct_answer LIKE ? ESCAPE '\\'":"";
    const values=search?[like,like,like]:[];
    const counts=this.ctx.storage.sql.exec("SELECT COUNT(*) AS total FROM quiz_answers"+clause,...values).toArray();
    const total=Number(counts[0]?.total)||0;
    const pages=Math.max(1,Math.ceil(total/ps));
    const page=Math.min(pg,pages);
    const raw=this.ctx.storage.sql.exec(`SELECT question,answer,
       correct_answer AS correctAnswer,is_correct AS isCorrect,response_ms AS responseMs,
       asked_at AS askedAt FROM quiz_answers`+clause+
       " ORDER BY asked_at DESC,id DESC LIMIT ? OFFSET ?",...values,ps,(page-1)*ps).toArray();
    return {items:raw.map(x=>({...x,isCorrect:!!x.isCorrect})),total,page,pageSize:ps,pages};
  }
  sockets(){return this.ctx.getWebSockets();}
  currentSocket(){return this.sockets()[0]||null;}
  isOnline(){return this.sockets().length>0;}
  async fetch(request){
    const url=new URL(request.url);
    if(url.pathname==="/internal/ws"){
      if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")
        return respond({error:"Upgrade required"},426);
      // One TV per household; replace stale sockets.
      for(const old of this.sockets())try{old.close(1000,"Replaced connection");}catch{}
      const pair=new WebSocketPair();
      const [client,server]=Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({role:"tv"});
      const grade=await this.ctx.storage.get("selectedGrade")||3;
      server.send(JSON.stringify({type:"connected",selectedGrade:grade}));
      return new Response(null,{status:101,webSocket:client});
    }
    if(url.pathname!=="/internal/api")return respond({error:"Not found"},404);
    let input;
    try {input=await request.json();}
    catch {return respond({error:"Invalid internal request"},400);}
    const {method,path,body={},query={}}=input;
    const connected=this.isOnline();
    if(path==="/api/history"&&method==="GET")return respond(this.historyPage(query));
    if(path==="/api/stats"&&method==="GET")return respond(this.subjectStats());
    if(path==="/api/status"&&method==="GET"){
      const grade=await this.ctx.storage.get("selectedGrade")||3;
      return respond({online:connected,selectedGrade:grade,
        lastTvStatus:await this.ctx.storage.get("lastTvStatus")||null,
        lastAck:await this.ctx.storage.get("lastAck")||null});
    }
    if(path==="/api/banks"&&method==="GET"){
      const result=[];
      for(let grade=1;grade<=5;grade++){
        const meta=await this.ctx.storage.get("meta:"+grade);
        if(meta)result.push(meta);
      }
      return respond({banks:result,selectedGrade:await this.ctx.storage.get("selectedGrade")||3});
    }
    const bankMatch=path.match(/^\/api\/banks\/([1-5])$/);
    if(bankMatch&&method==="GET"){
      const grade=Number(bankMatch[1]);
      const meta=await this.ctx.storage.get("meta:"+grade);
      if(!meta)return respond({error:"Bank not generated"},404);
      const questions=[];
      for(let subject=0;subject<4;subject++){
        const group=await this.ctx.storage.get("bank:"+grade+":"+subject);
        if(!group)return respond({error:"Incomplete bank"},503);
        questions.push(...group);
      }
      return respond({...meta,questions});
    }
    if(path==="/api/banks/generate"&&method==="POST"){
      const grade=Number(body.grade);
      if(!Number.isInteger(grade)||grade<1||grade>5)
        return respond({error:"Supported grades: 1–5"},400);
      const bank=generateGradeBank(grade);
      // 4 chunks of 250 questions: stay below Durable Object storage's per-value limit.
      const previous=await this.ctx.storage.get("meta:"+grade);
      bank.version=(previous?.version||0)+1;
      for(let subject=0;subject<4;subject++){
        const group=bank.questions.filter(q=>q.subject===subject);
        await this.ctx.storage.put("bank:"+grade+":"+subject,group);
      }
      const meta={grade,version:bank.version,total:1000,counts:bank.counts,subjects:bank.subjects};
      await this.ctx.storage.put("meta:"+grade,meta);
      if((await this.ctx.storage.get("selectedGrade")||3)===grade && connected){
        await this.sendBank(this.currentSocket(),grade,bank.version);
      }
      return respond({generated:true,grade,total:bank.questions.length,
        subjects:bank.subjects,counts:bank.counts,version:bank.version,
        tvOnline:connected});
    }
    if(path==="/api/banks/select"&&method==="POST"){
      const grade=Number(body.grade);
      if(!Number.isInteger(grade)||grade<1||grade>5)
        return respond({error:"Supported grades: 1–5"},400);
      const meta=await this.ctx.storage.get("meta:"+grade);
      if(!meta)return respond({error:"Generate bank for this grade first"},404);
      await this.ctx.storage.put("selectedGrade",grade);
      if(connected)await this.sendBank(this.currentSocket(),grade,meta.version);
      return respond({selected:true,grade,version:meta.version,tvOnline:connected,
        appliedToTv:connected?"transferred-awaiting-ack":"on-next-connection"},202);
    }
    if(["/api/start","/api/stop","/api/quiz"].includes(path)&&method==="POST"){
      if(!connected)return respond({error:"TV offline; command not queued"},409);
      if(path==="/api/start") {
        const minutes=Number(body.minutes??5), questions=Number(body.questions??5);
        if(!Number.isInteger(minutes)||minutes<1||minutes>180||
           !Number.isInteger(questions)||questions<1||questions>30)
          return respond({error:"minutes:1..180, questions:1..30"},400);
      }
      const name=path.slice(5).toUpperCase();
      const id=crypto.randomUUID();
      const payload={type:"command",id,name,minutes:body.minutes??5,
        questions:body.questions??5};
      try{this.currentSocket().send(JSON.stringify(payload));}
      catch{return respond({error:"TV connection lost"},503);}
      return respond({accepted:true,deliveredToSocket:true,executed:false,id},202);
    }
    return respond({error:"Unknown endpoint"},404);
  }
  async sendBank(ws,grade,version) {
    if(!ws)return;
    for(let subject=0;subject<4;subject++){
      const questions=await this.ctx.storage.get("bank:"+grade+":"+subject);
      if(!questions||questions.length!==250)throw Error("Incomplete grade bank "+grade);
      ws.send(JSON.stringify({type:"bank-chunk",grade,version,subject,questions}));
    }
    ws.send(JSON.stringify({type:"bank-complete",grade,version}));
  }
  async webSocketMessage(ws,message) {
    if(typeof message!=="string"||message.length>8192) {
      // TV sends status/acks only. Large incoming data is rejected.
      ws.close(1009,"Message too large");return;
    }
    let data;
    try{data=JSON.parse(message);}catch{return;}
    if(data.type==="hello") {
      const grade=await this.ctx.storage.get("selectedGrade")||3;
      const meta=await this.ctx.storage.get("meta:"+grade);
      if(meta) {
        const revision=data.grade===grade?(Number(data.version)||0):0;
        if(revision!==meta.version)await this.sendBank(ws,grade,meta.version);
        else ws.send(JSON.stringify({type:"grade",grade,version:meta.version}));
      }else {
        ws.send(JSON.stringify({type:"grade",grade,version:0,
          note:"Create a bank for this grade via POST /api/banks/generate"}));
      }
    } else if(data.type==="status"){
      const minimal={phase:String(data.phase||"").slice(0,64),
        watching:!!data.watching,
        watchReason:String(data.watchReason||"").slice(0,160),
        selectedGrade:Number(data.grade)||3,
        remainingSeconds:Number(data.remainingSeconds)||0,
        enabled:!!data.enabled,at:Date.now()};
      await this.ctx.storage.put("lastTvStatus",minimal);
    } else if(data.type==="question-asked"){
      const ok=this.saveQuestionAsked(data);
      ws.send(JSON.stringify({type:"answer-ack",id:String(data.id||"").slice(0,80),success:ok}));
    } else if(data.type==="answer"){
      const ok=this.saveAnswer(data);
      ws.send(JSON.stringify({type:"answer-ack",id:String(data.id||"").slice(0,80),success:ok}));
    } else if(data.type==="ack"){
      await this.ctx.storage.put("lastAck",{
        id:String(data.id||"").slice(0,80),
        success:!!data.success,at:Date.now()});
    }
  }
  webSocketClose(ws,code,reason,wasClean){}
  webSocketError(ws,error){}
}
