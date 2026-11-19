import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyToolActivity,describeToolActivity,summarizeToolError,buildUnifiedToolPayload} from '../lib/tool-activity.mjs';
import {LocalJobRunner} from '../lib/job-runner.mjs';
import {ClaudeEventAdapter} from '../lib/claude-events.mjs';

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

test('Claude and Pi native tools classify Read/Write/Edit/Bash/Grep without generic fallback or secret leaks',()=>{
 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'Read',arguments:{file_path:'C:/work/SKILL.md'}}),{
  category:'file',action:'read',target:'SKILL.md',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'Read',arguments:{file_path:'C:/work/SKILL.md'}},'tool.completed'),'Đã đọc file "SKILL.md"');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'write',arguments:{path:'C:/work/generate_sheets.py',content:'import openpyxl'}}),{
  category:'source',action:'create',target:'generate_sheets.py',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'write',arguments:{path:'C:/work/generate_sheets.py'}},'tool.completed'),'Đã tạo script "generate_sheets.py"');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'Edit',arguments:{file_path:'C:/work/Orders.xlsx'}}),{
  category:'spreadsheet',action:'update',target:'Orders.xlsx',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'Edit',arguments:{file_path:'C:/work/Orders.xlsx'}},'tool.started'),'Đang cập nhật bảng tính "Orders.xlsx"');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'bash',arguments:{command:'"$LINSUMI_PYTHON" generate_sheets.py --token secret123'}}),{
  category:'technical',action:'python',target:'',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'bash',arguments:{command:'"$LINSUMI_PYTHON" generate_sheets.py --token secret123'}},'tool.completed'),'Đã chạy script Python');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'Bash',arguments:{command:'python scripts/recalc.py output.xlsx'}}),{
  category:'technical',action:'recalc',target:'',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'Bash',arguments:{command:'python scripts/recalc.py output.xlsx'}},'tool.failed'),'Không thể tính toán lại công thức bảng tính');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'bash',arguments:{command:'node --test tests/unit.test.mjs'}}),{
  category:'technical',action:'test',target:'',sheet:''
 });
 assert.equal(describeToolActivity({type:'native_tool_call',tool:'bash',arguments:{command:'node --test tests/unit.test.mjs'}},'tool.started'),'Đang chạy kiểm thử');

 assert.deepEqual(classifyToolActivity({type:'native_tool_call',tool:'Grep',arguments:{path:'src/index.mjs',pattern:'TODO'}}),{
  category:'source',action:'search',target:'index.mjs',sheet:''
 });
});

test('summarizeToolError classifies failure reasons and redacts sensitive secrets',()=>{
 const exit127=summarizeToolError({status:'failed',error:{code:'PI_TOOL_FAILED',exitCode:127,detail:'bash: python: command not found sk-1234567890abcdefghijkl'}});
 assert.equal(exit127.errorCode,'EXIT_127');
 assert.match(exit127.errorSummary,/mã lỗi 127/);
 assert.doesNotMatch(exit127.errorSummary,/sk-1234567890/);

 const afUnix=summarizeToolError({status:'failed',error:{code:'PI_TOOL_FAILED',exitCode:1,detail:'AttributeError: module socket has no attribute AF_UNIX Bearer secret-jwt-token'}});
 assert.equal(afUnix.errorCode,'ENV_INCOMPATIBLE');
 assert.match(afUnix.errorSummary,/AF_UNIX/);
 assert.doesNotMatch(afUnix.errorSummary,/secret-jwt-token/);

 const assertErr=summarizeToolError({status:'failed',error:{code:'PI_TOOL_FAILED',exitCode:1,detail:'Traceback: AssertionError: cell B12 mismatch api_key=my_secret'}});
 assert.equal(assertErr.errorCode,'ASSERTION_FAILED');
 assert.match(assertErr.errorSummary,/AssertionError/);
 assert.doesNotMatch(assertErr.errorSummary,/my_secret/);

 const timeoutErr=summarizeToolError({status:'failed',error:{message:'Command timed out after 30000ms'}});
 assert.equal(timeoutErr.errorCode,'TOOL_TIMEOUT');
});

test('LocalJobRunner emits unified tool payload across Codex, Claude and Pi with toolCallId and durationMs',async()=>{
 const runner=new LocalJobRunner({useMock:true});
 const emitted=[];
 const emit=async(type,payload)=>emitted.push({type,payload});

 // 1. Codex concurrent tool calls with same tool name
 await runner._mapCodexEvent(emit,{type:'item.started',item:{id:'codex-1',type:'mcp_tool_call',tool:'browser__Open',server:'linsumi_local',arguments:{url:'https://a.example.com'}}});
 await runner._mapCodexEvent(emit,{type:'item.started',item:{id:'codex-2',type:'mcp_tool_call',tool:'browser__Open',server:'linsumi_local',arguments:{url:'https://b.example.com'}}});
 await runner._mapCodexEvent(emit,{type:'item.completed',item:{id:'codex-2',type:'mcp_tool_call',tool:'browser__Open',server:'linsumi_local',status:'completed',arguments:{url:'https://b.example.com'}}});
 await runner._mapCodexEvent(emit,{type:'item.completed',item:{id:'codex-1',type:'mcp_tool_call',tool:'browser__Open',server:'linsumi_local',status:'completed',arguments:{url:'https://a.example.com'}}});

 assert.equal(emitted[0].payload.toolCallId,'codex-1');
 assert.equal(emitted[0].payload.runtime,'codex');
 assert.equal(emitted[2].payload.toolCallId,'codex-2');
 assert.equal(emitted[2].payload.target,'b.example.com');
 assert.equal(typeof emitted[2].payload.durationMs,'number');
 assert.equal(emitted[3].payload.toolCallId,'codex-1');
 assert.equal(emitted[3].payload.target,'a.example.com');

 // 2. Claude adapter + runner mapping for failed and completed native tools
 const claudeAdapter=new ClaudeEventAdapter();
 const startEv=claudeAdapter.accept({type:'assistant',message:{id:'m1',content:[{type:'tool_use',id:'claude-bash-1',name:'Bash',input:{command:'python test.py'}}]}})[0];
 const endEv=claudeAdapter.accept({type:'user',message:{content:[{type:'tool_result',tool_use_id:'claude-bash-1',is_error:true,content:'Command exited with code 127: command not found Bearer supersecret'}]}})[0];
 await runner._mapClaudeEvent(emit,startEv,'claude');
 await runner._mapClaudeEvent(emit,endEv,'claude');

 const claudeFailed=emitted.at(-1);
 assert.equal(claudeFailed.type,'tool.failed');
 assert.equal(claudeFailed.payload.runtime,'claude');
 assert.equal(claudeFailed.payload.toolCallId,'claude-bash-1');
 assert.equal(claudeFailed.payload.errorCode,'EXIT_127');
 assert.doesNotMatch(JSON.stringify(claudeFailed.payload),/supersecret/);

 // 3. Pi runtime mapping
 await runner._mapClaudeEvent(emit,{type:'tool.started',item:{id:'pi-1',type:'native_tool_call',tool:'write',arguments:{path:'D:/work/report.xlsx'},status:'in_progress'}},'pi');
 await runner._mapClaudeEvent(emit,{type:'tool.completed',item:{id:'pi-1',type:'native_tool_call',tool:'write',arguments:{path:'D:/work/report.xlsx'},status:'completed'}},'pi');
 const piDone=emitted.at(-1);
 assert.equal(piDone.type,'tool.completed');
 assert.equal(piDone.payload.runtime,'pi');
 assert.equal(piDone.payload.toolCallId,'pi-1');
 assert.equal(piDone.payload.category,'spreadsheet');
 assert.equal(piDone.payload.target,'report.xlsx');

 // 4. Streaming assistant.delta chunks and [[LINSUMI_PROGRESS]]-only lines do not emit redundant agent.message events
 const countBefore=emitted.length;
 await runner._mapClaudeEvent(emit,{type:'assistant.delta',text:'[[L'},'pi');
 await runner._mapClaudeEvent(emit,{type:'assistant.delta',text:'INSUMI_PROGRESS]]'},'pi');
 await runner._mapClaudeEvent(emit,{type:'assistant.message',text:'[[LINSUMI_PROGRESS]]{"kind":"started","id":"s1"}'},'pi');
 await runner._mapCodexEvent(emit,{type:'item.completed',item:{type:'agent_message',text:'[[LINSUMI_PROGRESS]]{"kind":"completed","id":"s1"}'}});
 assert.equal(emitted.length,countBefore,'delta chunks and pure progress protocol lines must not spam agent.message');
 await runner._mapClaudeEvent(emit,{type:'assistant.message',text:'[[LINSUMI_PROGRESS]]{"kind":"completed","id":"s1"}\nĐã gửi tin nhắn thành công.'},'pi');
 assert.equal(emitted.length,countBefore+1);
 assert.equal(emitted.at(-1).type,'agent.message');
 assert.equal(emitted.at(-1).payload.preview,'Đã gửi tin nhắn thành công.');
});
