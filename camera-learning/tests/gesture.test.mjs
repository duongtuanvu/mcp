import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyPose,createGestureEngine} from '../src/vision/gesture-engine.mjs';
const point=(x,y)=>({x,y,visibility:1});
function pose(left='down',right='down'){
 const p=Array.from({length:33},()=>point(.5,.5));
 p[11]=point(.6,.4);p[12]=point(.4,.4);
 p[13]=point(.65,.54);p[14]=point(.35,.54);
 p[15]=left==='up'?point(.65,.16):left==='cross'?point(.35,.5):point(.62,.58);
 p[16]=right==='up'?point(.35,.16):right==='cross'?point(.65,.5):point(.38,.58);
 return p;
}
test('Pose classification uses anatomical arms and does not upload video',()=>{
 assert.equal(classifyPose(pose('up','down')).answer,'ANSWER_A');
 assert.equal(classifyPose(pose('down','up')).answer,'ANSWER_B');
 assert.equal(classifyPose(pose('up','up')).answer,'ANSWER_C');
 assert.equal(classifyPose(pose('cross','cross')).answer,'ANSWER_D');
 assert.equal(classifyPose(pose('down','down')).answer,null);
 assert.equal(classifyPose([]).tracking,false);
});
test('Gesture engine debounces holds and resets after release',()=>{
 const events=[];let t=0;
 const engine=createGestureEngine(e=>events.push(e.type),{now:()=>t,holdMs:400});
 engine.update(pose('up','down'),'question');
 t=200;engine.update(pose('up','down'),'question');
 assert.deepEqual(events,[]);
 t=450;engine.update(pose('up','down'),'question');
 t=700;engine.update(pose('up','down'),'question');
 assert.deepEqual(events,['ANSWER_A']);
 t=800;engine.update(pose(),'question');
 t=900;engine.update(pose('up','down'),'question');
 t=1310;engine.update(pose('up','down'),'question');
 assert.deepEqual(events,['ANSWER_A','ANSWER_A']);
});
test('Reward gesture requires a hold',()=>{
 const events=[];let t=0;
 const engine=createGestureEngine(e=>events.push(e.type),{now:()=>t});
 engine.update(pose('up','up'),'reward');
 t=660;engine.update(pose('up','up'),'reward');
 assert.deepEqual(events,['OPEN_CHEST']);
});

test('Punch detected from distinct prepared extension, and cooldown prevents double hit',()=>{
 const events=[];let time=0;
 const engine=createGestureEngine(e=>events.push(e.type),{now:()=>time,punchCooldown:850});
 const ready=pose(),hit=pose();
 hit[15]=point(.94,.51);
 engine.update(ready,'attack');
 time=100;engine.update(hit,'attack');
 assert.deepEqual(events,['PUNCH']);
 time=110;engine.update(ready,'attack');
 time=180;engine.update(hit,'attack');
 assert.deepEqual(events,['PUNCH']);
 time=1000;engine.update(ready,'attack');
 time=1100;engine.update(hit,'attack');
 assert.deepEqual(events,['PUNCH','PUNCH']);
});
test('Tracking loss re-arms a held answer',()=>{
 const events=[];let time=0;
 const engine=createGestureEngine(e=>events.push(e.type),{holdMs:400,now:()=>time});
 engine.update(pose('up','down'),'question');
 time=401;engine.update(pose('up','down'),'question');
 engine.update([],'question');
 time=430;engine.update(pose('up','down'),'question');
 time=850;engine.update(pose('up','down'),'question');
 assert.deepEqual(events,['ANSWER_A','ANSWER_A']);
});
