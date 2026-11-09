import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyToolActivity,describeToolActivity} from '../lib/tool-activity.mjs';

test('technical terminal calls do not invent Excel progress or expose script contents',()=>{
 const item={type:'command_execution',command:'python build_benchmark.py --secret XYZ'};
 assert.deepEqual(classifyToolActivity(item),{
  category:'technical',action:'execute',target:'',sheet:''
 });
 assert.equal(describeToolActivity(item,'tool.completed'),'Đã chạy lệnh trên máy tính');
});

test('file change identifies source filename but never claims an Excel deliverable',()=>{
 const item={type:'file_change',changes:[{path:'D:/work/build_benchmark.py',kind:'update'}]};
 assert.deepEqual(classifyToolActivity(item),{
  category:'source',action:'update',target:'build_benchmark.py',sheet:''
 });
});

test('named workbook update carries only allowlisted sheet and filename',()=>{
 const item={type:'mcp_tool_call',tool:'excel_update',arguments:JSON.stringify({
  workbookPath:'D:/work/Orders.xlsx',sheetName:'Summary',value:'private row data',
 })};
 assert.deepEqual(classifyToolActivity(item),{
  category:'spreadsheet',action:'update',target:'Orders.xlsx',sheet:'Summary'
 });
});

test('browser action never exposes input text or credentials in summary metadata',()=>{
 const item={tool:'browser__Act',arguments:{action:'fill',name:'Search',value:'private query'}};
 assert.deepEqual(classifyToolActivity(item),{
  category:'browser',action:'fill',target:'Search',sheet:''
 });
 assert.equal(classifyToolActivity({tool:'browser__Act',arguments:{
  action:'fill',name:'Password',value:'password'
 }}).category,'technical');
});

test('web open uses hostname only and not URL query parameters',()=>{
 const item={tool:'browser__Open',arguments:{url:'https://example.com/path?key=secret'}};
 assert.deepEqual(classifyToolActivity(item),{
  category:'browser',action:'open',target:'example.com',sheet:''
 });
});
