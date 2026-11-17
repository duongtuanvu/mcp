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
