import { generateGradeBank } from "./question-generator.mjs";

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

export default {
  async fetch(request,env) {
    if(!env.STUDYTV_ADMIN_TOKEN || !env.STUDYTV_DEVICE_TOKEN)
      return respond({error:"Gateway secrets not configured"},503);
    const url=new URL(request.url);
    const room=env.STUDYTV_ROOM.get(env.STUDYTV_ROOM.idFromName("primary-tv"));
    if(url.pathname==="/ws/tv") {
      if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")
        return respond({error:"WebSocket required"},426);
      if(!safeEqual(tokenOf(request),env.STUDYTV_DEVICE_TOKEN))
        return respond({error:"Unauthorized"},401);
      return room.fetch(new Request("https://room/internal/ws",{headers:{"Upgrade":"websocket"}}));
    }
    if(!url.pathname.startsWith("/api/"))return respond({error:"Not found"},404);
    if(!safeEqual(tokenOf(request),env.STUDYTV_ADMIN_TOKEN))
      return respond({error:"Unauthorized"},401);
    if(!["GET","POST"].includes(request.method))
      return respond({error:"Method not allowed"},405);
    let body={};
    if(request.method==="POST"){
      try{body=await smallBody(request);}
      catch(error){return respond({error:error.message==="BODY_TOO_LARGE"?"Body too large":"Invalid JSON"},400);}
    }
    try {
      const internal=new Request("https://room/internal/api",{
        method:"POST",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({method:request.method,path:url.pathname,body})
      });
      return await room.fetch(internal);
    }catch(e) {
      return respond({error:"Gateway internal failure"},502);
    }
  }
};

export class StudyTvRoom {
  constructor(ctx,env) {
    this.ctx=ctx; this.env=env;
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
    const {method,path,body={}}=input;
    const connected=this.isOnline();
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
        watching:!!data.watching,selectedGrade:Number(data.grade)||3,
        remainingSeconds:Number(data.remainingSeconds)||0,
        enabled:!!data.enabled,at:Date.now()};
      await this.ctx.storage.put("lastTvStatus",minimal);
    } else if(data.type==="ack"){
      await this.ctx.storage.put("lastAck",{
        id:String(data.id||"").slice(0,80),
        success:!!data.success,at:Date.now()});
    }
  }
  webSocketClose(ws,code,reason,wasClean){}
  webSocketError(ws,error){}
}
