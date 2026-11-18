import test from 'node:test';
import assert from 'node:assert/strict';
import {buildUserProgress} from '../frontend/src/user-progress.mjs';
const event=(seq,type,id,activity,runtime='pi')=>({
 seq,sourceSeq:seq,at:1710000000+seq,type,
 payload:{toolCallId:id,tool:runtime==='pi'?'bash':'file_edit',runtime,activity,
 errorCode:type==='tool.failed'?'EXIT_1':undefined}
});
const chart={category:'spreadsheet',action:'create',target:'Dashboard.xlsx',sheet:'Charts'};
test('failed retry stays pending, then becomes one successful step',()=>{
 const prefix=[event(1,'tool.started','a',chart),event(2,'tool.failed','a',chart)];
 const pending=buildUserProgress({events:prefix,active:true,cloudStatus:'running'});
 assert.deepEqual(pending.map(s=>s.label),['Đang tạo bảng tính "Dashboard.xlsx" (sheet Charts)']);
 const done=buildUserProgress({events:[...prefix,event(3,'tool.started','b',chart),event(4,'tool.completed','b',chart)],cloudStatus:'completed'});
 assert.deepEqual(done.map(s=>s.label),['Đã tạo bảng tính "Dashboard.xlsx" (sheet Charts)']);
 assert.doesNotMatch(JSON.stringify(done),/EXIT_1|lỗi đã khắc phục|Thất bại/);
});
test('skip internal SKILL, bash and Python; show cloud-confirmed file delivery',()=>{
 const events=[event(1,'tool.completed','skill',{category:'file',action:'read',target:'SKILL.md'}),
 event(2,'tool.completed','python',{category:'technical',action:'python'}),
 event(3,'tool.failed','bash',{category:'technical',action:'python'})];
 const steps=buildUserProgress({events,cloudStatus:'completed',artifacts:[{name:'Sales.xlsx'}]});
 assert.deepEqual(steps.map(s=>s.label),['Đã bàn giao file "Sales.xlsx"']);
});
test('terminal failed job remains truthful without exposing transient error code',()=>{
 const steps=buildUserProgress({events:[event(1,'tool.started','a',chart),event(2,'tool.failed','a',chart)],cloudStatus:'failed'});
 assert.deepEqual(steps.map(s=>s.label),['Yêu cầu chưa hoàn thành']);
});
test('Codex, Claude, Pi and non-Excel work share business milestones',()=>{
 const events=[
 event(1,'tool.completed','a',{category:'source',action:'update',target:'app.mjs'},'codex'),
 event(2,'tool.completed','b',{category:'browser',action:'open',target:'example.org'},'claude'),
 event(3,'tool.completed','c',{category:'file',action:'create',target:'Proposal.docx'},'pi'),
 event(4,'tool.completed','d',{category:'application',action:'open',target:'Notepad'},'codex')];
 const steps=buildUserProgress({events,cloudStatus:'completed',task:'Sửa code và tạo tài liệu'});
 assert.deepEqual(steps.map(s=>s.label),[
 'Đã cập nhật mã nguồn "app.mjs"','Đã mở trang example.org',
 'Đã tạo tài liệu "Proposal.docx"','Đã mở ứng dụng Notepad']);
});
test('do not invent chart/data/verification milestones from generic commands',()=>{
 const steps=buildUserProgress({events:[event(1,'tool.completed','x',{category:'technical',action:'verify'})],cloudStatus:'completed'});
 assert.deepEqual(steps,[]);
});
test('terminal completion is not evidence for an unsuccessful action',()=>{
 const steps=buildUserProgress({events:[event(1,'tool.failed','x',chart)],cloudStatus:'completed'});
 assert.deepEqual(steps,[]);
});
test('duplicated reconnect events show one step, and cancellation is visible',()=>{
 const a=event(1,'tool.started','x',chart),b=event(2,'tool.completed','x',chart);
 const duplicate={...a,seq:100};
 const steps=buildUserProgress({events:[a,duplicate,b],cloudStatus:'cancelled'});
 assert.equal(steps.filter(s=>s.label.includes('bảng tính')).length,1);
 assert.equal(steps.at(-1).label,'Đã dừng xử lý');
});


test('AI plan renders ONE stable line, updated in place from Đang to Đã after retry',()=>{
 const plan={seq:1,sourceSeq:1,at:100,type:'work.plan',payload:{steps:[{id:'s1',title:'tạo biểu đồ'},{id:'s2',title:'tạo báo cáo'}]}};
 const started={seq:2,sourceSeq:2,at:101,type:'work.step',payload:{id:'s1',status:'started'}};
 const active=buildUserProgress({events:[plan,started],cloudStatus:'running',active:true});
 assert.equal(active.length,1);
 assert.deepEqual(active[0],{key:'work:s1',phase:'running',label:'Đang tạo biểu đồ…'});
 const sameStep={seq:3,sourceSeq:3,at:102,type:'work.step',payload:{id:'s1',status:'started'}};
 const afterRetry=buildUserProgress({events:[plan,started,sameStep],cloudStatus:'running',active:true});
 assert.deepEqual(afterRetry,active);
 const done={seq:4,sourceSeq:4,at:104,type:'work.step',payload:{id:'s1',status:'completed'}};
 const final=buildUserProgress({events:[plan,started,sameStep,done],cloudStatus:'running',active:true});
 assert.equal(final.length,1);
 assert.deepEqual(final[0],{key:'work:s1',phase:'done',label:'Đã tạo biểu đồ'});
});
test('WS/Cloud duplicated event and reversed ordering do not duplicate plan lines',()=>{
 const events=[
 {seq:5,sourceSeq:3,at:103,type:'work.step',payload:{id:'s1',status:'completed'}},
 {seq:1,sourceSeq:1,at:101,type:'work.plan',payload:{steps:[{id:'s1',title:'tạo biểu đồ'}]}},
 {seq:2,sourceSeq:2,at:102,type:'work.step',payload:{id:'s1',status:'started'}},
 {seq:3,sourceSeq:3,at:103,type:'work.step',payload:{id:'s1',status:'completed'}},
 ];
 const steps=buildUserProgress({events,cloudStatus:'completed'});
 assert.deepEqual(steps.map(s=>s.label),['Đã tạo biểu đồ']);
});
test('final job failure is honest; no incorrect pending step or internal error codes',()=>{
 const events=[
 {seq:1,type:'work.plan',payload:{steps:[{id:'s1',title:'tạo biểu đồ'}]}},
 {seq:2,type:'work.step',payload:{id:'s1',status:'started'}},
 {seq:3,type:'tool.failed',payload:{errorCode:'EXIT_1'}},
 ];
 const steps=buildUserProgress({events,cloudStatus:'failed'});
 assert.deepEqual(steps.map(s=>s.label),['Yêu cầu chưa hoàn thành']);
});

test('live plan appears as upcoming before a real started step',()=>{
 const plan={seq:1,type:'work.plan',payload:{steps:[
  {id:'s1',title:'tạo dữ liệu đơn hàng'},{id:'s2',title:'kiểm tra số liệu'}]}};
 assert.deepEqual(buildUserProgress({events:[plan],active:true,cloudStatus:'running'}),[
  {key:'work:s1',phase:'planned',label:'Sắp tạo dữ liệu đơn hàng'}]);
 const done=buildUserProgress({events:[plan,
  {seq:2,type:'work.step',payload:{id:'s1',status:'started'}},
  {seq:3,type:'work.step',payload:{id:'s1',status:'completed'}}],active:true,cloudStatus:'running'});
 assert.deepEqual(done,[{key:'work:s1',phase:'done',label:'Đã tạo dữ liệu đơn hàng'}]);
});
test('malformed live plan falls back to real thread start without false completion',()=>{
 const events=[{seq:1,type:'thread.started',payload:{}},{seq:2,type:'work.plan',payload:{}}];
 assert.deepEqual(buildUserProgress({events,active:true,cloudStatus:'running'}),[
  {key:'agent-started',phase:'running',label:'AI đã bắt đầu thực hiện yêu cầu…'}]);
 assert.deepEqual(buildUserProgress({events,cloudStatus:'completed'}),[]);
});
