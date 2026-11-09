import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUI_TOOL_NAMES,GATEWAY_TOOL_NAMES,
  isMcpToolAllowed,isGuiToolAllowed,filterAllowedMcpTools,
} from '../tool-policy.mjs';

test('V4 MCP advertises only GUI automation and gateway lifecycle',()=>{
  const allowed=[...GUI_TOOL_NAMES,...GATEWAY_TOOL_NAMES];
  const removed=[
    'folder_list','list_source_files','read_source_file','search_source',
    'file_write_preview','file_write_execute','file_delete_preview',
    'folder_delete_preview','workspace_manage_execute',
    'image_read','image_generate','image_edit','screenshot_file',
    'terminal_preview','terminal_execute','git_status','git_diff',
    'db_list_connections','db_query','postgres_query',
    'desktop__Click','desktop__Screenshot','browser__Screenshot',
    'browser__Upload','remote__Stop','remote__Resume',
  ];
  assert.equal(new Set(allowed).size,allowed.length);
  for(const name of allowed)assert.equal(isMcpToolAllowed(name),true,name);
  for(const name of removed)assert.equal(isMcpToolAllowed(name),false,name);
  assert.equal(isMcpToolAllowed(null),false);
  assert.equal(isMcpToolAllowed('__proto__'),false);
  assert.equal(isGuiToolAllowed('gateway_status'),false);
  assert.equal(isGuiToolAllowed('desktop__Observe'),true);
  assert.equal(isGuiToolAllowed('browser__Observe'),true);
  const published=filterAllowedMcpTools([...removed,...allowed].map(name=>({name})));
  assert.deepEqual(published.map(x=>x.name),allowed);
});
