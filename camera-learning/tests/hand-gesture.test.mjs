import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyHand,createHandGestureEngine} from '../src/vision/hand-gesture.mjs';
const p=(x,y)=>({x,y});
function hand(n=0){
 const a=Array.from({length:21},()=>p(.5,.75));
 a[0]=p(.5,.95);
 for(let f=0;f<4;f++){
  const m=[5,9,13,17][f],x=[.35,.46,.57,.68][f],y=[.62,.58,.60,.65][f];
  a[m]=p(x,y);a[m+1]=p(x,y-.12);a[m+2]=p(x+.01,y-.18);
  a[m+3]=f<n?p(x+.01,y-.30):p(x+.08,y-.10);
 }
 return a;
}
test('1/2/3/4 extended fingers select A/B/C/D, fist selects nothing',()=>{
 for(const [count,answer] of [[0,null],[1,'ANSWER_A'],[2,'ANSWER_B'],[3,'ANSWER_C'],[4,'ANSWER_D']]){
  const info=classifyHand(hand(count));
  assert.equal(info.tracking,true);
  assert.equal(info.count,count);
  assert.equal(info.answer,answer);
 }
 assert.equal(classifyHand([]).tracking,false);
});
test('Two-finger V gesture has to be held; a held hand fires only once',()=>{
 const events=[];let clock=0;
 const engine=createHandGestureEngine(e=>events.push(e),{now:()=>clock,holdMs:500,cooldownMs:700});
 engine.update(hand(2),'question');
 clock=200;engine.update(hand(2),'question');assert.equal(events.length,0);
 clock=520;engine.update(hand(2),'question');assert.deepEqual(events.map(e=>e.type),['ANSWER_B']);
 clock=800;engine.update(hand(2),'question');assert.equal(events.length,1);
 clock=850;engine.update(hand(0),'question');
 clock=900;engine.update(hand(2),'question');
 clock=1450;engine.update(hand(2),'question');
 assert.deepEqual(events.map(e=>e.type),['ANSWER_B','ANSWER_B']);
});
test('Brief missing hand frame does not cause duplicate answer',()=>{
 const events=[];let clock=0;
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock,holdMs:400,cooldownMs:0});
 engine.update(hand(2),'question');clock=450;engine.update(hand(2),'question');
 clock=460;engine.update([],'question');clock=470;engine.update(hand(2),'question');
 clock=900;engine.update(hand(2),'question');
 assert.deepEqual(events,['ANSWER_B']);
});
test('Finger engine ignores all choices during punch and treasure phases',()=>{
 const events=[];let clock=0;
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock,holdMs:100});
 engine.update(hand(2),'attack');clock=500;engine.update(hand(2),'reward');
 assert.deepEqual(events,[]);
});
