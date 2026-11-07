import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import {StudyTvAccounts} from "../src/accounts.mjs";

const password="SecurePassword123!";
function fakeRegistry(){
 const map=new Map();
 return new StudyTvAccounts({storage:{
  get:async k=>map.get(k),
  put:async(k,v)=>{map.set(k,v);},
  delete:async k=>{map.delete(k);}
 }},{});
}
function setup(){
 const registry=fakeRegistry(),seen=[];
 const env={
  STUDYTV_ADMIN_TOKEN:"admin-test-token-00000000000000000000",
  STUDYTV_DEVICE_TOKEN:"legacy-device-test-token-00000000000000000",
  STUDYTV_ACCOUNTS:{idFromName:s=>s,get:()=>registry},
  STUDYTV_ROOM:{idFromName:s=>s,get:key=>({
   fetch:async r=>{
    if(r.headers.get("Upgrade")==="websocket")throw Error("WebSocket not supported in mock");
    const b=await r.json();seen.push({key,path:b.path});
    return new Response(JSON.stringify({room:key,path:b.path}),{headers:{"content-type":"application/json"}});
   }
  })}
 };
 async function request(path,body,token="",method="POST",ip="203.0.113.100"){
  const r=await worker.fetch(new Request("https://study.example"+path,{
   method,headers:{"Content-Type":"application/json","Authorization":"Bearer "+token,"CF-Connecting-IP":ip},
   body:method==="POST"?JSON.stringify(body||{}):undefined
  }),env);
  return {status:r.status,data:await r.json()};
 }
 return {request,seen,registry};
}
test("Public signup with zero admin token; two users have isolated history",async()=>{
 const {request,seen}=setup();
 let a=await request("/api/auth/register",{username:"phong",password,device:true});
 let b=await request("/api/auth/register",{username:"mimi",password,device:true});
 assert.equal(a.status,201);assert.equal(b.status,201);
 assert.deepEqual(Object.keys(a.data.user).sort(),["id","username"]);
 assert.equal(a.data.user.username,"phong");
 assert.equal(a.data.deviceToken.length,64);
 assert.equal(b.data.deviceToken.length,64);
 assert.notEqual(a.data.deviceToken,b.data.deviceToken);
 const sa=await request("/api/auth/login",{username:"phong",password});
 const sb=await request("/api/auth/login",{username:"mimi",password});
 assert.equal(sa.status,200);assert.equal(sb.status,200);
 assert.deepEqual(Object.keys(sa.data.user).sort(),["id","username"]);
 assert.equal(sa.data.user.username,"phong");
 const pa=await request("/api/history?page=1",null,sa.data.token,"GET");
 const pb=await request("/api/history?page=1",null,sb.data.token,"GET");
 assert.equal(pa.status,200);assert.equal(pb.status,200);
 assert.notEqual(pa.data.room,pb.data.room);
 assert.ok(pa.data.room.startsWith("user:"));
 assert.ok(pb.data.room.startsWith("user:"));
 const unauthed=await request("/api/history",null,"","GET");
 assert.equal(unauthed.status,401);
 assert.equal(seen.length,2);
});
test("TV can login directly, receiving device credential; wrong password fails",async()=>{
 const {request}=setup();
 let r=await request("/api/auth/register",{username:"student",name:"Student",password});
 assert.equal(r.status,201);assert.equal(r.data.deviceToken,undefined);
 r=await request("/api/auth/login",{username:"student",password:"wrong"});
 assert.equal(r.status,401);
 r=await request("/api/auth/login",{username:"student",password,device:true});
 assert.equal(r.status,200);assert.equal(r.data.deviceToken.length,64);
 const a=await request("/api/auth/me",null,r.data.token,"GET");
 assert.equal(a.status,200);assert.equal(a.data.user.username,"student");
 await request("/api/auth/logout",null,r.data.token);
 const gone=await request("/api/auth/me",null,r.data.token,"GET");
 assert.equal(gone.status,401);
});
test("Public signup enforces password rules and per-IP rate limiting",async()=>{
 const {request}=setup();
 let r=await request("/api/auth/register",{username:"student",name:"Test",password:"abc"});
 assert.equal(r.status,400);
 for(let i=0;i<10;i++){
  r=await request("/api/auth/register",{username:"user"+i,name:"Test",password});
  assert.equal(r.status,201);
 }
 r=await request("/api/auth/register",{username:"moreusers",name:"Test",password});
 assert.equal(r.status,429);
 r=await request("/api/auth/register",{username:"allowed",name:"Test",password},"","POST","198.51.100.5");
 assert.equal(r.status,201);
});
test("Device credential can be validated by the registry",async()=>{
 const registry=fakeRegistry();
 async function post(path,body){
  const r=await registry.fetch(new Request("https://accounts"+path,{method:"POST",
   headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
  return {status:r.status,data:await r.json()};
 }
 let r=await post("/register",{username:"account",name:"Account",password,device:true});
 assert.equal(r.status,201);
 const device=await post("/device",{token:r.data.deviceToken});
 assert.equal(device.data.user.username,"account");
 const another=await post("/login",{username:"account",password,device:true});
 const revoked=await post("/device",{token:r.data.deviceToken});
 assert.equal(revoked.status,401);
 assert.equal((await post("/device",{token:another.data.deviceToken})).status,200);
 assert.equal((await post("/device/logout",{token:another.data.deviceToken})).status,200);
 assert.equal((await post("/device",{token:another.data.deviceToken})).status,401);
});

test("Password hash uses Cloudflare PBKDF2 maximum of 100000 iterations",async()=>{
  const registry=fakeRegistry();
  const response=await registry.fetch(new Request("https://accounts/register",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({username:"roundcheck",name:"Rounds",password})
  }));
  assert.equal(response.status,201);
  const userId=await registry.store.get("username:roundcheck");
  const record=await registry.store.get("user:"+userId);
  assert.equal(record.iterations,100000);
  assert.equal(record.hash.length,64);
  const r=await registry.fetch(new Request("https://accounts/login",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({username:"roundcheck",password})
  }));
  assert.equal(r.status,200);
});

test("TCL Android 11 foreground observer survives Activity STOPPED and has UsageStats fallback",async()=>{
 const {readFileSync}=await import("node:fs");
 const tv=readFileSync(new URL("../../studytv-poc/app/src/main/java/io/linhsumi/studytv/PlaybackObserver.java",import.meta.url),"utf8");
 const service=readFileSync(new URL("../../studytv-poc/app/src/main/java/io/linhsumi/studytv/QuizService.java",import.meta.url),"utf8");
 assert.match(tv,/ACTIVITY_RESUMED/);
 assert.match(tv,/ACTIVITY_PAUSED/);
 assert.equal(tv.includes("type==UsageEvents.Event.ACTIVITY_STOPPED"),false);
 assert.ok(tv.includes("queryUsageStats("));
 assert.ok(tv.includes("getLastTimeUsed("));
 assert.ok(tv.includes("PlaybackState.STATE_PLAYING"));
 assert.ok(tv.includes("getActiveSessions("));
 assert.match(service,/WATCH_POLL_MS=5_000L/);
});
test("TV QR login screen shows pairing and only one signed-in action",async()=>{
 const {readFileSync}=await import("node:fs");
 const tv=readFileSync(new URL("../../studytv-poc/app/src/main/java/io/linhsumi/studytv/MainActivity.java",import.meta.url),"utf8");
 assert.match(tv,/new StudyTvQrPairing/);
 assert.match(tv,/onChallenge/);
 assert.match(tv,/ACCOUNT_AUTH_SUCCESS/);
 assert.match(tv,/logoutButton\.setText\("Đăng xuất"\)/);
 assert.match(tv,/qrPanel\.setVisibility\(signed\?View\.GONE/);
 assert.doesNotMatch(tv,/new EditText|Tạo tài khoản.*addButton|authenticate\(false\)/);
 assert.match(tv,/MediaListener\.enabled/);
});
test("QR pairing: only logged-in dashboard can approve; TV secret redeems once",async()=>{
 const {request,seen}=setup();
 const register=await request("/api/auth/register",{username:"phongtv",password});
 assert.equal(register.status,201);
 const session=await request("/api/auth/login",{username:"phongtv",password});
 assert.equal(session.status,200);
 const begin=await request("/api/auth/tv-pair/start",{});
 assert.equal(begin.status,200);
 assert.match(begin.data.code,/^[0-9a-f]{32}$/);
 assert.match(begin.data.secret,/^[0-9a-f]{64}$/);
 assert.ok(begin.data.expiresAt>Date.now());
 const unauthorized=await request("/api/auth/tv-pair/approve",{code:begin.data.code});
 assert.equal(unauthorized.status,401);
 const wrongSecret=await request("/api/auth/tv-pair/poll",{
  code:begin.data.code,secret:"0".repeat(64)
 });
 assert.equal(wrongSecret.status,401);
 const pending=await request("/api/auth/tv-pair/poll",{
  code:begin.data.code,secret:begin.data.secret
 });
 assert.equal(pending.status,200);
 assert.equal(pending.data.status,"pending");
 const approved=await request("/api/auth/tv-pair/approve",{
  code:begin.data.code
 },session.data.token);
 assert.equal(approved.status,200);
 assert.equal(approved.data.username,"phongtv");
 assert.equal(approved.data.deviceToken,undefined);
 const duplicate=await request("/api/auth/tv-pair/approve",{
  code:begin.data.code
 },session.data.token);
 assert.equal(duplicate.status,409);
 const linked=await request("/api/auth/tv-pair/poll",{
  code:begin.data.code,secret:begin.data.secret
 });
 assert.equal(linked.status,200);
 assert.equal(linked.data.status,"linked");
 assert.equal(linked.data.user.username,"phongtv");
 assert.match(linked.data.deviceToken,/^[0-9a-f]{64}$/);
 const replay=await request("/api/auth/tv-pair/poll",{
  code:begin.data.code,secret:begin.data.secret
 });
 assert.equal(replay.status,410);
 const privateData=await request("/api/history",null,session.data.token,"GET");
 assert.equal(privateData.status,200);
 assert.equal(seen.length,1);
 const active=await request("/api/auth/device/logout",{},linked.data.deviceToken);
 assert.equal(active.status,200);
 assert.equal((await request("/api/auth/me",null,session.data.token,"GET")).status,200);
});
test("Expired QR cannot be approved or redeemed",async()=>{
 const {request,registry}=setup();
 await request("/api/auth/register",{username:"expiretv",password});
 const session=await request("/api/auth/login",{username:"expiretv",password});
 const begin=await request("/api/auth/tv-pair/start",{});
 const k="tv-pair:"+begin.data.code;
 const old=await registry.store.get(k);
 await registry.store.put(k,{...old,expiresAt:Date.now()-1});
 assert.equal((await request("/api/auth/tv-pair/approve",{
  code:begin.data.code
 },session.data.token)).status,410);
 assert.equal((await request("/api/auth/tv-pair/poll",{
  code:begin.data.code,secret:begin.data.secret
 })).status,410);
});
test("TV logout revokes device token without ending browser session",async()=>{
 const {request}=setup();
 const device=await request("/api/auth/register",{username:"familytv",password,device:true});
 assert.equal(device.status,201);
 const browser=await request("/api/auth/login",{username:"familytv",password});
 assert.equal(browser.status,200);
 const out=await request("/api/auth/device/logout",{},device.data.deviceToken);
 assert.equal(out.status,200);
 assert.equal(out.data.ok,true);
 assert.equal((await request("/api/auth/device/logout",{},device.data.deviceToken)).status,200);
 assert.equal((await request("/api/auth/me",null,browser.data.token,"GET")).status,200);
});
