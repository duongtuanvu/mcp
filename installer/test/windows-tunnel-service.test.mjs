import test from 'node:test';
import assert from 'node:assert/strict';
import {windowsServiceName,inspectWindowsTunnelService,selectHttpsRuntime,ensureWindowsTunnelService} from '../windows-tunnel-service.mjs';

function fakeSc({installed=true,state='RUNNING',startFails=false}={}){
  const calls=[];
  const run=(file,args)=>{
    assert.equal(file,'sc.exe');
    calls.push(args.join(' '));
    if(args[0]==='start'){
      if(startFails)return {status:5,stdout:'Access is denied',stderr:''};
      state='RUNNING';
      return {status:0,stdout:'STATE : 2 START_PENDING',stderr:''};
    }
    if(!installed)return {status:1060,stdout:'[SC] OpenService FAILED 1060',stderr:''};
    return {status:0,stdout:'SERVICE_NAME: '+args[1]+'\n        STATE              : '+(state==='RUNNING'?'4':'1')+'  '+state,stderr:''};
  };
  return {run,calls};
}

for(const [provider,serviceName] of [['cloudflare','Cloudflared'],['ngrok','ngrok']]){
  test(provider+': explicitly managed tunnel coexists with Windows Service',()=>{
    const mock=fakeSc();
    const service=inspectWindowsTunnelService(provider,{platform:'win32',run:mock.run});
    assert.equal(service.name,serviceName);
    assert.equal(service.state,'RUNNING');
    assert.equal(selectHttpsRuntime('managed',service),'managed');
    assert.equal(selectHttpsRuntime('service',service),'service');
    assert.equal(selectHttpsRuntime(undefined,service),'service');
    assert.deepEqual(mock.calls,['query '+serviceName]);
  });
  test(provider+': starts stopped Windows Service',async()=>{
    const mock=fakeSc({state:'STOPPED'});
    const result=await ensureWindowsTunnelService(provider,{platform:'win32',run:mock.run,wait:async()=>{},polls:2});
    assert.equal(result.state,'RUNNING');
    assert.deepEqual(mock.calls,['query '+serviceName,'start '+serviceName,'query '+serviceName]);
  });
  test(provider+': does not start MCP tunnel on service startup failure',async()=>{
    const mock=fakeSc({state:'STOPPED',startFails:true});
    await assert.rejects(()=>ensureWindowsTunnelService(provider,{platform:'win32',run:mock.run,wait:async()=>{}}),/Unable to start Windows service/);
  });
  test(provider+': detects service not installed, managed fallback only when requested',()=>{
    const mock=fakeSc({installed:false});
    const state=inspectWindowsTunnelService(provider,{platform:'win32',run:mock.run});
    assert.equal(state.installed,false);
    assert.equal(selectHttpsRuntime('managed',state),'managed');
    assert.throws(()=>selectHttpsRuntime('service',state),/not found/);
  });
}
test('Unrecognized Windows service status fails closed',()=>{
  const run=()=>({status:5,stdout:'Access is denied',stderr:''});
  assert.throws(()=>inspectWindowsTunnelService('ngrok',{platform:'win32',run}),/Cannot determine/);
});
test('Linux does not probe Windows service',()=>{
  const state=inspectWindowsTunnelService('cloudflare',{platform:'linux',run:()=>{throw Error('must not run');}});
  assert.equal(state.installed,false);
  assert.equal(selectHttpsRuntime('managed',state),'managed');
});
test('Unknown provider is rejected',()=>assert.throws(()=>windowsServiceName('unknown'),/Unsupported/));
