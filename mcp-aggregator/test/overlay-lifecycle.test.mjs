import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm,access} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIR=path.dirname(fileURLToPath(import.meta.url));
const MAIN=path.resolve(DIR,'../server.mjs');
const FIXTURE=path.join(DIR,'fake-child.mjs');
const OVERLAY=path.join(DIR,'overlay-child.mjs');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('overlay Stop cancels only the current control; a later Observe resumes',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'mcp-overlay-lifecycle-'));
  const config=path.join(dir,'children.json');
  const stopFile=path.join(dir,'overlay-stopped');
  await writeFile(config,JSON.stringify({
    local:{command:process.execPath,args:[FIXTURE,'local']},
    desktop:{command:process.execPath,args:[FIXTURE,'desktop']},
  }));
  const proc=spawn(process.execPath,[MAIN],{
    env:{...process.env,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_OVERLAY:'1',
      MCP_AGGREGATOR_TEST_CONFIG:config,MCP_OVERLAY_PYTHON:process.execPath,
      MCP_OVERLAY_TEST_SCRIPT:OVERLAY,MCP_OVERLAY_TEST_STOP_FILE:stopFile,MCP_OVERLAY_IDLE_MS:'150',
      MCP_FAKE_DESKTOP_DELAY_MS:'80'},
    stdio:['pipe','pipe','pipe'],
  });
  let seq=0,stderr='';
  const pending=new Map();
  proc.stderr.on('data',data=>stderr+=data);
  createInterface({input:proc.stdout}).on('line',line=>{
    let packet;try{packet=JSON.parse(line);}catch{return;}
    const slot=pending.get(packet.id);
    if(slot){pending.delete(packet.id);clearTimeout(slot.timer);slot.resolve(packet);}
  });
  const rpc=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`${method} timed out: ${stderr}`));},8000);
    pending.set(id,{resolve,reject,timer});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  });
  const call=name=>rpc('tools/call',{name,arguments:{}});
  const status=async()=>(await call('remote__Status')).result.structuredContent;
  try{
    await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'overlay-test',version:'1'}});
    assert.equal((await status()).active,false);
    assert.equal((await call('git_status')).error.code,-32602);
    await call('desktop__Health');
    assert.equal((await status()).active,false,'rejected file call and health must not show overlay');
    const interrupted=await Promise.all([call('desktop__Observe'),call('desktop__Observe')]);
    assert.ok(interrupted.every(item=>/cancelled|stopped/i.test(item.error?.message||'')),'in-flight and queued calls are cancelled');
    await access(stopFile);
    await delay(100);
    assert.equal((await status()).active,false,'Stop hides the overlay');
    assert.equal((await call('desktop__Observe')).result.content.at(-1).type,'image');
    assert.equal((await status()).active,true,'new remote observation resumes automatically');
    assert.equal((await call('remote__Finish')).result.structuredContent.active,false,'Finish hides overlay promptly');
    await call('desktop__Observe');
    assert.equal((await status()).active,true,'later remote work shows overlay again');
    await delay(250);
    assert.equal((await status()).active,false,'idle fallback hides overlay');
    await call('desktop__Observe');
    assert.equal((await status()).active,true);
  }finally{
    proc.kill('SIGTERM');
    await rm(dir,{recursive:true,force:true});
  }
});
