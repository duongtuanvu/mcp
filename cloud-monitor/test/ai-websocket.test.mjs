import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import { AiConnectionHub } from '../src/ai-connection-hub.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';

function fakeHub(){
  const sockets={agent:[],viewer:[]};
  const state={getWebSockets:tag=>sockets[tag],acceptWebSocket:(ws,tags)=>sockets[tags[0]].push(ws)};
  const hub=new AiConnectionHub(state);
  const received=[];
  const viewer={
    readyState:1,
    send:msg=>received.push(JSON.parse(msg)),
    deserializeAttachment:()=>({role:'viewer'}),
  };
  sockets.viewer.push(viewer);
  const agent={
    readyState:1,
    send:payload=>{
      const data=JSON.parse(payload);
      if(data.type==='job.available'){
        queueMicrotask(()=>hub.webSocketMessage(agent,JSON.stringify({type:'job.ack',jobId:data.jobId})));
      }
    },
    deserializeAttachment:()=>({role:'agent'}),
  };
  return {hub,sockets,viewer,agent,received};
}
const dispatch=(hub,jobId)=>hub.fetch(new Request('https://hub.internal/dispatch',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jobId})
}));
test('hibernating DO dispatches only to connected agent and requires its ACK',async()=>{
  const f=fakeHub(),jobId=randomUUID();
  assert.deepEqual(await (await f.hub.fetch(new Request('https://hub.internal/status'))).json(),{online:false});
  assert.equal((await dispatch(f.hub,jobId)).status,409,'offline cannot accept prompt');
  f.sockets.agent.push(f.agent);
  const res=await dispatch(f.hub,jobId);
  assert.equal(res.status,200);
  assert.equal((await res.json()).acknowledged,true);
  assert.equal(f.hub.pending.size,0);
  await f.hub.fetch(new Request('https://hub.internal/broadcast',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'job.completed',jobId})}));
  assert.deepEqual(f.received.at(-1),{type:'job.completed',jobId});
  // Closing just the viewer must not affect the remote Codex execution.
  f.sockets.viewer.pop();
  assert.deepEqual(await (await f.hub.fetch(new Request('https://hub.internal/status'))).json(),{online:true});
});
test('new Agent retires every old socket and dispatches to latest while close is pending',async()=>{
  const f=fakeHub(),jobId=randomUUID(),closed=[],staleMessages=[];
  const future=Date.now()+5000;
  const stale=connectedAt=>({
    readyState:1,
    deserializeAttachment:()=>({role:'agent',connectedAt,id:randomUUID()}),
    close:code=>closed.push(code), // Simulate asynchronous close: still OPEN.
    send:raw=>staleMessages.push(JSON.parse(raw)),
  });
  f.sockets.agent.push(stale(future),stale(future+1));
  let attachment;
  const newest={
    readyState:1,
    serializeAttachment:value=>{attachment=value;},
    deserializeAttachment:()=>attachment,
    send:raw=>{
      const message=JSON.parse(raw);
      if(message.type==='job.available')
        queueMicrotask(()=>f.hub.webSocketMessage(newest,JSON.stringify({type:'job.ack',jobId:message.jobId})));
    },
  };
  const retired=f.hub.acceptAgent(newest,randomUUID());
  assert.equal(retired,2);
  assert.deepEqual(closed,[4001,4001]);
  assert.ok(attachment.connectedAt>future+1);
  assert.equal(f.hub.agent(),newest);
  assert.equal(f.sockets.viewer.length,1,'Viewer sockets are untouched');
  const response=await dispatch(f.hub,jobId);
  assert.equal(response.status,200);
  assert.deepEqual(staleMessages,[],'Job must never be delivered to a replaced socket');
});
test('cancel is delivered to the signed device Agent, not falsely confirmed to viewers',async()=>{
  const f=fakeHub(),jobId=randomUUID(),frames=[];
  const request=()=>f.hub.fetch(new Request('https://hub.internal/cancel',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jobId}),
  }));
  assert.deepEqual(await (await request()).json(),{ok:true,delivered:false});
  f.agent.send=message=>frames.push(JSON.parse(message));
  f.sockets.agent.push(f.agent);
  assert.deepEqual(await (await request()).json(),{ok:true,delivered:true});
  assert.deepEqual(frames,[{type:'job.cancel',jobId}]);
  assert.deepEqual(f.received,[],'the viewer must not see an Agent-only control frame');
});
test('viewer cannot impersonate the signed agent ACK',async()=>{
  const f=fakeHub(),jobId=randomUUID();
  f.sockets.agent.push(f.agent);
  f.agent.send=()=>{}; // no agent ACK yet
  const pending=dispatch(f.hub,jobId);
  await new Promise(resolve=>setTimeout(resolve,0));
  await f.hub.webSocketMessage(f.viewer,JSON.stringify({type:'job.ack',jobId}));
  assert.equal(f.hub.pending.has(jobId),true);
  f.sockets.agent.pop();
  await f.hub.webSocketClose(f.agent);
  assert.equal((await pending).status,409,'lost WS cannot report delivery');
});
test('CloudJobTransport uses signed WS ticket and never polls /claim while idle',async t=>{
  const original=globalThis.WebSocket,seen=[];
  class FakeSocket {
    static OPEN=1;
    constructor(url){
      seen.push(url);
      this.readyState=0;
      this.handlers=new Map();
      queueMicrotask(()=>{
        this.readyState=1;this.emit('open');
        this.emit('message',{data:JSON.stringify({type:'job.available',jobId:randomUUID()})});
      });
    }
    addEventListener(name,cb){this.handlers.set(name,cb);}
    emit(name,value){this.handlers.get(name)?.(value);}
    send(text){
      const frame=JSON.parse(text);
      seen.push(frame);
      if(frame.type==='job.ack'||frame.type==='job.nack')
        queueMicrotask(()=>{this.readyState=3;this.emit('close',{code:1000});});
    }
    close(){this.readyState=3;this.emit('close',{code:1000});}
  }
  globalThis.WebSocket=FakeSocket;
  t.after(()=>{globalThis.WebSocket=original;});
  const keypair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const transport=new CloudJobTransport({monitorBaseUrl:'https://staging.example.test',identity:{deviceId:randomUUID(),privateKeyPem:keypair.privateKey.export({format:'pem',type:'pkcs8'})}});
  transport.ensureSession=async()=>{transport.sessionToken='session';};
  transport.post=async(path)=>{seen.push(path);return {ticket:'f'.repeat(64)};};
  const called=[];
  const answer=await transport.openJobSocket({onJob:async id=>{called.push(id);return true;}});
  assert.equal(answer,undefined);
  assert.equal(called.length,1);
  assert.ok(seen.find(v=>typeof v==='string'&&v.startsWith('wss://staging.example.test/api/ai/ws/agent?ticket=')));
  assert.ok(seen.find(v=>v?.type==='job.received'),'PC sends receipt before claim');
  assert.ok(seen.find(v=>v?.type==='job.ack'));
  assert.ok(seen.findIndex(v=>v?.type==='job.received')<seen.findIndex(v=>v?.type==='job.ack'));
  assert.equal(seen.some(v=>typeof v==='string'&&v.includes('/claim')),false);
});

test('receipt identifies the socket but does not satisfy delivery ACK',async()=>{
  const f=fakeHub(),jobId=randomUUID(),connectionId=randomUUID();
  f.agent.deserializeAttachment=()=>({role:'agent',id:connectionId});
  f.agent.send=raw=>{
    const frame=JSON.parse(raw);
    if(frame.type==='job.available')
      queueMicrotask(async()=>{
        await f.hub.webSocketMessage(f.agent,JSON.stringify({type:'job.received',jobId}));
        f.sockets.agent.pop();
        await f.hub.webSocketClose(f.agent);
      });
  };
  f.sockets.agent.push(f.agent);
  const result=await dispatch(f.hub,jobId);
  assert.equal(result.status,409);
  const data=await result.json();
  assert.equal(data.error,'delivery_unconfirmed');
  assert.equal(data.deliveryTrace.frameReceived,true);
  assert.equal(data.deliveryTrace.connectionId,connectionId);
  assert.equal(data.deliveryTrace.result,'disconnect');
  assert.equal(f.hub.pending.size,0);
});

test('viewer cannot impersonate an Agent receipt',async()=>{
  const f=fakeHub(),jobId=randomUUID();
  f.agent.send=()=>{};
  f.sockets.agent.push(f.agent);
  const pending=dispatch(f.hub,jobId);
  await new Promise(resolve=>setTimeout(resolve,0));
  await f.hub.webSocketMessage(f.viewer,JSON.stringify({type:'job.received',jobId}));
  assert.equal(f.hub.pending.get(jobId).receivedAt,null);
  f.sockets.agent.pop();
  await f.hub.webSocketClose(f.agent);
  const data=await (await pending).json();
  assert.equal(data.deliveryTrace.frameReceived,false);
});



test('live viewer receives Pi progress and Codex/Claude business activity, not raw prompts',async()=>{
 const f=fakeHub(),jobId=randomUUID();f.sockets.agent.push(f.agent);
 await f.hub.webSocketMessage(f.agent,JSON.stringify({type:'job.logs',jobId,events:[
  {seq:1,type:'work.plan',at:'2026-11-18T05:17:16Z',payload:{
    steps:[{id:'s1',title:'tạo dữ liệu đơn hàng 12 tháng'}],prompt:'PRIVATE_PROMPT'}},
  {seq:2,type:'work.step',at:'2026-11-18T05:17:17Z',payload:{
    id:'s1',status:'started',raw:'PRIVATE_RESULT'}},
  {seq:3,type:'tool.started',at:'2026-11-18T05:17:18Z',payload:{
    toolCallId:'c1',tool:'file_edit',runtime:'codex',
    activity:{category:'file',action:'create',target:'Sales.xlsx'},raw:'PRIVATE_COMMAND'}},
  {seq:4,type:'tool.completed',at:'2026-11-18T05:17:19Z',payload:{
    toolCallId:'c2',tool:'browser',runtime:'claude',
    activity:{category:'browser',action:'open',target:'example.org'}}},
  {seq:5,type:'agent.message',payload:{preview:'PRIVATE_MODEL_TEXT'}}
 ]}));
 assert.equal(f.received.length,1);
 const events=f.received[0].events;
 assert.deepEqual(events.map(e=>e.type),['work.plan','work.step','tool.started','tool.completed']);
 assert.deepEqual(events[0].payload,{steps:[{id:'s1',title:'tạo dữ liệu đơn hàng 12 tháng'}]});
 assert.deepEqual(events[1].payload,{id:'s1',status:'started'});
 assert.deepEqual(events[2].payload.activity,{category:'file',action:'create',target:'Sales.xlsx',sheet:''});
 assert.doesNotMatch(JSON.stringify(events),/PRIVATE_/);
 await f.hub.webSocketMessage(f.agent,JSON.stringify({type:'job.logs',jobId,events:[
  {seq:6,type:'work.plan',payload:{steps:[{id:'s2',title:'kiểm tra token=secret_example'}]}}
 ]}));
 assert.doesNotMatch(JSON.stringify(f.received.at(-1)),/secret_example/);
 assert.match(JSON.stringify(f.received.at(-1)),/REDACTED/);
});

test('Agent streams bounded progress in small frames without token traces',()=>{
 const old=globalThis.WebSocket;globalThis.WebSocket={OPEN:1};
 try{
  const transport=new CloudJobTransport({monitorBaseUrl:'https://example.org',identity:{}});
  const frames=[];transport.liveSocket={readyState:1,send:s=>frames.push(JSON.parse(s))};transport.liveViewerCount=1;
  const events=[{seq:1,type:'work.plan',at:'2026-11-18T05:00:00Z',
      payload:{steps:[{id:'s1',title:'tạo báo cáo Excel'}],raw:'PRIVATE_DATA'}},
    ...Array.from({length:24},(_,i)=>({seq:i+2,type:'tool.started',at:'2026-11-18T05:00:01Z',
      payload:{toolCallId:'call-'+i,tool:'bash',runtime:'pi',
      activity:{category:'technical',action:'execute'},raw:'PRIVATE_DATA'}})),
    {seq:26,type:'agent.message',payload:{preview:'PRIVATE_DATA'}}];
  assert.equal(transport.sendLiveEvents(randomUUID(),events),true);
  assert.equal(frames.length,3);
  assert.deepEqual(frames.flatMap(f=>f.events.map(e=>e.seq)),Array.from({length:25},(_,i)=>i+1));
  assert.ok(frames.every(f=>f.events.length<=10));
  assert.deepEqual(frames[0].events[0].payload.steps,[{id:'s1',title:'tạo báo cáo Excel'}]);
  assert.doesNotMatch(JSON.stringify(frames),/PRIVATE_DATA|agent\.message/);
 }finally{globalThis.WebSocket=old;}
});
