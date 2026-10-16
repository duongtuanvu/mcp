import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-file-write-'));
const {previewFileWrite,executeFileWrite,checkedWorkspacePath} = await import('../src/security/workspaceMutation.js');
const repo = path.join(root,'repo');
const abs = (value:string) => path.join(root,value);
await fs.mkdir(repo);
test('Create → preview does not write, execute does, then token cannot be reused', async () => {
  const input = {path:abs('repo/example.txt'),operation:'create' as const,content:'hello\n'};
  const p = await previewFileWrite(input);
  await assert.rejects(fs.readFile(path.join(repo,'example.txt'),'utf8'),{code:'ENOENT'});
  await assert.rejects(executeFileWrite(p.previewId as string,'BAD CONFIRM'),/Confirmation mismatch/);
  const q = await previewFileWrite(input);
  await executeFileWrite(q.previewId as string,q.confirmation as string);
  assert.equal(await fs.readFile(path.join(repo,'example.txt'),'utf8'),'hello\n');
  await assert.rejects(executeFileWrite(q.previewId as string,q.confirmation as string),/Unknown/);
});
test('Replace exact match; prevent stale overwrite', async () => {
  const p=await previewFileWrite({path:abs('repo/example.txt'),operation:'replace',oldText:'hello',newText:'world'});
  assert.equal(await fs.readFile(path.join(repo,'example.txt'),'utf8'),'hello\n');
  await fs.writeFile(path.join(repo,'example.txt'),'changed\n');
  await assert.rejects(executeFileWrite(p.previewId as string,p.confirmation as string),/changed since preview/);
  await assert.rejects(previewFileWrite({path:abs('repo/example.txt'),operation:'replace',oldText:'hello',newText:'world'}),/occurrences/);
  const q=await previewFileWrite({path:abs('repo/example.txt'),operation:'replace',oldText:'changed',newText:'world'});
  await executeFileWrite(q.previewId as string,q.confirmation as string);
  assert.equal(await fs.readFile(path.join(repo,'example.txt'),'utf8'),'world\n');
});
test('Allows non-project absolute paths, blocks credential paths and symlinks', async () => {
  const external=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-file-write-external-'));
  try {
    const target=path.join(external,'any.txt');
    const p=await previewFileWrite({path:target,operation:'create',content:'any folder'});
    await executeFileWrite(p.previewId as string,p.confirmation as string);
    assert.equal(await fs.readFile(target,'utf8'),'any folder');
    for (const bad of [path.join(repo,'.env'),path.join(repo,'databases.json'),path.join(repo,'.git/config')]) {
      await assert.rejects(previewFileWrite({path:bad,operation:'create',content:'no'}),/protected|credential/i);
    }
    await fs.symlink(external,path.join(repo,'shortcut'),process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(checkedWorkspacePath(path.join(repo,'shortcut','a.txt')),/Symlink/);
  } finally { await fs.rm(external,{recursive:true,force:true}); }
});
test('No MCP file-size limit', async () => {
  const huge = 'x'.repeat(3 * 1024 * 1024);
  const p=await previewFileWrite({path:path.join(repo,'large.txt'),operation:'create',content:huge});
  await executeFileWrite(p.previewId as string,p.confirmation as string);
  assert.equal((await fs.stat(path.join(repo,'large.txt'))).size,huge.length);
});
test.after(async()=>{await fs.rm(root,{recursive:true,force:true});});
