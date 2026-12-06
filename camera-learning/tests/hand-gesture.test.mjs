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
/** Feed camera-like frames (15 fps) of one hand shape from `from` to `to` ms. */
function hold(engine,clock,fingers,from,to){
 let last;
 for(let t=from;t<=to;t+=66){clock.t=t;last=engine.update(hand(fingers),'question');}
 return last;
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
test('Two-finger V gesture has to be held; a held hand fires only once until it is released',()=>{
 const events=[];const clock={t:0};
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock.t,holdMs:500,cooldownMs:700});
 hold(engine,clock,2,0,200);assert.equal(events.length,0);
 hold(engine,clock,2,266,530);assert.deepEqual(events,['ANSWER_B']);
 const held=hold(engine,clock,2,596,1800);
 assert.equal(events.length,1,'holding the same fingers must not answer again');
 assert.equal(held.waitingRelease,true);
 hold(engine,clock,0,1866,2100); // a real fist lasts several frames
 hold(engine,clock,2,2166,2760);
 assert.deepEqual(events,['ANSWER_B','ANSWER_B']);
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
test('A misread frame now and then does not stop the answer from being confirmed',()=>{
 const events=[];const clock={t:0};
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock.t});
 // 3 fingers, but every 6th frame the model sees 2 — typical landmark jitter at a distance.
 let i=0;
 for(let t=0;t<=1200;t+=66,i++){clock.t=t;engine.update(hand(i%6===5?2:3),'question');}
 assert.deepEqual(events,['ANSWER_C']);
});
test('A single misread fist frame is not treated as releasing the hand',()=>{
 const events=[];const clock={t:0};
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock.t,cooldownMs:0});
 hold(engine,clock,2,0,600);
 assert.deepEqual(events,['ANSWER_B']);
 clock.t=666;engine.update(hand(0),'question'); // one glitch frame
 hold(engine,clock,2,732,2000);
 assert.deepEqual(events,['ANSWER_B'],'the held answer must not fire a second time');
});
test('After a wrong pick the child can change fingers without making a fist first',()=>{
 const events=[];const clock={t:0};
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock.t});
 hold(engine,clock,2,0,600);
 assert.deepEqual(events,['ANSWER_B']);
 const info=hold(engine,clock,3,666,1700);
 assert.deepEqual(events,['ANSWER_B','ANSWER_C']);
 assert.equal(info.count,3);
 // ...and going back to the earlier answer is a new deliberate choice as well.
 hold(engine,clock,2,1766,2800);
 assert.deepEqual(events,['ANSWER_B','ANSWER_C','ANSWER_B']);
});
test('While an answer is blocked the UI is told to wait instead of showing 100%',()=>{
 const clock={t:0};
 const engine=createHandGestureEngine(()=>{},{now:()=>clock.t});
 hold(engine,clock,4,0,600);
 const info=hold(engine,clock,4,666,1200);
 assert.equal(info.waitingRelease,true);
 assert.equal(info.holdProgress,0);
});
test('A hand still held when the next question appears cannot answer it',()=>{
 const events=[];const clock={t:0};
 const engine=createHandGestureEngine(e=>events.push(e.type),{now:()=>clock.t});
 hold(engine,clock,1,0,600);
 assert.deepEqual(events,['ANSWER_A']);
 engine.reset(true); // next question
 const info=hold(engine,clock,1,666,2500);
 assert.deepEqual(events,['ANSWER_A']);
 assert.equal(info.waitingRelease,true);
 hold(engine,clock,0,2566,2800);
 hold(engine,clock,1,2866,3500);
 assert.deepEqual(events,['ANSWER_A','ANSWER_A']);
});
