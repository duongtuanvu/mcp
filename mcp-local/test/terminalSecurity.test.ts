import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-terminal-'));
const {previewTerminalCommand,executeTerminalCommand}=await import('../src/security/terminalExecution.js');
await fs.mkdir(path.join(root,'repo'));
test('CMD preview lists exact command + one-use execute confirmation',async()=>{
  const p=await previewTerminalCommand({shell:'cmd',command:'echo MCP_LOCAL_TERMINAL_TEST',cwd:path.join(root,'repo')});
  assert.equal(p.cwd,path.join(root,'repo'));
  assert.match(String(p.WARNING),/not a sandbox/i);
  await assert.rejects(executeTerminalCommand(String(p.previewId),'BAD'),/Confirmation mismatch/);
  const q=await previewTerminalCommand({shell:'cmd',command:'echo MCP_LOCAL_TERMINAL_TEST',cwd:path.join(root,'repo')});
  if (process.platform==='win32') {
    const result=await executeTerminalCommand(String(q.previewId),String(q.confirmation));
    assert.equal(result.exitCode,0);
    assert.match(String(result.stdout),/MCP_LOCAL_TERMINAL_TEST/);
    await assert.rejects(executeTerminalCommand(String(q.previewId),String(q.confirmation)),/Unknown/);
  }
});
test('Terminal previews multilines, arbitrary cwd, and no command-length limit', async()=>{
  const outside=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-terminal-outside-'));
  try {
    const p=await previewTerminalCommand({shell:'pwsh',command:'Write-Output hi\nWrite-Output there',cwd:outside});
    assert.equal(p.cwd,outside);
    const q=await previewTerminalCommand({shell:'cmd',command:'echo ' + 'x'.repeat(10000),cwd:outside});
    assert.equal((q.command as string).length,10005);
  } finally {await fs.rm(outside,{recursive:true,force:true});}
});

test('Linux bash preview/execute invokes the actual shell', { skip: process.platform === 'win32' }, async()=>{
  const p=await previewTerminalCommand({shell:'bash',command:'printf MCP_LINUX_OK',cwd:path.join(root,'repo')});
  const result=await executeTerminalCommand(String(p.previewId),String(p.confirmation));
  assert.equal(result.exitCode,0);
  assert.equal(result.stdout,'MCP_LINUX_OK');
});
test.after(async()=>{await fs.rm(root,{recursive:true,force:true});});
