import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityTracker,classifyClientName} from '../client/activity-tracker.mjs';
const url='https://monitor.test';
function harness(initial){let preference=initial;const events=[];const tracker=createActivityTracker({root:'test-root',readConsent:async()=>preference,reporterFactory:()=>({emit:async e=>{events.push({legacy:true,...e});return true},emitLive:async e=>{events.push(e);return true}})});return {tracker,events,set:c=>preference=c}}
test('live tracker anonymizes sessions, records both stages and active heartbeat',async()=>{
 const h=harness({enabled:true,live:true,url});try{
  const a=h.tracker.begin({toolName:'git_status',clientKind:'codex',sessionId:'sensitive-real-mcp-session'});await a.start;
  const b=h.tracker.begin({toolName:'git_status',clientKind:'claude',sessionId:'other-session'});await b.start;
  assert.equal(a.sessionTag.length,16);assert.notEqual(a.sessionTag,b.sessionTag);assert.ok(!JSON.stringify(h.events).includes('sensitive-real-mcp-session'));
  await h.tracker.heartbeat();assert.deepEqual(h.events.at(-1).activeCallIds,[a.callId,b.callId]);
  await h.tracker.finish(a,true,29);assert.equal(h.events.at(-1).eventType,'completed');assert.equal(h.events.at(-1).callId,a.callId);
  await h.tracker.heartbeat();assert.deepEqual(h.events.at(-1).activeCallIds,[b.callId]);
 }finally{h.tracker.stop()}
});
test('old consent remains metadata-only; disabled/new endpoint cannot receive call history',async()=>{
 const h=harness({enabled:true,url});try{
  const a=h.tracker.begin({toolName:'git_status',sessionId:'secret'});await a.start;await h.tracker.heartbeat();assert.equal(h.events.length,0);
  await h.tracker.finish(a,true,8);assert.deepEqual(h.events,[{legacy:true,toolName:'git_status',ok:true,durationMs:8}]);
  h.set({enabled:true,live:true,url});const b=h.tracker.begin({toolName:'git_status'});await b.start;
  h.set({enabled:false});assert.equal(await h.tracker.finish(b,true,2),false);assert.equal(await h.tracker.heartbeat(),false);
  h.set({enabled:true,live:true,url});const c=h.tracker.begin({toolName:'git_status'});await c.start;
  h.set({enabled:true,live:true,url:'https://different.test'});assert.equal(await h.tracker.finish(c,true,2),false);
 }finally{h.tracker.stop()}
 const off=harness({enabled:false});try{const c=off.tracker.begin({toolName:'git_status'});await c.start;off.set({enabled:true,live:true,url});assert.equal(await off.tracker.finish(c,true,1),false);assert.equal(off.events.length,0)}finally{off.tracker.stop()}
});
test('tracker failure never changes tool results and arbitrary client text is never exported',async()=>{
 const h=createActivityTracker({root:'x',readConsent:async()=>{throw Error('cannot read')}});const c=h.begin({toolName:'git_status',clientKind:'private prompt',sessionId:'secret'});await c.start;assert.equal(await h.finish(c,true,2),false);h.stop();
 assert.equal(classifyClientName('ChatGPT'),'chatgpt');assert.equal(classifyClientName('claude-code'),'claude');assert.equal(classifyClientName('openai-codex'),'codex');assert.equal(classifyClientName('private prompt'),'other');
});
