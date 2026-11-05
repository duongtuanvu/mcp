import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import {StudyTvAccounts} from "../src/accounts.mjs";

const ADMIN="admin-token-for-tests-000000000000000000000";
const DEVICE="device-token-for-tests-0000000000000000000";
const password="SecurePassword123!";
function fakeRegistry(){
  const map=new Map();
  const storage={
    get:async k=>map.get(k),
    put:async(k,v)=>{map.set(k,v);},
    delete:async k=>{map.delete(k);}
  };
  return new StudyTvAccounts({storage},{});
}
async function post(registry,path,body){
  const r=await registry.fetch(new Request("https://accounts"+path,{method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify(body)}));
  return {status:r.status,data:await r.json()};
}
function setup(){
  const registry=fakeRegistry();
  const seen=[];
  const env={
    STUDYTV_ADMIN_TOKEN:ADMIN,STUDYTV_DEVICE_TOKEN:DEVICE,
    STUDYTV_ACCOUNTS:{idFromName:x=>x,get:()=>registry},
    STUDYTV_ROOM:{idFromName:x=>x,get:key=>({
      fetch:async request=>{
        const body=await request.json();
        seen.push({key,path:body.path});
        return new Response(JSON.stringify({room:key,path:body.path}),{
          headers:{"content-type":"application/json"}
        });
      }
    })}
  };
  const request=async(path,{bearer="",body,method="POST"}={})=>{
    const r=await worker.fetch(new Request("https://study.example"+path,{
      method,headers:{"Authorization":"Bearer "+bearer,"Content-Type":"application/json"},
      body:method==="POST"?JSON.stringify(body||{}):undefined
    }),env);
    return {status:r.status,data:await r.json()};
  };
  return {registry,env,request,seen};
}
test("registration needs admin; two account histories route to different rooms",async()=>{
  const {request,seen}=setup();
  let r=await request("/api/auth/register",{body:{username:"phong",name:"Phong",password}});
  assert.equal(r.status,401);
  for(const [username,name] of [["phong","Tuấn Phong"],["mimi","Mimi"]]){
    r=await request("/api/auth/register",{bearer:ADMIN,body:{username,name,password}});
    assert.equal(r.status,201);
  }
  let a=await request("/api/auth/login",{body:{username:"phong",password}});
  let b=await request("/api/auth/login",{body:{username:"mimi",password}});
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.notEqual(a.data.token,b.data.token);
  assert.equal(a.data.token.length,64);
  let own=await request("/api/history?page=1",{method:"GET",bearer:a.data.token});
  let other=await request("/api/history?page=1",{method:"GET",bearer:b.data.token});
  assert.equal(own.status,200);assert.equal(other.status,200);
  assert.notEqual(own.data.room,other.data.room);
  assert.ok(own.data.room.startsWith("user:"));
  assert.ok(other.data.room.startsWith("user:"));
  assert.equal(seen.length,2);
  let admin=await request("/api/history",{method:"GET",bearer:ADMIN});
  assert.equal(admin.data.room,"primary-tv");
});
test("password policy, login failure, session logout and 12-character one-time pairing",async()=>{
  const {request}=setup();
  let r=await request("/api/auth/register",{bearer:ADMIN,body:{username:"student",name:"Student",password:"weak"}});
  assert.equal(r.status,400);
  r=await request("/api/auth/register",{bearer:ADMIN,body:{username:"student",name:"Student",password}});
  assert.equal(r.status,201);
  r=await request("/api/auth/login",{body:{username:"student",password:"WrongSecret123!"}});
  assert.equal(r.status,401);
  r=await request("/api/auth/login",{body:{username:"student",password}});
  assert.equal(r.status,200);
  const session=r.data.token;
  r=await request("/api/auth/me",{method:"GET",bearer:session});
  assert.equal(r.data.user.username,"student");
  r=await request("/api/auth/pair/create",{bearer:session});
  assert.equal(r.status,200);
  assert.equal(r.data.code.length,12);
  const code=r.data.code;
  r=await request("/api/auth/pair/claim",{body:{code}});
  assert.equal(r.status,200);
  assert.equal(r.data.deviceToken.length,64);
  assert.equal(r.data.user.username,"student");
  let used=await request("/api/auth/pair/claim",{body:{code}});
  assert.equal(used.status,401);
  const tv=await request("/api/auth/pair/claim",{body:{code:"AAAAAAAAAAAA"}});
  assert.equal(tv.status,401);
  r=await request("/api/auth/logout",{bearer:session});
  assert.equal(r.status,200);
  r=await request("/api/auth/me",{method:"GET",bearer:session});
  assert.equal(r.status,401);
});
test("unknown session cannot request device pairing",async()=>{
  const {request}=setup();
  const r=await request("/api/auth/pair/create",{bearer:"a".repeat(64)});
  assert.equal(r.status,401);
});
