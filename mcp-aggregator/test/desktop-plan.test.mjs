import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {runDesktopPythonPlan} from '../desktop-plan.mjs';

const dir=path.dirname(fileURLToPath(import.meta.url));
const script=path.resolve(dir,'../../desktop-mcp/plan_executor.py');
const python=[process.env.LINSUMI_PYTHON,process.env.PYTHON,'python3','python']
  .filter(Boolean).find(p=>spawnSync(p,['--version'],{windowsHide:true,timeout:3000}).status===0);

function plan(){
  return {version:1,target:{pid:42,hwnd:100},steps:[
    {id:'first',tool:'Click',arguments:{loc:[3,4]}},
    {id:'second',tool:'Type',arguments:{text:'Hello'}}
  ]};
}
function harness({pid=42,hwnd=100,fail=false,changeAfter=false}={}){
  let count=0,obs=0,guardCalls=0;
  return {
    get count(){return count;},
    get guardCalls(){return guardCalls;},
    guard(){guardCalls++;},
    async observe(){return {observationId:'test-obs-'+(++obs),foreground:{pid,hwnd}};},
    async act({tool}){
      count++;
      if(fail)throw Error('fake action failed');
      if(changeAfter)hwnd=200;
      return {actionCompleted:true,foreground:{pid,hwnd}};
    }
  };
}

test('Python plan runs two actions without model roundtrips',{skip:!python},async()=>{
  const host=harness();
  const report=await runDesktopPythonPlan({plan:plan(),python,script,...host});
  assert.equal(report.status,'completed');
  assert.deepEqual(report.completed,['first','second']);
  assert.equal(host.count,2);
});

test('Python plan refuses wrong foreground before action',{skip:!python},async()=>{
  const host=harness({pid:99});
  const report=await runDesktopPythonPlan({plan:plan(),python,script,...host});
  assert.equal(report.status,'stopped');
  assert.equal(report.stoppedAt,'first');
  assert.equal(host.count,0);
});

test('Python plan does not replay uncertain action',{skip:!python},async()=>{
  const host=harness({fail:true});
  const report=await runDesktopPythonPlan({plan:plan(),python,script,...host});
  assert.equal(report.status,'stopped');
  assert.equal(report.actionMayHaveExecuted,true);
  assert.equal(host.count,1);
});

test('Python plan blocks following steps after post-action window change',{skip:!python},async()=>{
  const host=harness({changeAfter:true});
  const report=await runDesktopPythonPlan({plan:plan(),python,script,...host});
  assert.equal(report.status,'stopped');
  assert.equal(report.reason,'POST_ACTION_WINDOW_CHANGED');
  assert.equal(host.count,1);
});

test('Python plan rejects code execution, not execute any action',{skip:!python},async()=>{
  const host=harness(),p=plan();
  p.steps[0].tool='Python';
  const report=await runDesktopPythonPlan({plan:p,python,script,...host});
  assert.equal(report.status,'rejected');
  assert.equal(host.count,0);
});

test('Python plan does not execute steps if host cancels',{skip:!python},async()=>{
  const host=harness(),p=plan();
  host.guard=()=>{throw Error('REMOTE_CANCELLED');};
  await assert.rejects(runDesktopPythonPlan({plan:p,python,script,...host}),/REMOTE_CANCELLED/);
  assert.equal(host.count,0);
});

test('Stop pressed DURING first action prevents any later desktop action',{skip:!python},async()=>{
  let calls=0,stopped=false;
  const host={
    guard(){if(stopped)throw Error('REMOTE_CANCELLED: test Stop');},
    async observe(){return {observationId:'stop-obs-'+calls,foreground:{pid:42,hwnd:100}};},
    async act(){
      calls++;
      if(calls===1)stopped=true; // Stop happens while first action is in flight.
      return {actionCompleted:true,foreground:{pid:42,hwnd:100}};
    }
  };
  await assert.rejects(runDesktopPythonPlan({plan:plan(),python,script,...host}),/REMOTE_CANCELLED/);
  assert.equal(calls,1,'step 2 must never run after Stop');
});

test('Desktop worker restart during an in-flight action aborts remaining steps',{skip:!python},async()=>{
  let calls=0,generation=1;
  const host={
    guard(){if(generation!==1)throw Error('DESKTOP_WORKER_RESTARTED');},
    async observe(){return {observationId:'restart-obs-'+calls,foreground:{pid:42,hwnd:100}};},
    async act(){calls++;generation=2;return {actionCompleted:true,foreground:{pid:42,hwnd:100}};}
  };
  await assert.rejects(runDesktopPythonPlan({plan:plan(),python,script,...host}),/DESKTOP_WORKER_RESTARTED/);
  assert.equal(calls,1,'worker restart must not replay any action');
});

test('Timeout kills Python batch and cannot dispatch later steps',{skip:!python},async()=>{
  let count=0;
  const host={
    guard(){},
    async observe(){return {observationId:'slow-obs-'+count,foreground:{pid:42,hwnd:100}};},
    async act(){
      count++;
      await new Promise(resolve=>setTimeout(resolve,250));
      return {actionCompleted:true,foreground:{pid:42,hwnd:100}};
    }
  };
  await assert.rejects(runDesktopPythonPlan({plan:plan(),python,script,...host,timeoutMs:100}),/DESKTOP_PLAN_TIMEOUT/);
  assert.ok(count<=1,'must not dispatch subsequent steps after timeout');
});
