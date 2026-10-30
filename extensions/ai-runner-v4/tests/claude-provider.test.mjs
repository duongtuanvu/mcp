import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ClaudeProvider } from '../lib/claude-provider.mjs';
import { modelUsageTotals } from '../lib/claude-usage.mjs';

test('Claude per-query modelUsage includes cache and subagent totals', () => {
  assert.deepEqual(modelUsageTotals({
    'claude-sonnet-5-5': {inputTokens:5,outputTokens:9,cacheReadInputTokens:12,cacheCreationInputTokens:7},
    'claude-haiku-5-5': {inputTokens:3,outputTokens:2,cacheReadInputTokens:4,cacheCreationInputTokens:1},
  }), {input_tokens:8,output_tokens:11,cached_input_tokens:16,cache_creation_input_tokens:8});
});

test('Claude provider adapts events and retains session for resume without paid API', async () => {
  const session=randomUUID(), before=process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY='sk-ant-linsumi-test-key-not-real';
  const received=[], events=[];
  const provider=new ClaudeProvider({queryFn:({options})=>{
    received.push(options);
    return (async function*(){
      yield {type:'system',subtype:'init',session_id:session};
      yield {type:'assistant',session_id:session,message:{content:[
        {type:'tool_use',id:'tool1',name:'mcp__linsumi_local__folder_list',input:{path:'C:/Tmp'}}
      ]}};
      yield {type:'user',session_id:session,message:{content:[
        {type:'tool_result',tool_use_id:'tool1',content:[{type:'text',text:'done'}]}
      ]}};
      yield {type:'result',session_id:session,subtype:'success',is_error:false,result:'ok',
        modelUsage:{sonnet:{inputTokens:5,outputTokens:2,cacheReadInputTokens:3,cacheCreationInputTokens:1}}};
    })();
  }});
  try{
    const result=await provider.runTurn({prompt:'list',workspace:process.cwd(),gatewayPort:8386,
      gatewayToken:'test-gateway-token',installRoot:process.cwd(),dataDir:process.cwd(),
      onEvent:event=>{events.push(event);}});
    assert.equal(result.threadId,session);
    assert.equal(result.log.turnCompleted,true);
    assert.equal(result.log.mcpToolCalls[0].tool,'folder_list');
    assert.equal(received[0].model,'claude-sonnet-5-5');
    assert.equal(received[0].permissionMode,'dontAsk');
    assert.equal(events.find(e=>e.type==='turn.completed')?.usage.output_tokens,2);
  }finally{
    if(before===undefined)delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY=before;
  }
});
