// Isolated real Chromium smoke: iPhone SE 375px + admin/member navigation.
// Preview uses fake in-memory API data and never connects to Cloudflare.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const portServer=createServer();
await new Promise(resolve=>portServer.listen(0,'127.0.0.1',resolve));
const port=portServer.address().port;
await new Promise(resolve=>portServer.close(resolve));
const base='http://127.0.0.1:'+port;
const preview=spawn(process.execPath,[path.join(root,'cloud-monitor/test/local-ui-preview.mjs')],{
 cwd:root,env:{...process.env,LINSUMI_UI_PREVIEW_PORT:String(port)},
 stdio:['ignore','pipe','pipe']
});
let browser,logs='',errors=[];
preview.stdout.on('data',chunk=>{logs+=String(chunk)});
preview.stderr.on('data',chunk=>{logs+=String(chunk)});
const ready=async()=>{
 for(let i=0;i<120;i++){
  if(preview.exitCode!==null)throw Error('Preview exited: '+logs);
  try{if((await fetch(base+'/api/health')).ok)return}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Preview timeout: '+logs);
};
const check=async(page,label)=>{
 const result=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));
 assert.equal(result.scroll,result.viewport,label+' horizontal page overflow');
};
const mockDashboard=period=>{
 const t=Math.floor(Date.now()/1000),count=period==='today'?12:period==='30d'?30:7;
 return {
  period,start:t-count*86400,end:t,timezone:'Asia/Ho_Chi_Minh',
  users:{total:7,new:1,active:3},
  pcs:{total:2,online:1,shown:2,statusSource:'websocket',presenceWindowSeconds:75,items:[
   {id:'a3456789-1234-4234-8234-123456789abc',name:'PC chính',owner:'demo-user',online:true,lastSeenAt:t,version:'4.0.0',updateStatus:'idle',doctorOk:true},
   {id:'b3456789-1234-4234-8234-123456789abc',name:'PC phụ',owner:'member1',online:false,lastSeenAt:t-200,version:null,updateStatus:null,doctorOk:null}
  ]},
  jobs:{total:12,completed:10,failed:1,cancelled:0,active:1,successRate:90.9},
  cost:{usd:0.039,credits:45,inputTokens:3000,outputTokens:700,cacheTokens:300},
  timeline:Array.from({length:count},(_,i)=>({bucket:i+1,label:period==='today'?i+':00':(i+1)+'/11',jobs:i%4+1,completed:i%4,failed:0,costUsd:i*0.001,credits:i+1})),
  models:[{provider:'openai',model:'gpt-6',jobs:8,costUsd:0.028,credits:30},{provider:'anthropic',model:'claude-sonnet',jobs:4,costUsd:0.011,credits:15}],
  recentJobs:[{id:'a3456789-1234-4234-8234-123456789abc',username:'demo-user',provider:'openai',model:'gpt-6',status:'completed',createdAt:t-120,credits:5,costUsd:.005}],
  alerts:{offlinePcs:1,failedJobs:1,lowCreditUsers:2,unhealthyPcs:0}
 };
};
try{
 await ready();
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:375,height:667},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/me',route=>{
  const cookie=route.request().headers().cookie||'';
  if(!cookie.includes('ls_preview='))return route.continue();
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
   username:'demo-user',role:'admin',isAdmin:true,mustChangePassword:false,mustChangeUsername:false
  })});
 });
 await page.route('**/api/admin/dashboard**',route=>{
  const period=new URL(route.request().url()).searchParams.get('period')||'7d';
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(mockDashboard(period))});
 });
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.locator('.public-topbar .public-login').click();
 await page.locator('#username').fill('demo-user');
 await page.locator('#password').fill('demo-only');
 await page.locator('#login-form button[type=submit]').tap();
 await page.locator('#page-dashboard').waitFor({state:'visible',timeout:15000});
 await page.getByText('PC Monitor',{exact:true}).waitFor({state:'visible'});
 assert.equal(await page.locator('#page-chat').isVisible(),false);
 assert.equal(await page.locator('#admin-dash-kpis').count(),0);
 assert.equal(await page.locator('.admin-dash-kpi').count(),4);
 await check(page,'Admin dashboard 375px');
 await page.getByRole('button',{name:'USD',exact:true}).tap();
 assert.equal(await page.getByRole('button',{name:'USD',exact:true}).getAttribute('aria-pressed'),'true');
 await page.locator('.admin-dash-controls select').selectOption('30d');
 await page.waitForFunction(()=>document.querySelectorAll('.admin-dash-bar-slot').length===30);
 await check(page,'30-day dashboard 375px');
 await page.getByRole('button',{name:'Xem nhật ký Jobs'}).tap();
 await page.locator('#page-logs').waitFor({state:'visible'});
 await page.locator('#mobile-quick-toggle').tap();
 await page.locator('[data-mobile-target="dashboard"]').tap();
 await page.locator('#page-dashboard').waitFor({state:'visible'});
 await check(page,'Admin mobile menu 375px');
 await ctx.close();

 const memberContext=await browser.newContext({viewport:{width:375,height:667},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const member=await memberContext.newPage();
 member.on('pageerror',e=>errors.push(e.message));
 await member.goto(base,{waitUntil:'domcontentloaded'});
 await member.locator('.public-topbar .public-login').click();
 await member.locator('#username').fill('demo-user');
 await member.locator('#password').fill('demo-only');
 await member.locator('#login-form button[type=submit]').tap();
 await member.locator('#page-chat').waitFor({state:'visible',timeout:15000});
 assert.equal(await member.locator('#nav-dashboard').isVisible(),false);
 assert.equal(await member.locator('#page-dashboard').isVisible(),false);
 await member.locator('#mobile-quick-toggle').tap();
 assert.equal(await member.locator('[data-mobile-target="dashboard"]').count(),0);
 await check(member,'Member chat 375px');
 await memberContext.close();
 assert.deepEqual(errors,[],'no client-side React errors');
 console.log('Admin dashboard mobile browser smoke PASS: admin/member, role-nav, period, charts, 375px');
}finally{
 await browser?.close().catch(()=>{});
 preview.kill('SIGTERM');
}
