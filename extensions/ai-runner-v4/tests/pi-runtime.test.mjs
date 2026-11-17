import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ProviderRouter,validateJobModel,defaultRuntimeForProvider } from '../lib/provider-router.mjs';
import { PiProvider,piUsage } from '../lib/pi-provider.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { verifyXlsxIntegrity,runPostVerify } from '../lib/verification.mjs';
import { jobOutputDir } from '../lib/output-artifacts.mjs';
import { PcAgent } from '../client/pc-agent-core.mjs';

function makeZipBuffer(files){
  const localParts=[],cdParts=[];
  let offset=0;
  for(const [name,content] of Object.entries(files)){
    const nameBuf=Buffer.from(name,'utf8');
    const rawBuf=Buffer.isBuffer(content)?content:Buffer.from(String(content),'utf8');
    const compBuf=zlib.deflateRawSync(rawBuf);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50,0);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0,6);
    local.writeUInt16LE(8,8);
    local.writeUInt32LE(0,14);
    local.writeUInt32LE(compBuf.length,18);
    local.writeUInt32LE(rawBuf.length,22);
    local.writeUInt16LE(nameBuf.length,26);
    local.writeUInt16LE(0,28);
    localParts.push(local,nameBuf,compBuf);
    const cd=Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50,0);
    cd.writeUInt16LE(20,4);
    cd.writeUInt16LE(20,6);
    cd.writeUInt16LE(0,8);
    cd.writeUInt16LE(8,10);
    cd.writeUInt32LE(0,16);
    cd.writeUInt32LE(compBuf.length,20);
    cd.writeUInt32LE(rawBuf.length,24);
    cd.writeUInt16LE(nameBuf.length,28);
    cd.writeUInt32LE(offset,42);
    cdParts.push(cd,nameBuf);
    offset+=local.length+nameBuf.length+compBuf.length;
  }
  const cdBuf=Buffer.concat(cdParts);
  const count=Object.keys(files).length;
  const eocd=Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50,0);
  eocd.writeUInt16LE(count,8);
  eocd.writeUInt16LE(count,10);
  eocd.writeUInt32LE(cdBuf.length,12);
  eocd.writeUInt32LE(offset,16);
  return Buffer.concat([...localParts,cdBuf,eocd]);
}

function buildTestXlsx({worksheetAutoFilter=false,tableAutoFilter=true,duplicateCol=false}={}){
  return makeZipBuffer({
    '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>',
    'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Orders" sheetId="1" r:id="rId1"/><sheet name="Summary" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData/>${worksheetAutoFilter?'<autoFilter ref="A1:C10"/>':''}<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`,
    'xl/worksheets/_rels/sheet1.xml.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="table" Target="../tables/table1.xml"/></Relationships>',
    'xl/worksheets/sheet2.xml':'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>',
    'xl/tables/table1.xml':`<?xml version="1.0" encoding="UTF-8"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="OrdersTable" displayName="OrdersTable" ref="A1:C10">${tableAutoFilter?'<autoFilter ref="A1:C10"/>':''}<tableColumns count="3"><tableColumn id="1" name="Order ID"/><tableColumn id="2" name="${duplicateCol?'Order ID':'Quantity'}"/><tableColumn id="3" name="Total Amount"/></tableColumns></table>`,
  });
}

function scriptedPiSdk(scriptFn){
  const sessions=[];
  const sdk={
    ModelRuntime:{async create(){return {
      async setRuntimeApiKey(){},
      getModel(provider,model){return {provider,id:model};},
    };}},
    SettingsManager:{inMemory(){return {};}},
    SessionManager:{
      create(_cwd,dir){return {id:randomUUID(),dir};},
      open(file){return {id:path.basename(file,'.jsonl'),dir:path.dirname(file)};},
    },
    DefaultResourceLoader:class {
      constructor(options){this.options=options;}
      async reload(){}
    },
    createMcpExtension(options){options.loadConfig();return ()=>{};},
    createBashToolDefinition(cwd,options){return {name:'bash',cwd,options};},
    async createAgentSession({sessionManager,customTools,resourceLoader}){
      const id=sessionManager.id,file=path.join(sessionManager.dir,id+'.jsonl');
      let listener=()=>{};
      const session={
        sessionId:id,sessionFile:file,customTools,resourceLoader,
        async bindExtensions(){},
        subscribe(fn){listener=fn;return ()=>{listener=()=>{};};},
        async prompt(prompt){
          await fs.writeFile(file,'{"type":"session"}\n');
          await scriptFn({listener,prompt,sessionId:id,customTools,resourceLoader});
        },
        async waitForIdle(){},
        async abort(){listener({type:'agent_settled',aborted:true});},
        dispose(){},
      };
      sessions.push(session);
      return {session};
    },
  };
  return {sdk,sessions};
}

test('Default routing preserves Codex and Claude',()=>{
  assert.equal(defaultRuntimeForProvider('openai'),'codex');
  assert.equal(defaultRuntimeForProvider('anthropic'),'claude');
  assert.throws(()=>defaultRuntimeForProvider('google'),/PROVIDER_RUNTIME_UNSUPPORTED/);
});
test('Pi accepts all three providers with correct provider/model pairing',()=>{
  for(const [provider,model] of [['openai','gpt-6'],['anthropic','claude-sonnet-4-5'],['google','gemini-3.0-pro']])
    assert.doesNotThrow(()=>validateJobModel(provider,model,'pi'));
  assert.throws(()=>validateJobModel('google','claude-sonnet-4-5','pi'),/GEMINI_MODEL_UNSUPPORTED/);
  assert.throws(()=>validateJobModel('google','gemini-3.0-pro','codex'),/PROVIDER_RUNTIME_UNSUPPORTED/);
});
test('Explicit Pi routing never accidentally selects Codex',()=>{
  const codex={},claude={},pi={};
  const router=new ProviderRouter({codex,claude,pi});
  assert.equal(router.resolve('openai','gpt-6','pi'),pi);
  assert.equal(router.resolve('anthropic','claude-sonnet-4-5','pi'),pi);
  assert.equal(router.resolve('openai','gpt-6'),codex);
  assert.equal(router.resolve('anthropic','claude-sonnet-4-5'),claude);
});
test('Pi provider usage includes both cached and cache-creation input',()=>{
  assert.deepEqual(piUsage({input:20,output:8,cacheRead:5,cacheWrite:3}),{
    input_tokens:28,output_tokens:8,cached_input_tokens:5,cache_write_tokens:3
  });
});

test('Pi job recovers from 4 bash tool failures, verifies valid XLSX, preserves diagnostics & usage, and delivers artifact once',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-recover-'));
  try{
    const workspace=path.join(root,'ws'),dataDir=path.join(root,'data');
    const wsSkills=path.join(workspace,'.agents','skills','excel');
    await fs.mkdir(wsSkills,{recursive:true});
    const secretKey='sk-secret-openai-key-1234567890abcdef';
    const {sdk,sessions}=scriptedPiSdk(async({listener})=>{
      // Failure 1: exit code 127
      listener({type:'tool_execution_start',toolCallId:'c1',toolName:'bash',args:{command:'"$LINSUMI_PYTHON" -V'}});
      listener({type:'tool_execution_end',toolCallId:'c1',isError:true,result:{
        content:[{type:'text',text:`/usr/bin/bash: command not found (key=${secretKey})\n\nCommand exited with code 127`}],
        structuredContent:{output:`/usr/bin/bash: command not found (key=${secretKey})\n`,exit_code:127,truncated:false,wall_time_seconds:0.1}
      }});
      // Recovery 1
      listener({type:'tool_execution_start',toolCallId:'c2',toolName:'bash',args:{command:'where.exe python'}});
      listener({type:'tool_execution_end',toolCallId:'c2',isError:false,result:{
        content:[{type:'text',text:'python.exe'}],structuredContent:{output:'python.exe',exit_code:0,truncated:false,wall_time_seconds:0.1}
      }});
      // Failure 2: timeout
      listener({type:'tool_execution_start',toolCallId:'c3',toolName:'bash',args:{command:'find C:/',timeout:30}});
      listener({type:'tool_execution_end',toolCallId:'c3',isError:true,result:{
        content:[{type:'text',text:'Command timed out after 30 seconds'}],structuredContent:null
      }});
      // Failure 3: formula self-test assertion failure
      listener({type:'tool_execution_start',toolCallId:'c4',toolName:'bash',args:{command:'python build_benchmark.py'}});
      listener({type:'tool_execution_end',toolCallId:'c4',isError:true,result:{
        content:[{type:'text',text:'AssertionError: 3000\n\nCommand exited with code 1'}],
        structuredContent:{output:'AssertionError: 3000',exit_code:1,truncated:false,wall_time_seconds:1.2}
      }});
      // Recovery 3: edit + rebuild
      listener({type:'tool_execution_start',toolCallId:'c5',toolName:'edit',args:{path:'build_benchmark.py'}});
      listener({type:'tool_execution_end',toolCallId:'c5',isError:false,result:{content:[{type:'text',text:'Edited'}],structuredContent:null}});
      listener({type:'tool_execution_start',toolCallId:'c6',toolName:'bash',args:{command:'python build_benchmark.py'}});
      listener({type:'tool_execution_end',toolCallId:'c6',isError:false,result:{
        content:[{type:'text',text:'VERIFIED rows=3000 abnormal=50 valid_revenue=1365378.25'}],
        structuredContent:{output:'VERIFIED rows=3000 abnormal=50 valid_revenue=1365378.25',exit_code:0,truncated:false,wall_time_seconds:2.1}
      }});
      // Failure 4: external recalc.py AF_UNIX failure
      listener({type:'tool_execution_start',toolCallId:'c7',toolName:'bash',args:{command:'python recalc.py'}});
      listener({type:'tool_execution_end',toolCallId:'c7',isError:true,result:{
        content:[{type:'text',text:'{"error":"module \'socket\' has no attribute \'AF_UNIX\'"}\n\nCommand exited with code 1'}],
        structuredContent:{output:{error:"module 'socket' has no attribute 'AF_UNIX'"},exit_code:1,truncated:false,wall_time_seconds:0.4}
      }});
      // Recovery 4: final verification succeeds
      listener({type:'tool_execution_start',toolCallId:'c8',toolName:'bash',args:{command:'python verify.py'}});
      listener({type:'tool_execution_end',toolCallId:'c8',isError:false,result:{
        content:[{type:'text',text:'FINAL_OPEN_AND_CONTENT_VERIFICATION_OK'}],
        structuredContent:{output:'FINAL_OPEN_AND_CONTENT_VERIFICATION_OK',exit_code:0,truncated:false,wall_time_seconds:0.5}
      }});
      listener({type:'message_end',message:{
        role:'assistant',id:'msg-final',stopReason:'stop',
        content:[{type:'text',text:'Created and verified LinSuMi_Excel_Benchmark.xlsx (valid revenue 1,365,378.25).'}],
        usage:{input:14350,output:8836,cacheRead:228885,cacheWrite:0,cost:{total:0.12}}
      }});
      listener({type:'agent_settled',aborted:false});
    });
    const pi=new PiProvider({sdk,keys:{openai:secretKey}});
    const router=new ProviderRouter({pi});
    const runner=new LocalJobRunner({dataDir,installRoot:root,providerRouter:router,useMock:true});
    await runner.init();
    const job=await runner.createJob({
      prompt:'Create 3000-row Excel benchmark',workspace,
      aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false,
    });
    const outDir=jobOutputDir(workspace,job.jobId);
    await fs.mkdir(outDir,{recursive:true});
    await fs.writeFile(path.join(outDir,'LinSuMi_Excel_Benchmark.xlsx'),buildTestXlsx({worksheetAutoFilter:false,tableAutoFilter:true}));

    const done=await runner.runJob(job.jobId);
    assert.equal(done.state,'completed');
    assert.equal(done.error,null);
    assert.ok(sessions[0].sessionFile.startsWith(path.join(dataDir,'pi-home','sessions')+path.sep),
      'Pi session belongs to Agent state, not installer root');
    assert.deepEqual(done.usage,{
      input_tokens:243235,output_tokens:8836,cached_input_tokens:228885,
    });
    // Verify workspace skill isolation and LINSUMI_PYTHON injection in bash spawnHook
    assert.equal(sessions[0].resourceLoader.options.noSkills,true);
    assert.deepEqual(sessions[0].resourceLoader.options.additionalSkillPaths,[path.join(workspace,'.agents','skills')]);
    const hooked=sessions[0].customTools[0].options.spawnHook({command:'echo',cwd:workspace,env:{PATH:'/usr/bin'}});
    assert.ok(hooked.env.LINSUMI_PYTHON.endsWith('python.exe')||hooked.env.LINSUMI_PYTHON.endsWith('python'));
    assert.ok(hooked.env.PATH.includes('/usr/bin'));

    // Verify tool.recovered event and tool-trace.jsonl rich diagnostics with secret redaction
    const events=runner.getEvents(job.jobId);
    const recoveredEvt=events.find(e=>e.type==='tool.recovered');
    assert.equal(recoveredEvt?.payload?.recoveredToolErrors,4);
    const traceRaw=await fs.readFile(path.join(runner.store.jobsDir,job.jobId,'tool-trace.jsonl'),'utf8');
    assert.ok(!traceRaw.includes(secretKey),'secret API key must be redacted from tool-trace.jsonl');
    const traceLines=traceRaw.trim().split('\n').map(l=>JSON.parse(l));
    const c1End=traceLines.find(r=>r.itemId==='c1'&&r.phase==='tool.completed');
    const c3End=traceLines.find(r=>r.itemId==='c3'&&r.phase==='tool.completed');
    const c7End=traceLines.find(r=>r.itemId==='c7'&&r.phase==='tool.completed');
    assert.equal(c1End.error.exitCode,127);
    assert.equal(c1End.error.timedOut,false);
    assert.match(c1End.error.detail,/command not found/);
    assert.equal(c3End.error.timedOut,true);
    assert.equal(c3End.error.exitCode,null);
    assert.equal(c7End.error.exitCode,1);
    assert.match(JSON.stringify(c7End.error.detail),/AF_UNIX/);

    // Verify artifact delivery uploads once and never duplicates
    let delivery={artifactPending:true,leaseGeneration:1,finished:true,artifactAttempts:0},uploads=0;
    const pc=Object.create(PcAgent.prototype);
    pc.delivery=async()=>structuredClone(delivery);
    pc.saveDelivery=async(_id,v)=>{delivery=structuredClone(v);};
    pc.runner=runner;
    pc.transport={uploadArtifact:async(_id,file)=>{uploads++;assert.equal(file.name,'LinSuMi_Excel_Benchmark.xlsx');return {ok:true};}};
    await pc.publishJobArtifacts(job.jobId);
    assert.equal(uploads,1);
    assert.equal(delivery.artifactPending,false);
    await pc.publishJobArtifacts(job.jobId);
    assert.equal(uploads,1);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Pi unrecovered tool error, model error, pending tool, cancellation, and unsafe resume are enforced',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-failures-'));
  try{
    const workspace=path.join(root,'ws'),dataDir=path.join(root,'data');
    await fs.mkdir(workspace,{recursive:true});

    // 1. Unrecovered tool error -> failed with PI_TOOL_FAILED, detail preserved, session unsafe
    const {sdk:sdkUnrec}=scriptedPiSdk(async({listener})=>{
      listener({type:'tool_execution_start',toolCallId:'u1',toolName:'bash',args:{command:'bad_cmd'}});
      listener({type:'tool_execution_end',toolCallId:'u1',isError:true,result:{
        content:[{type:'text',text:'SyntaxError: invalid syntax\n\nCommand exited with code 2'}],
        structuredContent:{output:'SyntaxError: invalid syntax',exit_code:2,truncated:false,wall_time_seconds:0.1}
      }});
      listener({type:'message_end',message:{role:'assistant',id:'m1',stopReason:'stop',content:[{type:'text',text:'I could not run the script.'}]}});
      listener({type:'agent_settled',aborted:false});
    });
    const piUnrec=new PiProvider({sdk:sdkUnrec,keys:{openai:'sk-test-key-unrecovered-1234567890'}});
    const runner1=new LocalJobRunner({dataDir:path.join(dataDir,'r1'),installRoot:root,providerRouter:new ProviderRouter({pi:piUnrec}),useMock:true});
    await runner1.init();
    const job1=await runner1.createJob({prompt:'Fail tool',workspace,aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false});
    const res1=await runner1.runJob(job1.jobId);
    assert.equal(res1.state,'failed');
    assert.equal(res1.errorCode,'PI_TOOL_FAILED');
    assert.match(res1.errorDetail||'',/SyntaxError: invalid syntax/);
    const ctx1=await piUnrec.createContext({workspace,installRoot:root,dataDir:path.join(dataDir,'r1'),model:'gpt-5.6-terra',aiProvider:'openai',remoteToolsEnabled:false});
    await assert.rejects(()=>piUnrec.runTurn({context:ctx1,prompt:'resume',thread:piUnrec.resumeThread(ctx1,res1.threadId)}),/PI_RESUME_UNSAFE/);
    await ctx1.close();

    // 2. Model error (stopReason: 'error') -> failed with PI_MODEL_TURN_FAILED
    const {sdk:sdkModelErr}=scriptedPiSdk(async({listener})=>{
      listener({type:'message_end',message:{role:'assistant',id:'m2',stopReason:'error',errorMessage:'Upstream rate limit exceeded Bearer secret-token-xyz',content:[]}});
      listener({type:'agent_settled',aborted:false});
    });
    const piModelErr=new PiProvider({sdk:sdkModelErr,keys:{openai:'sk-test-key-modelerr-1234567890'}});
    const runner2=new LocalJobRunner({dataDir:path.join(dataDir,'r2'),installRoot:root,providerRouter:new ProviderRouter({pi:piModelErr}),useMock:true});
    await runner2.init();
    const job2=await runner2.createJob({prompt:'Model error',workspace,aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false});
    const res2=await runner2.runJob(job2.jobId);
    assert.equal(res2.state,'failed');
    assert.equal(res2.errorCode,'PI_MODEL_TURN_FAILED');
    assert.ok(!String(res2.errorDetail||'').includes('secret-token-xyz'));

    // 3. Pending tool at end of turn -> failed with PI_TURN_INCOMPLETE & unsafe session
    const {sdk:sdkPending}=scriptedPiSdk(async({listener})=>{
      listener({type:'tool_execution_start',toolCallId:'p1',toolName:'bash',args:{command:'hang'}});
      listener({type:'agent_settled',aborted:false});
    });
    const piPending=new PiProvider({sdk:sdkPending,keys:{openai:'sk-test-key-pending-1234567890'}});
    const runner3=new LocalJobRunner({dataDir:path.join(dataDir,'r3'),installRoot:root,providerRouter:new ProviderRouter({pi:piPending}),useMock:true});
    await runner3.init();
    const job3=await runner3.createJob({prompt:'Pending tool',workspace,aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false});
    const res3=await runner3.runJob(job3.jobId);
    assert.equal(res3.state,'failed');
    assert.equal(res3.errorCode,'PI_TURN_INCOMPLETE');

    // 4. Cancel while running -> cancelled
    let runner4;
    const {sdk:sdkCancel}=scriptedPiSdk(async({listener})=>{
      await runner4.cancelJob(job4.jobId);
      listener({type:'agent_settled',aborted:true});
    });
    const piCancel=new PiProvider({sdk:sdkCancel,keys:{openai:'sk-test-key-cancel-1234567890'}});
    runner4=new LocalJobRunner({dataDir:path.join(dataDir,'r4'),installRoot:root,providerRouter:new ProviderRouter({pi:piCancel}),useMock:true});
    await runner4.init();
    const job4=await runner4.createJob({prompt:'Cancel me',workspace,aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false});
    await assert.rejects(()=>runner4.runJob(job4.jobId),/JOB_CANCELLED/);
    assert.equal(runner4.getJob(job4.jobId).state,'cancelled');
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Corrupt XLSX or Worksheet+Table AutoFilter conflict fails post-verify (VERIFY_FAILED) and blocks artifact upload',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-xlsx-verify-'));
  try{
    const workspace=path.join(root,'ws'),dataDir=path.join(root,'data');
    await fs.mkdir(workspace,{recursive:true});

    // Direct OpenXML unit checks
    const validFile=path.join(root,'valid.xlsx');
    const conflictFile=path.join(root,'conflict.xlsx');
    const dupColFile=path.join(root,'dupcol.xlsx');
    const corruptZip=path.join(root,'corrupt.xlsx');
    await fs.writeFile(validFile,buildTestXlsx({worksheetAutoFilter:false,tableAutoFilter:true}));
    await fs.writeFile(conflictFile,buildTestXlsx({worksheetAutoFilter:true,tableAutoFilter:true}));
    await fs.writeFile(dupColFile,buildTestXlsx({worksheetAutoFilter:false,tableAutoFilter:true,duplicateCol:true}));
    await fs.writeFile(corruptZip,'not-a-valid-zip-content-even-over-100-bytes-'.repeat(4));

    assert.deepEqual(verifyXlsxIntegrity(validFile),{ok:true});
    assert.equal(verifyXlsxIntegrity(conflictFile).ok,false);
    assert.equal(verifyXlsxIntegrity(conflictFile).reason,'xlsx_table_autofilter_conflict');
    assert.equal(verifyXlsxIntegrity(dupColFile).ok,false);
    assert.match(verifyXlsxIntegrity(dupColFile).reason,/xlsx_invalid_table_columns/);
    assert.equal(verifyXlsxIntegrity(corruptZip).ok,false);
    assert.equal(verifyXlsxIntegrity(corruptZip).reason,'xlsx_invalid_zip');

    // End-to-end Job Runner check: AI reports success, but output .xlsx has worksheet+table autoFilter conflict
    const {sdk}=scriptedPiSdk(async({listener})=>{
      listener({type:'message_end',message:{role:'assistant',id:'m-ok',stopReason:'stop',content:[{type:'text',text:'Created file.'}]}});
      listener({type:'agent_settled',aborted:false});
    });
    const pi=new PiProvider({sdk,keys:{openai:'sk-test-key-verify-1234567890'}});
    const runner=new LocalJobRunner({dataDir,installRoot:root,providerRouter:new ProviderRouter({pi}),useMock:true,enablePostVerification:true});
    await runner.init();
    const job=await runner.createJob({prompt:'Build conflicted excel',workspace,aiProvider:'openai',aiRuntime:'pi',model:'gpt-5.6-terra',remoteToolsEnabled:false});
    const outDir=jobOutputDir(workspace,job.jobId);
    await fs.mkdir(outDir,{recursive:true});
    await fs.writeFile(path.join(outDir,'LinSuMi_Excel_Benchmark.xlsx'),buildTestXlsx({worksheetAutoFilter:true,tableAutoFilter:true}));

    const finished=await runner.runJob(job.jobId);
    assert.equal(finished.state,'needs_review');
    assert.equal(finished.errorCode,'VERIFY_FAILED');
    assert.equal(finished.artifacts?.[0]?.reason,'xlsx_table_autofilter_conflict');

    // PcAgent must NOT upload artifacts when job state is needs_review / failed
    let uploads=0,delivery={artifactPending:true,leaseGeneration:1,finished:true,artifactAttempts:0};
    const pc=Object.create(PcAgent.prototype);
    pc.delivery=async()=>structuredClone(delivery);
    pc.saveDelivery=async(_id,v)=>{delivery=structuredClone(v);};
    pc.runner=runner;
    pc.transport={uploadArtifact:async()=>{uploads++;return {ok:true};}};
    await pc.publishJobArtifacts(job.jobId);
    assert.equal(uploads,0);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Pi unknown Excel output is published provisionally once without changing review status',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-unknown-output-'));
  try{
    const jobId=randomUUID(),workspace=path.join(root,'workspace');
    const dir=jobOutputDir(workspace,jobId);
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,'report.xlsx'),buildTestXlsx());
    const job={jobId,workspace,aiRuntime:'pi',state:'needs_review',
      errorCode:'EXCEL_VERIFY_UNKNOWN',verificationReport:{status:'UNKNOWN'},
      finishedAt:new Date().toISOString(),lastEventSeq:3};
    let delivery={artifactPending:false,provisionalOutputHandled:false,leaseGeneration:1,
      finished:true,ack:3,artifactAttempts:0},uploads=0,runs=0;
    const pc=Object.create(PcAgent.prototype);
    pc.delivery=async()=>structuredClone(delivery);
    pc.saveDelivery=async(_id,value)=>{delivery=structuredClone(value);};
    pc.runner={listJobs:()=>[job],getJob:()=>job,runJob:()=>{runs++;throw Error('NEVER_REEXECUTE');}};
    pc.transport={uploadArtifact:async(id,file,generation,options)=>{
      assert.equal(id,jobId);assert.equal(file.name,'report.xlsx');
      assert.equal(generation,1);assert.equal(options.provisional,true);uploads++;
    }};
    await pc.recover();
    assert.equal(uploads,1);
    assert.equal(delivery.artifactPending,false);
    assert.equal(delivery.provisionalOutputHandled,true);
    assert.equal(job.state,'needs_review');
    await pc.recover();
    assert.equal(uploads,1,'recovery never duplicates uploads');
    assert.equal(runs,0);

    // A corrupt XLSX must remain unavailable, even with an UNKNOWN semantic status.
    await fs.writeFile(path.join(dir,'report.xlsx'),Buffer.from('not a workbook'));
    delivery={artifactPending:true,provisionalOutputHandled:true,leaseGeneration:1,
      finished:true,ack:3,artifactAttempts:0};
    await pc.publishJobArtifacts(jobId);
    assert.equal(uploads,1);
    assert.equal(delivery.artifactError,'PROVISIONAL_OUTPUT_INVALID');
    assert.equal(delivery.artifactPending,false);

    job.errorCode='EXCEL_VERIFY_FAILED';
    delivery.artifactPending=true;
    await pc.publishJobArtifacts(jobId);
    assert.equal(uploads,1,'hard FAILs are never uploaded');
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
