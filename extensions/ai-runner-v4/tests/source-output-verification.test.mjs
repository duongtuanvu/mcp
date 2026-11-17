import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { prepareExcelSourceBaseline, verifyExcelSourceOutput } from '../lib/source-output-verification.mjs';
const PYTHON = process.env.LINSUMI_TEST_PYTHON || 'python';

async function fixture(fn) {
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-src-out-'));
 const jobId=randomUUID(),ws=path.join(root,'ws'),dataDir=path.join(root,'store');
 const attachments=path.join(ws,'attachments',jobId),output=path.join(ws,'outputs',jobId);
 await Promise.all([fs.mkdir(attachments,{recursive:true}),fs.mkdir(output,{recursive:true})]);
 const source=path.join(attachments,'base.xlsx');
 const result=path.join(output,'final.xlsx');
 const py=String.raw`from openpyxl import Workbook,load_workbook
import sys
w=Workbook();s=w.active;s.title='Balance Sheet';s.append(['Item','Size','NEED QTY']);s.append(['Label','M',100]);w.save(sys.argv[1]);w.save(sys.argv[2])
r=load_workbook(sys.argv[2]);r['Balance Sheet']['C2']=120;r.save(sys.argv[2])`;
 const p=spawnSync(PYTHON,['-c',py,source,result],{encoding:'utf8'});
 assert.equal(p.status,0,p.stderr);
 const job={jobId,workspace:ws,prompt:'Update Balance Sheet in Excel',verify:{sourceComparison:{
  version:1,sourceFile:'base.xlsx',outputFile:'final.xlsx',coverageAttested:true,
  expectations:[{type:'cell_equals',sheet:'Balance Sheet',cell:'C2',value:120}],requireChanges:true
 }}};
 try { await fn({job,source,result,dataDir,root}); } finally {await fs.rm(root,{recursive:true,force:true});}
}

test('immutable source snapshot outside workspace enables independent PASS',async()=>{
 await fixture(async({job,source,dataDir})=>{
  job.sourceBaseline=await prepareExcelSourceBaseline(job,dataDir);
  assert.ok(job.sourceBaseline.directory.startsWith(dataDir));
  const report=await verifyExcelSourceOutput(job,{pythonExecutable:PYTHON});
  assert.equal(report.status,'PASS',JSON.stringify(report));
  const again=await prepareExcelSourceBaseline(job,dataDir);
  assert.deepEqual(again.files,job.sourceBaseline.files);
 });
});

test('source modification after snapshot causes explicit FAIL',async()=>{
 await fixture(async({job,source,dataDir})=>{
  job.sourceBaseline=await prepareExcelSourceBaseline(job,dataDir);
  await fs.appendFile(source,'\n');
  const report=await verifyExcelSourceOutput(job,{pythonExecutable:PYTHON});
  assert.equal(report.status,'FAIL');
  assert.equal(report.checks[0].code,'SOURCE_ATTACHMENT_CHANGED');
 });
});

test('tampered private baseline is rejected before verification',async()=>{
 await fixture(async({job,dataDir})=>{
  job.sourceBaseline=await prepareExcelSourceBaseline(job,dataDir);
  await fs.appendFile(path.join(job.sourceBaseline.directory,'base.xlsx'),'tamper');
  const report=await verifyExcelSourceOutput(job,{pythonExecutable:PYTHON});
  assert.equal(report.status,'FAIL');
  assert.equal(report.checks[0].code,'SOURCE_BASELINE_TAMPERED');
 });
});

test('without trusted contract, valid-looking edited file stays UNKNOWN',async()=>{
 await fixture(async({job,dataDir})=>{
  job.verify={};
  job.sourceBaseline=await prepareExcelSourceBaseline(job,dataDir);
  const report=await verifyExcelSourceOutput(job,{pythonExecutable:PYTHON});
  assert.equal(report.status,'UNKNOWN',JSON.stringify(report));
  assert.ok(report.checks.some(x=>x.code==='CONTRACT_MISSING_OR_UNSUPPORTED'));
 });
});
