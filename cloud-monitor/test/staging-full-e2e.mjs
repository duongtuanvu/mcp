#!/usr/bin/env node
// Real Cloudflare HTTPS + D1 + packaged Windows PC, real local MCP and MockCodex.
// This never calls OpenAI. Admin-only fixture attestation uses the isolated registry.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID, generateKeyPairSync, createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { base, repoRoot, monitorRoot, loadControl, saveControl, query, deploy, guardStaging } from './staging-control.mjs';
import { artifactFixture, signingPem } from '../../extensions/ai-runner-v4/tests/phase7-fixtures.mjs';
import { signReleaseManifest } from '../../extensions/ai-runner-v4/lib/release-sign-node.mjs';
import { protectKeyWindows } from '../../installer/shared.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(path.join(repoRoot,'mcp-aggregator/node_modules/playwright-core'));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const receipt=path.join(repoRoot,'logs/staging-full-e2e.json');
const progress={base,startedAt:new Date().toISOString(),scenarios:[],paidApiCalls:0,worker:'real Cloudflare',mcp:'real installed MCP',model:'MockCodex'};
let cfg=await loadControl();if(!cfg)throw Error('RUN_STAGING_CONTROL_PREPARE_FIRST');
const resume=process.argv.includes('--resume');
if(resume){
  const previous=JSON.parse(await fs.readFile(receipt,'utf8'));
  if(previous.base!==base||!previous.scenarios.some(s=>s.detail?.jobId===cfg.mainJob))throw Error('RESUME_REQUIRES_SAME_TEST_RUN');
  await fs.copyFile(receipt,receipt.replace('.json','-attempt-'+Date.now()+'.json'));
  Object.assign(progress,previous,{result:'RUNNING',resumedAt:[...(previous.resumedAt||[]),new Date().toISOString()]});delete progress.error;delete progress.finishedAt;
}
let gateway=null,screen=null,supervisor=null,browser=null;
const alive=[];
const redact=value=>{
  let text=String(value);
  const secrets=[cfg.adminKey,cfg.adminPassword,cfg.adminCookie,...cfg.devices.flatMap(d=>[d.password,d.cookie,d.ticket,d.setupUrl]),...[cfg.adminCookie,...cfg.devices.map(d=>d.cookie)].filter(Boolean).map(cookie=>cookie.slice(cookie.indexOf('=')+1))].filter(Boolean);
  for(const secret of secrets)text=text.replaceAll(secret,'[REDACTED]');
  return text.replace(/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY-----|$)/g,'[REDACTED PRIVATE KEY]');
};
async function checkpoint(){await saveControl(cfg);await fs.writeFile(receipt,JSON.stringify(progress,null,2));}
async function step(name,fn){
  const previous=progress.scenarios.find(s=>s.name===name&&s.status==='PASS');
  if(resume&&previous&&!['staging HTTPS Worker/D1 and Windows user setup','real installed Gateway, local MCP, bundled SDK, Skills, Libraries and Doctor'].includes(name)){console.log('REUSE PASS '+name);return previous.detail;}
  progress.scenarios=progress.scenarios.filter(s=>s.name!==name);
  console.log('RUN '+name);const started=Date.now();
  try{const detail=await fn();progress.scenarios.push({name,status:'PASS',ms:Date.now()-started,...(detail?{detail}:{})});await checkpoint();console.log('PASS '+name);return detail;}
  catch(e){progress.scenarios.push({name,status:'FAIL',error:redact(e.message).slice(0,1500),ms:Date.now()-started});await checkpoint();throw e;}
}
async function waitFor(fn,label,timeout=180000){
  const until=Date.now()+timeout;let last;
  while(Date.now()<until){try{const value=await fn();if(value)return value;}catch(e){if(e.fatal)throw e;last=e;};await pause(500);}
  throw Error('TIMEOUT_'+label+(last?'_'+redact(last.message):''));
}
async function http(route,{method='GET',data,cookie,admin=false}={}){
  const response=await fetch(base+route,{method,headers:{origin:base,'content-type':'application/json',...(cookie?{cookie}:{}),...(admin?{'x-monitor-release-admin-key':cfg.adminKey}:{})},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(30000)});
  const body=await response.json().catch(()=>({}));return {status:response.status,body,headers:response.headers};
}
const ok=(response,status=200)=>assert.equal(response.status,status,response.body?.error||'HTTP status');
async function importInstalled(relative){return import(pathToFileURL(path.join(cfg.root,relative)).href);}
async function guardTestRoot(){
  const actual=await fs.realpath(cfg.root),parent=path.resolve(os.tmpdir(),'LinSuMi-V4-Phase7-Acceptance')+path.sep;
  if(!actual.toLowerCase().startsWith(parent.toLowerCase()))throw Error('ISOLATED_ACCEPTANCE_ROOT_REQUIRED');
}
async function readJson(file){return JSON.parse(await fs.readFile(file,'utf8'));}
async function spawnLogged(command,args,env={},logName='process'){
  const chunks=[];
  const childEnv={...process.env,...env};
  if(process.platform==='win32'&&/^powershell(?:\.exe)?$/i.test(command))delete childEnv.PSModulePath;
  const child=spawn(command,args,{cwd:cfg.root||repoRoot,windowsHide:true,stdio:['ignore','pipe','pipe'],env:childEnv});
  child.stdout.on('data',b=>chunks.push(b));child.stderr.on('data',b=>chunks.push(b));
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  const output=redact(Buffer.concat(chunks).toString());await fs.writeFile(path.join(repoRoot,'logs',logName+'.log'),output);
  if(code!==0)throw Error(logName+'_EXIT_'+code+'_'+output.slice(-1200));return output;
}
async function port(){const {canListen}=await importInstalled('mcp-gateway/port-config.mjs');for(let number=20000;number<=49151;number++)if(await canListen(number))return number;throw Error('NO_FREE_INSTALLATION_GATEWAY_PORT');}
async function newDevice(root,label){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),id=randomUUID();
  const identity={deviceId:id,publicKey:pair.publicKey.export({format:'jwk'}),privateKeyPem:pair.privateKey.export({format:'pem',type:'pkcs8'}).toString()};
  const file=path.join(root,'extensions/secrets/device.json');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(identity),{mode:0o600});await protectKeyWindows(file);
  const publicHash=digest(JSON.stringify([identity.publicKey.x,identity.publicKey.y]));
  await query('registry',"INSERT INTO device_registrations(device_id,public_key,key_hash,ip_bucket,registered_day,gateway_port,phase,lease_until,created_at) VALUES(?,?,?,'v4-staging-e2e',?,0,'ready',0,CURRENT_TIMESTAMP)",[id,JSON.stringify(identity.publicKey),publicHash,new Date().toISOString().slice(0,10)]);
  const url='https://pc-'+id.replaceAll('-','')+'.linhsumi.io.vn/mcp';
  await fs.mkdir(path.join(root,'extensions/provision'),{recursive:true});await fs.writeFile(path.join(root,'extensions/provision/device-info.json'),JSON.stringify({deviceId:id,mcpUrl:url}));
  const d={root,id,label,username:'v4user_'+randomBytes(8).toString('hex'),password:randomBytes(28).toString('base64url')};cfg.devices.push(d);await checkpoint();return d;
}
async function enroll(device){
  const {completeMonitorSetup}=await importInstalled('cloud-monitor/client/setup-monitor.mjs');
  const result=await completeMonitorSetup({root:device.root,baseUrl:base,launchAgent:()=>{},open:false,openBrowser:url=>{device.setupUrl=url;device.ticket=new URL(url).hash.slice(7);}});
  assert.equal(result.ready,true);device.logicalId=result.deviceId;await checkpoint();
}
async function artifacts(){
  const root=cfg.root,primary=cfg.devices[0],secondary=cfg.devices[1];
  const publishedAt=Math.floor(Date.now()/1000);
  const create=async(name,options)=>{
    const a=await artifactFixture(root,{rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[primary.logicalId]},publishedAt,...options});
    const dir=path.join(monitorRoot,'public/staging-artifacts',cfg.runId);await fs.mkdir(dir,{recursive:true});
    const filename=name+'.zip';await fs.writeFile(path.join(dir,filename),a.bytes);
    const manifest=signReleaseManifest({...a.manifest,artifactUrl:base+'/staging-artifacts/'+cfg.runId+'/'+filename},signingPem);
    return {name,manifest};
  };
  const excel='extensions/ai-runner-v4/skill-packs/excel/SKILL.md';
  const wheelLock=await readJson(path.join(root,'runtime/bundled/python-win64/wheels.lock.json'));
  const wheelStats=await Promise.all(wheelLock.wheels.map(async w=>({...w,size:(await fs.stat(path.join(root,'runtime/bundled/python-win64/wheels',w.file))).size})));
  const wheel=wheelStats.sort((a,b)=>a.size-b.size)[0],wheelPath='runtime/bundled/python-win64/wheels/'+wheel.file;
  const doctorPath='extensions/ai-runner-v4/runtime/capability-doctor.mjs';
  const doctor=await fs.readFile(path.join(root,doctorPath),'utf8');
  const badLibrary=await readJson(path.join(root,'extensions/ai-runner-v4/runtime/library-manifest.json'));badLibrary.capabilities.push({id:'e2e.must_fail_health',required:true,healthCheck:'never_ready'});
  cfg.releases=[
    await create('patch',{version:'4.0.1',files:{'extensions/hybrid/staging-release.txt':'PATCH_KNOWN_GOOD\n'}}),
    await create('skills',{type:'skills',version:'4.0.1',files:{[excel]:(await fs.readFile(path.join(root,excel),'utf8'))+'\n<!-- staging Admin skill upgrade -->\n'}}),
    await create('runtime',{type:'runtime',version:'4.0.2',files:{[wheelPath]:await fs.readFile(path.join(root,wheelPath))}}),
    await create('health-failure',{type:'security',version:'4.0.3',files:{'extensions/ai-runner-v4/runtime/library-manifest.json':JSON.stringify(badLibrary),'extensions/hybrid/must-rollback.txt':'must disappear'}}),
    await create('interrupted',{version:'4.0.3',files:{[doctorPath]:doctor.replace(/^(#![^\n]*\n)/,'$1await new Promise(r=>setTimeout(r,15000));\n'),'extensions/hybrid/interrupted-new.txt':'must disappear'}}),
    await create('active-job',{version:'4.0.3',files:{'extensions/hybrid/staging-release.txt':'ACTIVE_JOB_KNOWN_GOOD\n'}}),
    await create('pilot',{version:'4.0.4',files:{'extensions/hybrid/pilot.txt':'SECONDARY_ONLY'},rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[secondary.logicalId]}}),
    await create('bad-hash',{version:'4.0.5',sha256:'a'.repeat(64),files:{'extensions/hybrid/rejected-hash.txt':'must not appear'}}),
    await create('final',{type:'full',version:'4.0.4',files:{'extensions/hybrid/staging-release.txt':'FINAL_KNOWN_GOOD\n'}})
  ];
  await checkpoint();progress.deployment=await deploy();await checkpoint();
}
async function prepare(){
  await guardStaging();
  if(!cfg.root){
    const zip=path.join(repoRoot,'packaging/dist/LinSuMi-V4-Staging-E2E-Windows-x64.zip');
    const output=await spawnLogged('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(repoRoot,'packaging/test-v4.ps1'),'-UseTempDirectory','-Package',zip],{},'staging-windows-package');
    cfg.root=output.match(/extracted=([^\r\n]+)/)?.[1];if(!cfg.root)throw Error('PACKAGED_INSTALLATION_MISSING');
    cfg.packageSha=digest(await fs.readFile(zip));await checkpoint();
  }
  await guardTestRoot();
  if(!cfg.devices.length)await newDevice(cfg.root,'V4 Windows staging PC');
  if(cfg.devices.length<2){
    const secondRoot=path.join(monitorRoot,'.dev-staging-e2e','secondary-'+cfg.runId);
    for(const relative of ['cloud-monitor/client/protected-state.ps1']){const to=path.join(secondRoot,relative);await fs.mkdir(path.dirname(to),{recursive:true});await fs.copyFile(path.join(cfg.root,relative),to);}
    await newDevice(secondRoot,'V4 second staging identity');
  }
  for(const device of cfg.devices)if(!device.logicalId)await enroll(device);
  await artifacts();
  console.log(JSON.stringify({prepared:true,root:cfg.root,packageSha:cfg.packageSha,deployment:progress.deployment,devices:cfg.devices.map(d=>({id:d.id,logicalId:d.logicalId,label:d.label}))}));
}
function child(script,extra={}){
  const env={...process.env,LINSUMI_MCP_ROOT:cfg.root,LINSUMI_V4_STATE_DIR:path.join(cfg.root,'runtime/v4-agent/state'),LINSUMI_CODEX_HOME:path.join(cfg.root,'runtime/codex-home'),LINSUMI_CODEX_WORKSPACE:path.join(cfg.root,'runtime/codex-workspace'),LINSUMI_V4_LIBRARY_DIR:path.join(cfg.root,'runtime/library-runtime'),MCP_V2_HYBRID_CORE:'1',LINSUMI_MONITOR_URL:base,...extra};
  delete env.OPENAI_API_KEY;delete env.CODEX_API_KEY;delete env.LINSUMI_API_BUDGET_APPROVAL;
  delete env.PSModulePath;
  delete env.LINSUMI_MCP_GATEWAY_TOKEN_FILE;delete env.LINSUMI_MCP_GATEWAY_PORT;delete env.MCP_V2_ROOT;
  for(const key of Object.keys(env))if(key.startsWith('MCP_GATEWAY_TEST_')||key.startsWith('MCP_AGGREGATOR_TEST_'))delete env[key];
  const p=spawn(process.execPath,[path.join(cfg.root,script)],{cwd:cfg.root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const chunks=[],file=path.join(repoRoot,'logs','staging-'+path.basename(script,'.mjs')+'.log');
  const capture=b=>{chunks.push(b);fsSync.writeFileSync(file,redact(Buffer.concat(chunks).toString()));};
  p.stdout.on('data',capture);p.stderr.on('data',capture);alive.push(p);return p;
}
async function stop(p){if(!p||p.exitCode!==null)return;p.kill();await Promise.race([new Promise(r=>p.once('close',r)),pause(7000)]);}
async function agentHealth(){return readJson(path.join(cfg.root,'runtime/v4-agent/state/health.json'));}
const updateState=()=>readJson(path.join(cfg.root,'runtime/v4-agent/state/runner/update/update-state.json'));
const version=()=>readJson(path.join(cfg.root,'runtime/linsumi-version.json'));
async function startSupervisor({delay=1000,fail=false}={}){
  const file=path.join(cfg.root,'runtime/v4-agent/config.json'),config=await readJson(file);await fs.writeFile(file,JSON.stringify({...config,enabled:true,mock:true,monitorUrl:base,updateChannel:'staging'}));
  supervisor=child('extensions/hybrid/v4-pc-agent.mjs',{LINSUMI_AGENT_POLL_MS:'1000',LINSUMI_AGENT_HEARTBEAT_MS:'5000',LINSUMI_AGENT_MAX_IDLE_POLL_MS:'5000',LINSUMI_AGENT_HTTP_BUDGET_PER_MINUTE:'60',LINSUMI_MOCK_MCP_SMOKE:'1',LINSUMI_MOCK_DELAY_MS:String(delay),LINSUMI_MOCK_FAIL_TURN:fail?'1':'0'});
  return waitFor(async()=>{const h=await agentHealth();return h.supervisorPid===supervisor.pid&&h.agentPid?h:null;},'agent_start');
}
async function stopSupervisor(){
  if(!supervisor)return;
  const h=await agentHealth().catch(()=>null),p=supervisor;await stop(p);supervisor=null;
  if(h?.supervisorPid===p.pid&&h.agentPid){try{process.kill(h.agentPid,'SIGTERM');}catch{}}
}
async function transportFor(device){
  const {CloudJobTransport}=await importInstalled('extensions/ai-runner-v4/client/cloud-transport.mjs');
  const identity=await readJson(path.join(device.root,'extensions/secrets/device.json'));
  return new CloudJobTransport({monitorBaseUrl:base,identity});
}
const release=name=>{const r=cfg.releases.find(r=>r.name===name);if(!r)throw Error('RELEASE_MISSING');return r;};
async function publish(name){const r=release(name);const result=await http('/api/admin/releases/publish',{method:'POST',admin:true,data:{manifest:r.manifest}});assert.ok([200,201].includes(result.status),result.body?.error);return r;}
async function control(name,action,data={}){const result=await http(`/api/admin/releases/${release(name).manifest.releaseId}/${action}`,{method:'POST',data,admin:true});ok(result);}
const ownStatus=()=>http(`/api/devices/${cfg.devices[0].logicalId}/status`,{cookie:cfg.devices[0].cookie}).then(r=>{ok(r);return r.body;});
async function createJob(prompt){const r=await http('/api/ai/jobs',{method:'POST',cookie:cfg.devices[0].cookie,data:{deviceId:cfg.devices[0].logicalId,prompt,idempotencyKey:randomUUID()}});ok(r,201);return r.body.jobId;}
async function job(id){const r=await http('/api/ai/jobs/'+id,{cookie:cfg.devices[0].cookie});ok(r);return r.body.job;}
async function completed(id){return waitFor(async()=>{const j=await job(id);if(j.status==='failed'||j.status==='needs_review')throw Object.assign(Error('JOB_'+j.status+'_'+(j.error_code||'')+'_'+(j.error_message||'')),{fatal:true});return j.status==='completed'?j:false;},'job_complete',180000);}
async function waitVersion(v,oldPid){
  await waitFor(async()=>{const s=await updateState();return (await version()).version===v&&s.status==='completed';},'update_'+v,420000);
  await waitFor(async()=>{const h=await agentHealth();return h.agentPid!==oldPid&&h.supervisorPid===supervisor.pid;},'agent_restart');
  return waitFor(async()=>{const s=await ownStatus();return s.currentVersion===v&&s.userStatus==='ready'?s:null;},'cloud_healthy_'+v,180000);
}
async function login(page,username,password){await page.goto(base);await page.locator('#username').fill(username);await page.locator('#password').fill(password);await page.locator('#login-form button').click();await page.locator('#dashboard').waitFor({state:'visible',timeout:30000});}
async function browserSetup(device){
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
  const existing=await http('/api/login',{method:'POST',data:{username:device.username,password:device.password}});
  if(existing.status===200){device.cookie=existing.headers.get('set-cookie').split(';')[0];await login(page,device.username,device.password);}
  else{
    await page.goto(device.setupUrl);await page.locator('#setup-credentials-panel').waitFor({state:'visible',timeout:30000});
    await page.locator('#setup-username').fill(device.username);await page.locator('#setup-password').fill(device.password);await page.locator('#setup-password-confirm').fill(device.password);await page.locator('#setup-credentials-form button').click();await page.locator('#dashboard').waitFor({state:'visible',timeout:30000});
    const cookies=await context.cookies();device.cookie='ls_monitor='+cookies.find(c=>c.name==='ls_monitor').value;
  }
  await checkpoint();return {context,page};
}
async function run(){
  if(!cfg.root||cfg.releases.length<9)throw Error('RUN_PREPARE_FIRST');
  await guardStaging();
  await guardTestRoot();
  browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const primary=cfg.devices[0],secondary=cfg.devices[1];
  let ui,other,adminUi,transport,otherTransport;
  await step('staging HTTPS Worker/D1 and Windows user setup',async()=>{
    ok(await http('/api/health'));ui=await browserSetup(primary);other=await browserSetup(secondary);
    const list=await http('/api/devices',{cookie:primary.cookie});ok(list);assert.equal(list.body.devices.filter(d=>d.id===primary.logicalId).length,1);
    const {completeMonitorSetup}=await importInstalled('cloud-monitor/client/setup-monitor.mjs');
    const rerun=await completeMonitorSetup({root:cfg.root,baseUrl:base,open:true,launchAgent:()=>{},openBrowser:()=>{}});assert.equal(rerun.deviceId,primary.logicalId);
    const again=await http('/api/devices',{cookie:primary.cookie});assert.equal(again.body.devices.length,list.body.devices.length);
    const auth=await http('/api/login',{method:'POST',data:{username:cfg.adminUsername,password:cfg.adminPassword}});ok(auth);cfg.adminCookie=auth.headers.get('set-cookie').split(';')[0];
    adminUi={context:await browser.newContext()};adminUi.page=await adminUi.context.newPage();await login(adminUi.page,cfg.adminUsername,cfg.adminPassword);
    transport=await transportFor(primary);otherTransport=await transportFor(secondary);return {registration:'real signed enrollment against Admin-attested staging registry',duplicateDevices:false};
  });
  await step('real installed Gateway, local MCP, bundled SDK, Skills, Libraries and Doctor',async()=>{
    const n=await port();await fs.writeFile(path.join(cfg.root,'mcp-gateway/gateway-port.json'),JSON.stringify({port:n}));gateway=child('mcp-gateway/server.mjs');
    await waitFor(async()=>{if(gateway.exitCode!==null)throw Object.assign(Error('GATEWAY_EXIT_'+gateway.exitCode),{fatal:true});const r=await fetch(`http://127.0.0.1:${n}/health`);return r.ok&&(await r.json()).ready;},'real_gateway');
    const {UpdateAgent}=await importInstalled('extensions/ai-runner-v4/client/update-agent.mjs');
    const probe=new UpdateAgent({installRoot:cfg.root,stateDir:path.join(cfg.root,'runtime/e2e-probe'),channel:'staging'});
    const doctor=await probe.runDoctor();assert.equal(doctor.healthStatus,'healthy');
    const sdk=await readJson(path.join(cfg.root,'extensions/ai-runner-v4/node_modules/@openai/codex-sdk/package.json'));assert.equal(sdk.version,'0.164.0');
    const sentinel=path.join(cfg.root,'runtime/codex-workspace/user-notes.txt');await fs.writeFile(sentinel,'USER_DATA_MUST_SURVIVE\n');cfg.sentinelHash=digest(await fs.readFile(sentinel));
    const foreign=path.join(cfg.root,'runtime/codex-workspace/.agents/skills/user-custom/SKILL.md');await fs.mkdir(path.dirname(foreign),{recursive:true});await fs.writeFile(foreign,'User custom unmanaged Skill\n');cfg.foreignHash=digest(await fs.readFile(foreign));
    const current=await version();await transport.reportHealth({schemaVersion:1,currentVersion:current.version,currentPackVersion:current.packVersion,doctorOk:null,healthStatus:'unknown',supervisorHealthy:true,updateStatus:'idle'});assert.equal((await ownStatus()).userStatus,'unknown');
    screen=child('cloud-monitor/client/screen-agent.mjs');await startSupervisor();return {doctor:'healthy',codexSdk:sdk.version,testGatewayMode:false};
  });
  await step('Dashboard prompt → Cloudflare → packaged PC → MockCodex → real MCP → logs/result',async()=>{
    await ui.page.locator('[data-view="ai"]').first().click();await ui.page.locator('#ai-device').selectOption(primary.logicalId);await ui.page.locator('#ai-prompt').fill('CLOUD_MCP_STAGING_ACCEPTANCE');await ui.page.locator('#ai-prompt-form button').click();
    await ui.page.waitForFunction(()=>sessionStorage.getItem('linsumi-ai-active-job'));const id=await ui.page.evaluate(()=>sessionStorage.getItem('linsumi-ai-active-job'));cfg.mainJob=id;await checkpoint();
    await completed(id);await ui.page.waitForFunction(()=>document.querySelector('#ai-job-status')?.textContent.includes('completed'),null,{timeout:120000});assert.match(await ui.page.locator('#ai-result').textContent(),/MOCK:/);assert.match(await ui.page.locator('#ai-timeline').textContent(),/tool.*completed/);
    const file=path.join(cfg.root,'runtime/v4-agent/state/runner/workspaces',id,'mock-mcp-acceptance.txt');assert.match(await fs.readFile(file,'utf8'),/LINSUMI_CLOUD_MCP_VERIFIED/);
    const local=await readJson(path.join(cfg.root,'runtime/v4-agent/state/runner/jobs',id,'job.json'));assert.equal(local.state,'completed');
    await ui.page.reload();await ui.page.waitForFunction(()=>document.querySelector('#ai-job-status')?.textContent.includes('completed'),null,{timeout:30000});return {jobId:id,fileTerminalLibrary:true};
  });
  await step('cross-user, Admin details, invalid release and proof/session isolation',async()=>{
    assert.equal((await http('/api/ai/jobs/'+cfg.mainJob,{cookie:secondary.cookie})).status,404);
    assert.equal((await http(`/api/devices/${primary.logicalId}/status`,{cookie:secondary.cookie})).status,404);
    assert.equal((await http('/api/admin/pcs',{cookie:primary.cookie})).status,401);
    const admin=await http('/api/admin/pcs',{cookie:cfg.adminCookie});ok(admin);assert.ok(admin.body.devices.some(d=>d.id===primary.logicalId));
    const detail=await http('/api/admin/pcs/'+primary.logicalId,{cookie:cfg.adminCookie});ok(detail);
    const invalid={...release('patch').manifest,signature:'A'.repeat(86)};assert.equal((await http('/api/admin/releases/publish',{method:'POST',admin:true,data:{manifest:invalid}})).status,400);
    assert.equal((await otherTransport.claimJob()).job,null);
  });
  await step('Admin publish → HTTPS download/signature → patch → real Doctor → commit/restart/health',async()=>{
    const old=(await agentHealth()).agentPid;await publish('patch');await waitVersion('4.0.1',old);assert.equal(await fs.readFile(path.join(cfg.root,'extensions/hybrid/staging-release.txt'),'utf8'),'PATCH_KNOWN_GOOD\n');
  });
  await step('skills-only upgrade with independent pack version, repair and restart',async()=>{
    const old=(await agentHealth()).agentPid;await publish('skills');
    await waitFor(async()=>{const v=await version(),s=await updateState();return v.version==='4.0.1'&&v.packVersion==='1.0.1'&&s.status==='completed';},'skills_update',240000);
    await waitFor(async()=>(await agentHealth()).agentPid!==old,'skills_restart');
    assert.match(await fs.readFile(path.join(cfg.root,'runtime/codex-home/skills/excel/SKILL.md'),'utf8'),/staging Admin skill upgrade/);
  });
  await step('runtime update uses offline wheels, real Doctor and durable rollback backups',async()=>{
    const old=(await agentHealth()).agentPid;await publish('runtime');
    await waitFor(async()=>(await ownStatus()).userStatus==='updating','cloud_updating',120000);
    await waitVersion('4.0.2',old);
  });
  await step('failed post-update Doctor restores all changed/new files and version',async()=>{
    const original=digest(await fs.readFile(path.join(cfg.root,'extensions/ai-runner-v4/runtime/library-manifest.json')));await publish('health-failure');
    await waitFor(async()=>{const s=await updateState();return s.targetReleaseId===release('health-failure').manifest.releaseId&&s.status==='rolled_back';},'health_rollback',240000);await control('health-failure','pause');
    assert.equal((await version()).version,'4.0.2');assert.equal(digest(await fs.readFile(path.join(cfg.root,'extensions/ai-runner-v4/runtime/library-manifest.json'))),original);await assert.rejects(fs.access(path.join(cfg.root,'extensions/hybrid/must-rollback.txt')));
  });
  await step('killed PC Agent recovers incomplete activation before reconnecting',async()=>{
    const original=digest(await fs.readFile(path.join(cfg.root,'extensions/ai-runner-v4/runtime/capability-doctor.mjs'))),old=(await agentHealth()).agentPid;await publish('interrupted');
    await waitFor(async()=>{const s=await updateState();return s.targetReleaseId===release('interrupted').manifest.releaseId&&s.status==='health_check';},'interrupt_health_window',180000);
    const h=await agentHealth();assert.equal(h.supervisorPid,supervisor.pid);process.kill(h.agentPid,'SIGKILL');await control('interrupted','pause');
    await waitFor(async()=>{const s=await updateState();return s.status==='rolled_back'&&s.lastErrorCode==='INTERRUPTED_UPDATE_RECOVERED'&&(await agentHealth()).agentPid!==old;},'interrupted_recovery',180000);
    assert.equal((await version()).version,'4.0.2');assert.equal(digest(await fs.readFile(path.join(cfg.root,'extensions/ai-runner-v4/runtime/capability-doctor.mjs'))),original);await assert.rejects(fs.access(path.join(cfg.root,'extensions/hybrid/interrupted-new.txt')));
  });
  await step('cancel, heartbeat, fail/resume and reconnect use real Cloudflare events',async()=>{
    await stopSupervisor();await startSupervisor({delay:8000});
    const cancelled=await createJob('CANCEL_STAGING');await waitFor(async()=>['running','starting'].includes((await job(cancelled)).status),'cancel_running');
    await pause(1800);ok(await http(`/api/ai/jobs/${cancelled}/cancel`,{method:'POST',data:{},cookie:primary.cookie}));await waitFor(async()=>(await job(cancelled)).status==='cancelled','cancelled');
    await stopSupervisor();await startSupervisor({fail:true});const failed=await createJob('FAIL_RESUME_STAGING');await waitFor(async()=>(await job(failed)).status==='failed','failed_job');const before=await job(failed);assert.ok(before.thread_id);
    // Stop the failure injector before requeueing. Otherwise it can claim the
    // new generation just before being killed; that uncertain execution must
    // correctly expire to needs_review rather than being replayed silently.
    await stopSupervisor();
    const approval=await http(`/api/ai/jobs/${failed}/resume-request`,{method:'POST',data:{},cookie:primary.cookie});ok(approval,201);ok(await http(`/api/ai/jobs/${failed}/approvals/${approval.body.approvalId}`,{method:'POST',data:{decision:'approve'},cookie:primary.cookie}));ok(await http(`/api/ai/jobs/${failed}/resume`,{method:'POST',data:{},cookie:primary.cookie}));
    await startSupervisor();assert.equal((await completed(failed)).thread_id,before.thread_id);return {cancelledJob:cancelled,resumedJob:failed};
  });
  await step('rollout fallback, pause/revoke and active-job maintenance blocking/resume',async()=>{
    await stopSupervisor();await startSupervisor({delay:12000});const id=await createJob('ACTIVE_UPDATE_GATE');await waitFor(async()=>['running','starting'].includes((await job(id)).status),'active_job');
    await publish('active-job');await publish('pilot');
    const primaryCheck=await transport.updateCheck({channel:'staging',currentVersion:'4.0.2',currentPackVersion:'1.0.1'}),secondaryCheck=await otherTransport.updateCheck({channel:'staging',currentVersion:'4.0.2',currentPackVersion:'1.0.1'});
    assert.equal(primaryCheck.manifest.releaseId,release('active-job').manifest.releaseId);assert.equal(secondaryCheck.manifest.releaseId,release('pilot').manifest.releaseId);
    const {UpdateAgent}=await importInstalled('extensions/ai-runner-v4/client/update-agent.mjs');const probe=new UpdateAgent({installRoot:cfg.root,stateDir:path.join(cfg.root,'runtime/e2e-active-probe'),channel:'staging'});await assert.rejects(probe.maybeApplyFromCheck(transport,primaryCheck),/MAINTENANCE_BUSY/);assert.equal((await version()).version,'4.0.2');
    await control('active-job','pause');assert.equal((await transport.updateCheck({channel:'staging',currentVersion:'4.0.2',currentPackVersion:'1.0.1'})).updateAvailable,false);await control('active-job','pause',{paused:false});
    const old=(await agentHealth()).agentPid;await completed(id);await waitVersion('4.0.3',old);await control('pilot','revoke');assert.equal((await otherTransport.updateCheck({channel:'staging',currentVersion:'4.0.3',currentPackVersion:'1.0.1'})).updateAvailable,false);
  });
  await step('invalid artifact is rejected, Dashboard error is real, valid full release recovers',async()=>{
    await publish('bad-hash');await waitFor(async()=>{const s=await updateState();return s.status==='needs_attention'&&s.lastErrorCode==='ARTIFACT_HASH_MISMATCH';},'artifact_rejected',180000);assert.equal((await version()).version,'4.0.3');await assert.rejects(fs.access(path.join(cfg.root,'extensions/hybrid/rejected-hash.txt')));assert.equal((await ownStatus()).userStatus,'error');await control('bad-hash','pause');
    const old=(await agentHealth()).agentPid;await publish('final');await waitVersion('4.0.4',old);
  });
  await step('user files/foreign Skill survive and Admin sees final health, integrity/history',async()=>{
    assert.equal(digest(await fs.readFile(path.join(cfg.root,'runtime/codex-workspace/user-notes.txt'))),cfg.sentinelHash);assert.equal(digest(await fs.readFile(path.join(cfg.root,'runtime/codex-workspace/.agents/skills/user-custom/SKILL.md'))),cfg.foreignHash);
    const detail=await http('/api/admin/pcs/'+primary.logicalId,{cookie:cfg.adminCookie});ok(detail);assert.ok(detail.body.healthHistory.some(h=>h.report.currentVersion==='4.0.4'&&h.report.doctorOk===true));assert.ok(detail.body.healthHistory.some(h=>h.report.skillIntegrityStatus==='ok'));
    await adminUi.page.locator('[data-view="settings"]').first().click();
    const panel=adminUi.page.locator('#capabilities-readiness details').filter({hasText:'v4.0.4'}).first();await panel.locator('summary').waitFor();await panel.locator('summary').click();await panel.locator('pre').waitFor();assert.match(await panel.locator('pre').textContent(),/4\.0\.4/);
    const response=await ui.page.request.get(base+'/api/me');assert.equal((await response.json()).isAdmin,false);return {currentVersion:'4.0.4',packVersion:'1.0.1',historyReports:detail.body.healthHistory.length};
  });
  await step('offline TTL and Dashboard status do not claim readiness after PC disconnect',async()=>{
    await stopSupervisor();await stop(screen);screen=null;
    await query('monitor','UPDATE pc_health_reports SET reported_at=? WHERE device_id=?',[Math.floor(Date.now()/1000)-301,primary.logicalId]);assert.equal((await ownStatus()).userStatus,'offline');
    await ui.page.reload();await ui.page.locator('#dashboard').waitFor({state:'visible'});return {offline:'real API with fixture TTL expiry',physicalReboot:'NOT_TESTED'};
  });
  progress.result='PASS';progress.packageSha=cfg.packageSha;progress.finishedAt=new Date().toISOString();await checkpoint();console.log(JSON.stringify({result:'PASS',scenarios:progress.scenarios.length,receipt,paidApiCalls:0}));
}
try{
  const op=process.argv[2];if(op==='prepare')await prepare();else if(op==='run')await run();else throw Error('USE_prepare_OR_run');
}catch(e){progress.result='FAIL';progress.error=redact(e.stack||e.message).slice(0,4000);await checkpoint();console.error(progress.error);process.exitCode=1;}
finally{await stopSupervisor().catch(()=>{});await stop(screen).catch(()=>{});await stop(gateway).catch(()=>{});await browser?.close().catch(()=>{});}
