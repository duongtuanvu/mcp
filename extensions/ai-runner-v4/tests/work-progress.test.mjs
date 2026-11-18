import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWorkProgress,stripWorkProgress,WorkProgressTracker} from '../lib/work-progress.mjs';
const msg=x=>'[[LINSUMI_PROGRESS]]'+JSON.stringify(x);
const run=async(tracker,events)=>{const sent=[];for(const [runtime,event] of events){
 await tracker.acceptSdkEvent(event,runtime,async(type,payload)=>sent.push({type,payload}));
 }return sent;};
const piText=text=>({type:'assistant.message',text});
const piTool=(status='completed')=>({type:'tool.completed',item:{id:'pi1',type:'native_tool_call',tool:'bash',status}});
test('reject malformed or unsafe plan; strict single-line JSON',()=>{
 assert.deepEqual(parseWorkProgress('something else'),[]);
 assert.deepEqual(parseWorkProgress(msg({kind:'plan',steps:[{id:'s1',title:'tạo báo cáo'},{id:'s1',title:'tạo lần nữa'}]})),[]);
 assert.deepEqual(parseWorkProgress(msg({kind:'completed',id:'!bad'})),[]);
 assert.deepEqual(parseWorkProgress(msg({kind:'plan',steps:[{id:'s1',title:'a'}]})),[]);
});
test('plan and one started->completed event pair share the same id',async()=>{
 const t=new WorkProgressTracker();
 const sent=await run(t,[
  ['pi',piText(msg({kind:'plan',steps:[{id:'s1',title:'tạo biểu đồ'}]}))],
  ['pi',piText(msg({kind:'started',id:'s1'}))],
  ['pi',piTool('failed')],
  ['pi',piText(msg({kind:'started',id:'s1'}))],
  ['pi',piTool('completed')],
  ['pi',piText(msg({kind:'completed',id:'s1'}))],
  ['pi',piText(msg({kind:'completed',id:'s1'}))],
 ]);
 assert.deepEqual(sent.map(s=>s.type),['work.plan','work.step','work.step']);
 assert.deepEqual(sent.slice(1).map(s=>s.payload.status),['started','completed']);
 assert.equal(sent[1].payload.id,sent[2].payload.id);
});
test('unplanned or unproved completions never become user-visible completion events',async()=>{
 const t=new WorkProgressTracker();
 const sent=await run(t,[
  ['pi',piText(msg({kind:'started',id:'not_plan'}))],
  ['pi',piText(msg({kind:'completed',id:'not_plan'}))],
  ['pi',piText(msg({kind:'plan',steps:[{id:'s1',title:'tạo báo cáo'}]}))],
  ['pi',piText(msg({kind:'started',id:'s1'}))],
  ['pi',piText(msg({kind:'completed',id:'s1'}))],
 ]);
 assert.deepEqual(sent.map(s=>s.type),['work.plan','work.step']);
});
test('Codex SDK uses completed item tool evidence, not a final agent message',async()=>{
 const t=new WorkProgressTracker(),sent=[];
 const emit=async(type,payload)=>sent.push({type,payload});
 const say=async x=>t.acceptSdkEvent({type:'item.completed',item:{type:'agent_message',text:msg(x)}},'codex',emit);
 await say({kind:'plan',steps:[{id:'s1',title:'sửa mã nguồn'}]});
 await say({kind:'started',id:'s1'});
 await t.acceptSdkEvent({type:'item.completed',item:{type:'file_change',status:'completed'}},'codex',emit);
 await say({kind:'completed',id:'s1'});
 assert.deepEqual(sent.map(x=>x.type),['work.plan','work.step','work.step']);
});
test('Claude SDK progress and success reuses same protocol',async()=>{
 const t=new WorkProgressTracker();
 const e=await run(t,[
  ['claude',piText(msg({kind:'plan',steps:[{id:'s1',title:'viết tài liệu'}]}))],
  ['claude',piText(msg({kind:'started',id:'s1'}))],
  ['claude',{type:'tool.completed',item:{status:'completed',type:'native_tool_call',tool:'Write'}}],
  ['claude',piText(msg({kind:'completed',id:'s1'}))],
 ]);
 assert.equal(e.at(-1).payload.status,'completed');
});
test('strip protocol markers from final reply without changing ordinary text',()=>{
 const src=msg({kind:'started',id:'s1'})+'\nXin chào\n'+msg({kind:'completed',id:'s1'});
 assert.equal(stripWorkProgress(src),'Xin chào');
 assert.equal(stripWorkProgress('Báo cáo đã xong.'),'Báo cáo đã xong.');
});
test('a blocked browser tool is not evidence for completion',async()=>{
 const t=new WorkProgressTracker();
 const e=await run(t,[
 ['pi',piText(msg({kind:'plan',steps:[{id:'s1',title:'mở trình duyệt'}]}))],
 ['pi',piText(msg({kind:'started',id:'s1'}))],
 ['pi',{type:'tool.completed',item:{status:'completed',result:{message:'CDP_ATTACH_PENDING'}}}],
 ['pi',piText(msg({kind:'completed',id:'s1'}))],
 ]);
 assert.equal(e.length,2);
});
