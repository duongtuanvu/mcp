import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {ScreenHub} from '../src/screen-hub.mjs';
async function setup(){
 const hub=new ScreenHub();let time=1000;hub.now=()=>time;
 const id=randomUUID(),token='fixture-lease',headers={authorization:'Bearer '+token};
 const grant=(value=token,identity=id)=>hub.fetch(new Request('https://hub/grant',{method:'POST',body:JSON.stringify({token:value,identity})}));
 await grant();
 const view=(route,viewerId,method='GET')=>hub.fetch(new Request('https://hub/viewer/'+route,{method,headers:{'x-monitor-identity':id,...(viewerId?{'x-monitor-viewer':viewerId}:{})},...(method==='POST'?{body:JSON.stringify({viewerId})}:{})}));
 const demand=async()=>await (await hub.fetch(new Request('https://hub/agent/demand',{headers}))).json();
 const jpeg=new Uint8Array(40);jpeg.set([255,216,255]);jpeg.set([255,217],38);
 const frame=async(seq=1)=>await (await hub.fetch(new Request('https://hub/agent/frame',{method:'POST',headers:{...headers,'x-frame-sequence':String(seq)},body:jpeg}))).json();
 return {hub,id,token,headers,grant,view,demand,frame,time:value=>{time=value}};
}
test('bare GETs never start Live; Play is explicit and Pause drops late uploads',async()=>{
 const f=await setup(),v=randomUUID();assert.equal((await f.view('status')).status,200);assert.equal((await f.view('frame')).status,204);assert.equal((await f.demand()).viewing,false);assert.equal((await f.frame()).accepted,false);
 assert.equal((await f.view('play',v,'POST')).status,201);assert.equal((await f.demand()).viewing,true);assert.equal((await f.frame()).accepted,true);assert.equal((await f.view('frame',v)).status,200);assert.equal((await f.view('frame')).status,204,'frame requires the explicit viewer');
 assert.equal((await f.view('stop',v,'POST')).status,200);assert.equal(f.hub.frame,null);assert.equal((await f.demand()).viewing,false);assert.equal((await f.frame(2)).accepted,false);assert.equal((await f.view('frame',v)).status,204);
 assert.equal((await f.view('play',v,'POST')).status,409,'late Play cannot undo Pause');assert.equal((await f.view('play',randomUUID(),'POST')).status,201,'a new click can start again');
});
test('watchers expire; bare status cannot renew, and stopping one tab preserves another active viewer',async()=>{
 const f=await setup(),a=randomUUID(),b=randomUUID();await f.view('play',a,'POST');await f.view('play',b,'POST');await f.frame();await f.view('stop',a,'POST');assert.equal((await f.demand()).viewing,true);assert.equal((await f.view('frame',a)).status,204);assert.equal((await f.view('frame',b)).status,200);
 f.time(1006);assert.equal((await f.view('status',b)).status,200);f.time(1011);await f.view('status');assert.equal((await f.demand()).viewing,true,'valid viewer renewed');f.time(1016);await f.view('status');assert.equal((await f.demand()).viewing,false);assert.equal(f.hub.frame,null);assert.equal((await (await f.view('status',b)).json()).state,'stopped','expired id cannot re-arm');
});
test('Stop arriving before Play is authoritative; ownership recovery revokes all watchers and leases',async()=>{
 const f=await setup(),v=randomUUID();await f.view('stop',v,'POST');assert.equal((await f.view('play',v,'POST')).status,409);assert.equal((await f.demand()).viewing,false);
 await f.view('play',randomUUID(),'POST');await f.frame();await f.grant('new-lease','recovered-identity');assert.equal(f.hub.frame,null);assert.equal(f.hub.viewers.size,0);assert.equal((await f.hub.fetch(new Request('https://hub/agent/demand',{headers:f.headers}))).status,401);
});
test('in-flight upload is rejected after a renewed device lease',async()=>{
 const f=await setup(),v=randomUUID();await f.view('play',v,'POST');let release;const stream=new ReadableStream({start(controller){release=()=>{const bytes=new Uint8Array(40);bytes.set([255,216,255]);bytes.set([255,217],38);controller.enqueue(bytes);controller.close()}}});
 const uploading=f.hub.fetch(new Request('https://hub/agent/frame',{method:'POST',headers:{...f.headers,'x-frame-sequence':'1'},body:stream,duplex:'half'}));await f.grant('renewed');release();assert.equal((await uploading).status,401);assert.equal(f.hub.frame,null);
});
