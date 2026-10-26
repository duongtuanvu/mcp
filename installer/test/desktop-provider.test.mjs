import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { desktopRuntimeConfig } from '../desktop.mjs';

test('Windows desktop setup retains the local provider and observation controls',()=>{
  const root=String.raw`D:\mcp\desktop-mcp`;
  const config=desktopRuntimeConfig(root);
  assert.deepEqual(config,{
    enabled:true,
    executable:path.join(root,'.uv-tools','windows-mcp','Scripts','python.exe'),
    provider:'CursorTouch/Windows-MCP with local desktop policies',
    launchArgs:[path.join(root,'provider.py'),'serve'],
    environment:{ANONYMIZED_TELEMETRY:'false'},
    traceTimings:true
  });
});
