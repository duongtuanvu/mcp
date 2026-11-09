// Render status fixtures on the second logical identity. The first PC's real
// Doctor/update evidence is produced by staging-full-e2e.mjs, not these fixtures.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {base,repoRoot,loadControl,query,guardStaging} from './staging-control.mjs';

await guardStaging();
const cfg=await loadControl();
if(!cfg?.devices?.[1]?.cookie)throw Error('RUN_FULL_STAGING_E2E_FIRST');
const require=createRequire(import.meta.url);
const {chromium}=require(path.join(repoRoot,'mcp-aggregator/node_modules/playwright-core'));
const evidence={base,source:'Signed status fixtures on secondary logical device; Admin view uses first physical PC reports',startedAt:new Date().toISOString(),checks:[]};
const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const labels={ready:'Sẵn sàng',updating:'Đang cập nhật',error:'Cần hỗ trợ',unknown:'Đang kiểm tra',degraded:'Hoạt động hạn chế',offline:'Mất kết nối'};
async function session(cookie){
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  const index=cookie.indexOf('=');
  await context.addCookies([{name:cookie.slice(0,index),value:cookie.slice(index+1),url:base,httpOnly:true,secure:true,sameSite:'Lax'}]);
  const page=await context.newPage();await page.goto(base);await page.locator('#dashboard').waitFor({state:'visible'});return page;
}
async function status(page,expected){
  await page.reload();await page.locator('#dashboard').waitFor({state:'visible'});
  await page.locator('[data-view="devices"]').first().click();
  await page.locator('#devices .tag').filter({hasText:labels[expected]}).waitFor({state:'visible',timeout:15000});
  assert.equal(await page.locator('#devices .device').count(),1);
  evidence.checks.push({name:'Dashboard '+expected,status:'PASS'});console.log('PASS Dashboard '+expected);
}
try{
  const secondary=cfg.devices[1],page=await session(secondary.cookie);
  const {CloudJobTransport}=await import(pathToFileURL(path.join(cfg.root,'extensions/ai-runner-v4/client/cloud-transport.mjs')));
  const identity=JSON.parse(await fs.readFile(path.join(secondary.root,'extensions/secrets/device.json'),'utf8'));
  const transport=new CloudJobTransport({monitorBaseUrl:base,identity});
  await transport.updateCheck({channel:'staging',currentVersion:'4.0.0',currentPackVersion:'1.0.0'});
  const oldSession=transport.sessionId;
  await query('monitor','UPDATE ai_agent_sessions SET expires_at=? WHERE id=? AND device_id=?',[Math.floor(Date.now()/1000)-1,oldSession,secondary.logicalId]);
  await transport.updateCheck({channel:'staging',currentVersion:'4.0.0',currentPackVersion:'1.0.0'});
  assert.notEqual(transport.sessionId,oldSession);
  evidence.checks.push({name:'Real HTTPS invalid-session refresh and safe retry',status:'PASS'});

  const primary=cfg.devices[0],ownerIdentity=JSON.parse(await fs.readFile(path.join(primary.root,'extensions/secrets/device.json'),'utf8'));
  const owner=new CloudJobTransport({monitorBaseUrl:base,identity:ownerIdentity});
  const post=async(route,data)=>{
    const response=await fetch(base+route,{method:'POST',headers:{origin:base,cookie:primary.cookie,'content-type':'application/json'},body:JSON.stringify(data)});
    assert.ok(response.ok);return response.json();
  };
  const pending=await post('/api/ai/jobs',{deviceId:primary.logicalId,prompt:'QUEUED_DEVICE_ISOLATION_FIXTURE',idempotencyKey:randomUUID()});
  assert.equal((await transport.claimJob()).job,null);
  await assert.rejects(()=>transport.agentPost(pending.jobId,'heartbeat',{leaseGeneration:1}),{status:404});
  const claimed=(await owner.claimJob()).job;assert.equal(claimed.jobId,pending.jobId);
  await post(`/api/ai/jobs/${pending.jobId}/cancel`,{});
  assert.equal((await owner.agentPost(pending.jobId,'fail',{leaseGeneration:claimed.leaseGeneration,errorCode:'cancelled'})).status,'cancelled');
  evidence.checks.push({name:'Queued job rejects other PC proof and can only be claimed by its owner PC',status:'PASS'});
  const states={
    unknown:{doctorOk:null,healthStatus:'unknown',updateStatus:'idle'},
    updating:{doctorOk:null,healthStatus:'unknown',updateStatus:'health_check'},
    error:{doctorOk:false,healthStatus:'failed',updateStatus:'needs_attention'},
    degraded:{doctorOk:false,healthStatus:'degraded',updateStatus:'idle'},
    ready:{doctorOk:true,healthStatus:'healthy',updateStatus:'completed'}
  };
  for(const [expected,fields] of Object.entries(states)){
    await transport.reportHealth({schemaVersion:1,currentVersion:'4.0.0',currentPackVersion:'1.0.0',supervisorHealthy:true,...fields});
    await status(page,expected);
  }
  await query('monitor','UPDATE pc_health_reports SET reported_at=? WHERE device_id=?',[Math.floor(Date.now()/1000)-301,secondary.logicalId]);
  await status(page,'offline');
  await page.locator('[data-view="settings"]').first().click();
  await page.locator('#capabilities-readiness').getByText(/Mất kết nối/).waitFor();
  assert.equal(await page.locator('#capabilities-readiness details').count(),0);
  evidence.checks.push({name:'User has simple status and only its own PC',status:'PASS'});

  const admin=await session(cfg.adminCookie);await admin.locator('[data-view="settings"]').first().click();
  const details=admin.locator('#capabilities-readiness details').filter({hasText:'v4.0.4'}).first();
  await details.locator('summary').waitFor();await details.locator('summary').click();
  await details.locator('pre').waitFor();
  const history=JSON.parse(await details.locator('pre').textContent());
  assert.ok(history.healthAndHistory.some(h=>h.report.currentVersion==='4.0.4'&&h.report.doctorOk===true));
  assert.ok(history.healthAndHistory.some(h=>h.report.skillIntegrityStatus==='ok'));
  const text=await admin.locator('#capabilities-readiness').textContent();
  for(const secret of [cfg.adminKey,cfg.adminPassword,...cfg.devices.map(d=>d.password)])assert.ok(!text.includes(secret));
  assert.ok(!text.includes('privateKeyPem'));
  evidence.checks.push({name:'Admin renders real PC version, Doctor, integrity and update/health history without secrets',status:'PASS'});
  evidence.result='PASS';console.log('PASS Admin real PC details/history');
}catch(e){
  evidence.result='FAIL';let message=String(e.message);
  const secrets=[cfg.adminKey,cfg.adminPassword,cfg.adminCookie,...cfg.devices.flatMap(d=>[d.password,d.cookie,d.ticket,d.setupUrl]),...[cfg.adminCookie,...cfg.devices.map(d=>d.cookie)].filter(Boolean).map(c=>c.slice(c.indexOf('=')+1))].filter(Boolean);
  for(const secret of secrets)message=message.replaceAll(secret,'[REDACTED]');
  evidence.error=message;console.error('DASHBOARD_E2E_FAILED');process.exitCode=1;
}
finally{
  evidence.finishedAt=new Date().toISOString();await fs.writeFile(path.join(repoRoot,'logs/staging-dashboard-e2e.json'),JSON.stringify(evidence,null,2));await browser.close();
}
