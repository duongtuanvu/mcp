// Optional local test: make Playwright available, set CHROME to a Chromium executable
// and optionally EVIDENCE to a screenshot folder. All requests stay in memory.
const path=require("node:path"), assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {randomUUID}=require("node:crypto");
(async()=>{
 const {default:worker,StudyTvAccounts}=await import("../src/index.mjs");
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:["--disable-dev-shm-usage"]});
 try{
  for(const [w,h] of [[1366,850],[375,812],[375,667],[320,568],[768,1024],[844,390]]){
   const context=await browser.newContext({viewport:{width:w,height:h},isMobile:w<740,hasTouch:w<740,locale:"vi-VN",serviceWorkers:"block"});
   const page=await context.newPage(); page.setDefaultTimeout(3500);
   const calls=[],errors=[],store=new Map();
   const accounts=new StudyTvAccounts({storage:{get:async k=>store.get(k),put:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)}},{});
   const env={STUDYTV_ADMIN_TOKEN:randomUUID(),STUDYTV_DEVICE_TOKEN:randomUUID(),STUDYTV_ACCOUNTS:{idFromName:k=>k,get:()=>accounts},
    STUDYTV_ROOM:{idFromName:k=>k,get:()=>({fetch:async r=>Response.json({items:[],online:false,page:1,pages:1,total:0})})}};
   let rejectLoginOnce=false,releaseRegistration;
   const holdRegistration=new Promise(resolve=>{releaseRegistration=resolve;});
   page.on("pageerror",e=>errors.push(e.message));
   page.on("console",e=>{if(/Content.Security.Policy/i.test(e.text())) errors.push("CSP violation");});
   await page.route("**/*",async route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname;
    if(url.origin!=="https://studytv.test"){errors.push("unapproved origin");return route.abort();}
    if(p==="/favicon.ico")return route.fulfill({status:204});
    if(p.startsWith("/api/auth/")){
      calls.push(p.slice(10));
      if(p.endsWith("/register")||p.endsWith("/login")){
       const keys=Object.keys(request.postDataJSON()).sort().join(",");
       if(keys!=="password,username"||request.method()!=="POST"||url.search)errors.push("Unexpected payload");
       if(p.endsWith("/register"))await holdRegistration;
      }
      if(rejectLoginOnce&&p.endsWith("/login")){rejectLoginOnce=false;return route.fulfill({status:503,json:{error:"Temporarily unavailable"}});}
    }
    const res=await worker.fetch(new Request(url,{method:request.method(),headers:request.headers(),body:request.postData()||undefined}),env);
    await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
   });
   const q=k=>page.locator("#"+k);
   const check=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    const issues=await page.evaluate(()=>[...document.querySelectorAll("#login-overlay, .login-box, .credentials, .credentials input, .credentials button")]
      .filter(e=>e.offsetWidth>0&&(e.scrollWidth>e.clientWidth+1||(e.tagName==="INPUT"&&parseFloat(getComputedStyle(e).fontSize)<16)||(e.tagName==="BUTTON"&&e.offsetHeight<44))).map(x=>x.id||x.className));
    assert.deepEqual(issues,[]);
    if(h>=667)assert(await page.locator(".login-box").evaluate(x=>x.scrollHeight<=x.clientHeight+1),"unexpected scroll at "+w+"x"+h);
    assert.deepEqual(await page.locator(".credentials input").evaluateAll(arr=>arr.map(i=>i.value.length)),[0,0,0,0,0]);
    if(process.env.EVIDENCE)await page.screenshot({path:path.join(process.env.EVIDENCE,name+"-"+w+"x"+h+".png")});
   };
   const registration=async nick=>{
    await q("register-username").fill(nick);
    await q("register-password").fill(pw);
    await q("confirm-password").fill(pw);
   };
   const pw="R1!"+randomUUID();
   const loginReady=async()=>{
    await q("login-form").waitFor();
    assert.equal(await page.locator(".credentials:visible").count(),1);
    assert.equal(await page.locator(".credentials:visible [type=submit]").count(),1);
    assert(await page.locator("main").evaluate(m=>m.inert));
   };
   await page.goto("https://studytv.test/"+(w===375?"control":""));
   await loginReady(); await check("Login");
   await q("username").fill("first");await q("password").fill(pw);
   await q("toggle-register").click();
   assert.equal(await page.evaluate(()=>document.activeElement.id),"register-title");
   assert.equal(await page.locator(".credentials:visible").count(),1);
   assert.equal(await q("login-form").isVisible(),false);
   assert.equal(calls.length,0);
   await check("Register");
   await q("register-username").press("Escape");
   await loginReady();
   await q("toggle-register").click();
   await q("register-username").fill("not valid");
   await q("register-button").click();
   assert.equal(await page.evaluate(()=>document.activeElement.id),"register-username");
   await q("register-username").fill("test_name");
   await q("register-password").fill("short");
   await q("register-button").click();
   assert.equal(await page.evaluate(()=>document.activeElement.id),"register-password");
   await page.locator('button[aria-controls="register-password"]').click();
   assert.equal(await q("register-password").getAttribute("type"),"text");
   await page.locator('button[aria-controls="register-password"]').click();
   assert.equal(await q("register-password").getAttribute("type"),"password");
   await registration("test_name");
   await q("confirm-password").fill("bad");await q("confirm-password").press("Enter");
   assert.equal(await page.evaluate(()=>document.activeElement.id),"confirm-password");
   assert.match(await q("register-error").innerText(),/không khớp/);
   assert.equal(calls.length,0);
   await q("back-login").click();await loginReady();
   assert.equal(await q("login-error").innerText(),"");
   await q("username").fill("test_name");await q("password").fill(pw);
   await q("password").press("Enter");await q("login-error").waitFor();
   assert.match(await q("login-error").innerText(),/Sai tài khoản/);
   await q("toggle-register").click();await registration("Test_NAME");
   await q("confirm-password").press("Enter");
   assert.equal(await q("register-button").isEnabled(),false);
   await q("register-form").evaluate(e=>e.requestSubmit());
   releaseRegistration();
   await q("login-overlay").waitFor({state:"hidden"});
   assert.deepEqual(calls,["login","register","login"]);
   assert.equal(await q("account-name").innerText(),"test_name");
   assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage)),["studytv_token"]);
   assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.reload();await q("login-overlay").waitFor({state:"hidden"});
   assert.equal(await q("account-name").innerText(),"test_name");
   await q("account-name").click();await q("logout").click();await loginReady();
   await q("toggle-register").click();await registration("test_name");
   await q("register-button").click();await q("register-error").waitFor();
   assert.match(await q("register-error").innerText(),/đã tồn tại/);
   assert.equal(calls.at(-1),"register");
   await q("register-username").fill("other_name");rejectLoginOnce=true;
   await q("register-button").click();await loginReady();
   assert.match(await q("login-error").innerText(),/đã được tạo/);
   assert.equal(await q("username").inputValue(),"other_name");
   assert.equal(await q("password").inputValue(),"");
   await q("password").fill(pw);await q("login-button").click();
   await q("login-overlay").waitFor({state:"hidden"});
   assert.equal(await q("account-name").innerText(),"other_name");
   await page.evaluate(()=>sessionStorage.setItem("studytv_token","expired"));
   await page.reload();await loginReady();await q("login-error").waitFor();
   assert.equal(await page.evaluate(()=>sessionStorage.getItem("studytv_token")),null);
   assert.deepEqual(errors,[]);
   console.log("PASS "+w+"x"+h+"  sign-in/create/switch/validation/duplicate/session/recovery; calls "+calls.join(" "));
   await context.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
