import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {AiConnectionHub} from '../src/ai-connection-hub.mjs';
import {makeEnv,seedUser,seedDevice,req} from './live-fixture.mjs';
import {createScreenAgent} from '../client/screen-agent.mjs';
import {startScreenControl,writeControlFile} from '../client/screen-control.mjs';
import {forwardScreenCommand} from '../../extensions/ai-runner-v4/client/screen-bridge.mjs';

function socket(role){
  let attachment={role,id:randomUUID()};
  const received=[];
  return {
    readyState:1,received,
    send(payload){received.push(JSON.parse(payload));},
    deserializeAttachment(){return attachment;},
    serializeAttachment(value){attachment={...value};},
  };
}
function hubWith(agent,viewer){
  const sockets={agent:agent?[agent]:[],viewer:viewer?[viewer]:[]};
  const state={getWebSockets:tag=>sockets[tag]||[],acceptWebSocket(){}};
  return {hub:new AiConnectionHub(state),sockets};
}
const start=(viewerId=randomUUID())=>({type:'screen.start',sessionId:viewerId,viewerId});

test('screen signaling reaches only the owned PC and dies with the viewer',async()=>{
  const agent=socket('agent'),viewer=socket('viewer'),otherViewer=socket('viewer');
  const {hub,sockets}=hubWith(agent,viewer);
  sockets.viewer.push(otherViewer);
  const other=hubWith(socket('agent'),socket('viewer'));
  const command=start();
  await hub.webSocketMessage(viewer,JSON.stringify(command));
  await other.hub.webSocketMessage(other.sockets.viewer[0],JSON.stringify({type:'screen.ice',sessionId:command.sessionId,viewerId:command.viewerId,candidate:'10.1.1.1'}));
  await hub.webSocketMessage(viewer,JSON.stringify({...command,candidate:'10.9.9.9',sdp:'v=0'}));
  await hub.webSocketMessage(otherViewer,JSON.stringify({type:'screen.stop',sessionId:command.sessionId,viewerId:command.viewerId}));
  await hub.webSocketMessage(viewer,JSON.stringify({type:'screen.ready',sessionId:command.sessionId,viewerId:command.viewerId,state:'sharing'}));
  assert.deepEqual(agent.received.map(item=>item.type),['screen.start']);
  assert.equal(other.sockets.agent[0].received.length,0,'another PC receives nothing');
  assert.equal(otherViewer.received.some(item=>item.type==='screen.start'),false);
  assert.deepEqual(viewer.received[0],{type:'screen.viewer.joined',sessionId:command.sessionId,viewerId:command.viewerId});
  await hub.webSocketMessage(agent,JSON.stringify({type:'screen.ready',sessionId:command.sessionId,viewerId:command.viewerId,state:'sharing'}));
  await hub.webSocketMessage(agent,JSON.stringify({type:'screen.error',sessionId:command.sessionId,viewerId:command.viewerId,code:'<script>'}));
  assert.equal(viewer.received.at(-1).type,'screen.ready');
  assert.equal(otherViewer.received.some(item=>item.type==='screen.ready'),false);
  sockets.viewer.shift();
  await hub.webSocketClose(viewer);
  assert.equal(agent.received.filter(item=>item.type==='screen.stop').length,1);
  assert.equal(hub.readSessions(viewer).length,0);
});

test('expired and replayed screen sessions are not kept or applied across viewers',async()=>{
  const agent=socket('agent'),viewer=socket('viewer');
  const {hub}=hubWith(agent,viewer);
  let now=1_000_000;
  hub.nowMs=()=>now;
  const command=start();
  await hub.webSocketMessage(viewer,JSON.stringify(command));
  await hub.webSocketMessage(viewer,JSON.stringify(command));
  assert.equal(hub.readSessions(viewer).length,1,'replay renews one session');
  assert.equal(agent.received.filter(item=>item.type==='screen.start').length,2);
  now+=91_000;
  hub.expireSessions();
  assert.equal(hub.readSessions(viewer).length,0);
  assert.equal(agent.received.at(-1).type,'screen.stop');
  const fresh=socket('agent');
  hub.state.getWebSockets=tag=>tag==='agent'?[fresh]:[viewer];
  hub.resyncScreen();
  assert.equal(fresh.received.length,0,'expired session is not restored after reconnect');
});

test('screen control rate limit and offline PC do not create extra sessions',async()=>{
  const viewer=socket('viewer');
  const {hub}=hubWith(null,viewer);
  const first=start();
  await hub.webSocketMessage(viewer,JSON.stringify(first));
  assert.equal(viewer.received.at(-1).code,'pc_offline');
  for(let i=0;i<10;i++)await hub.webSocketMessage(viewer,JSON.stringify({type:'screen.keepalive',sessionId:first.sessionId,viewerId:first.viewerId}));
  const blocked=start();
  await hub.webSocketMessage(viewer,JSON.stringify(blocked));
  assert.equal(hub.readSessions(viewer).some(item=>item.sessionId===blocked.sessionId),false);
});

test('authorized Play relays start and Stop relays stop without a demand poll',async()=>{
  const env=makeEnv();
  try{
    const owner=seedUser(env,'relay-owner'),pc=seedDevice(env,owner),stranger=seedDevice(env,owner);
    const sent=[],foreign=[];
    const agent={readyState:1,send(payload){sent.push(JSON.parse(payload));},deserializeAttachment:()=>({role:'agent'})};
    const other={readyState:1,send(payload){foreign.push(JSON.parse(payload));},deserializeAttachment:()=>({role:'agent'})};
    const hubs=new Map();
    const screen=new Map();
    env.SCREEN_HUB={idFromName:id=>id,get(id){if(!screen.has(id))screen.set(id,{fetch:async request=>new Response(JSON.stringify({ok:true}),{status:new URL(request.url).pathname.endsWith('/stop')?200:201,headers:{'content-type':'application/json'}})});return screen.get(id);}};
    env.AI_CONNECTION_HUB={idFromName:id=>id,get(id){
      if(!hubs.has(id)){
        const inner=new AiConnectionHub({getWebSockets:tag=>tag==='agent'?[id===pc.logicalDeviceId?agent:other]:[],acceptWebSocket(){}});
        hubs.set(id,{fetch:(input,init)=>inner.fetch(new Request(input,init))});
      }
      return hubs.get(id);
    }};
    const viewerId=randomUUID();
    assert.equal((await req(env,'/api/screen/'+pc.logicalDeviceId+'/play',{method:'POST',body:{viewerId},cookie:owner.cookie})).status,201);
    assert.deepEqual(sent,[{type:'screen.start',sessionId:viewerId,viewerId}]);
    assert.equal(foreign.length,0);
    assert.equal((await req(env,'/api/screen/'+pc.logicalDeviceId+'/stop',{method:'POST',body:{viewerId},cookie:owner.cookie})).status,200);
    assert.equal(sent.at(-1).type,'screen.stop');
    assert.equal(foreign.length,0);
    assert.equal(stranger.logicalDeviceId===pc.logicalDeviceId,false);
  }finally{env.DB.sqlite.close();}
});

test('idle screen agent makes no cloud request until a viewer starts it',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-screen-'));
  const calls=[];
  try{
    const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    await fs.mkdir(path.join(root,'extensions','secrets'),{recursive:true});
    await fs.writeFile(path.join(root,'extensions','secrets','device.json'),JSON.stringify({deviceId:randomUUID(),privateKeyPem:pair.privateKey.export({format:'pem',type:'pkcs8'})}));
    const fetchFn=async(url,init)=>{
      calls.push(String(url));
      const target=String(url);
      if(target.endsWith('/api/screen/lease'))return new Response(JSON.stringify({deviceId:randomUUID(),token:'t',expiresAt:Math.floor(Date.now()/1000)+60}),{status:201});
      if(init?.method==='POST'&&target.includes('/frame'))return new Response(JSON.stringify({accepted:true}),{status:200});
      return new Response(JSON.stringify({ok:true}),{status:200});
    };
    let captures=0;
    const agent=createScreenAgent({root,fetchFn,readConsent:async()=>({enabled:true,screen:true,url:'https://monitor.test'}),stateStore:{read:async()=>({accountReady:true}),write:async()=>{}},bootstrap:async()=>{throw Error('bootstrap');},captureDriver:{capture:async()=>{captures++;return {state:'sharing',jpegBase64:Buffer.from([255,216,255,217]).toString('base64')};},close(){}}});
    for(let i=0;i<60;i++)await agent.tick();
    assert.equal(calls.length,0,'idle hour-equivalent ticks stay silent');
    assert.equal(captures,0);
    const parked=createScreenAgent({root,fetchFn,readConsent:async()=>({enabled:true,screen:true,url:'https://monitor.test'}),stateStore:{read:async()=>({accountReady:true}),write:async()=>{}},bootstrap:async()=>{throw Error('bootstrap');},captureDriver:{capture:async()=>{throw Error('idle capture');},close(){}}});
    const running=parked.run();
    await parked.stop();
    await running;
    assert.equal(calls.length,0,'event loop idle does not poll demand');
    const session=start();
    assert.equal((await agent.handleControl(session)).ok,true);
    await agent.tick();
    assert.equal(captures,1);
    assert.equal(calls.some(url=>url.includes('/api/screen/agent/demand')),false);
    assert.equal(calls.some(url=>url.includes('/api/screen/lease')),true);
    assert.equal(calls.some(url=>url.includes('/frame')),true);
    await agent.handleControl({type:'screen.stop',sessionId:session.sessionId,viewerId:session.viewerId});
    const before=captures;
    await agent.tick();
    assert.equal(captures,before);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('loopback screen control rejects bad tokens and forwards one command',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-ipc-'));
  const seen=[];
  const control=await startScreenControl({onCommand:message=>{seen.push(message);return {ok:true,state:'ready'};}});
  try{
    await writeControlFile(root,control);
    const denied=await fetch('http://127.0.0.1:'+control.port+'/control',{method:'POST',headers:{authorization:'Bearer '+'ab'.repeat(32),'content-type':'application/json'},body:'{}'});
    assert.equal(denied.status,401);
    const session=start();
    const forwarded=await forwardScreenCommand({root,message:session});
    assert.equal(forwarded.state,'ready');
    assert.deepEqual(seen,[session]);
    const raw=await fs.readFile(path.join(root,'runtime','monitor','screen-control.json'),'utf8');
    assert.equal(raw.includes('screen.start'),false);
  }finally{control.server.close();await fs.rm(root,{recursive:true,force:true});}
});
