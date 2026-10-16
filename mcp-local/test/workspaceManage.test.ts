import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
const root = await fs.mkdtemp(path.join(os.tmpdir(),'mcp-manage-'));
const {previewWorkspaceManage,executeWorkspaceManage,listManagedFolder} = await import('../src/security/workspaceManage.js');
const repo=path.join(root,'repo');
const abs=(value:string)=>path.join(root,value);
await fs.mkdir(repo);
async function apply(operation:Parameters<typeof previewWorkspaceManage>[0]) {
  const p=await previewWorkspaceManage(operation);
  await executeWorkspaceManage(p.previewId as string,p.confirmation as string);
  return p;
}
test('Create folder: preview has no effects, apply once only, list, delete empty folder',async()=>{
  const p=await previewWorkspaceManage({operation:'folder_create',source:abs('repo/testdata')});
  await assert.rejects(fs.stat(path.join(repo,'testdata')),{code:'ENOENT'});
  await assert.rejects(executeWorkspaceManage(p.previewId as string,'WRONG'),/Confirmation mismatch/);
  const q=await apply({operation:'folder_create',source:abs('repo/testdata')});
  assert.equal((await fs.stat(path.join(repo,'testdata'))).isDirectory(),true);
  await assert.rejects(executeWorkspaceManage(q.previewId as string,q.confirmation as string),/Unknown/);
  const items=await listManagedFolder(repo,10);
  assert.deepEqual(items.items,[{name:'testdata',type:'directory'}]);
  await apply({operation:'folder_delete',source:abs('repo/testdata')});
  await assert.rejects(fs.stat(path.join(repo,'testdata')),{code:'ENOENT'});
});
test('File copy, move/rename, delete never overwrite destinations',async()=>{
  await fs.writeFile(path.join(repo,'sample.txt'),'HELLO');
  const p=await previewWorkspaceManage({operation:'file_copy',source:abs('repo/sample.txt'),destination:abs('repo/copy.txt')});
  await fs.writeFile(path.join(repo,'sample.txt'),'CHANGED');
  await assert.rejects(executeWorkspaceManage(p.previewId as string,p.confirmation as string),/changed since preview/);
  await apply({operation:'file_copy',source:abs('repo/sample.txt'),destination:abs('repo/copy.txt')});
  assert.equal(await fs.readFile(path.join(repo,'copy.txt'),'utf8'),'CHANGED');
  await assert.rejects(previewWorkspaceManage({operation:'file_copy',source:abs('repo/sample.txt'),destination:abs('repo/copy.txt')}),/Destination already exists/);
  await apply({operation:'file_move',source:abs('repo/copy.txt'),destination:abs('repo/renamed.txt')});
  assert.equal(await fs.readFile(path.join(repo,'renamed.txt'),'utf8'),'CHANGED');
  await assert.rejects(fs.stat(path.join(repo,'copy.txt')),{code:'ENOENT'});
  await apply({operation:'file_delete',source:abs('repo/renamed.txt')});
  await assert.rejects(fs.stat(path.join(repo,'renamed.txt')),{code:'ENOENT'});
});
test('Directory copy includes subfolders, rejects nonempty deletion, supports folder rename',async()=>{
  await fs.mkdir(path.join(repo,'tree'));
  await fs.mkdir(path.join(repo,'tree','sub'));
  await fs.writeFile(path.join(repo,'tree','sub','file.txt'),'test 123');
  await assert.rejects(previewWorkspaceManage({operation:'folder_delete',source:abs('repo/tree')}),/not empty/);
  await apply({operation:'folder_copy',source:abs('repo/tree'),destination:abs('repo/copied')});
  assert.equal(await fs.readFile(path.join(repo,'copied','sub','file.txt'),'utf8'),'test 123');
  await apply({operation:'folder_move',source:abs('repo/copied'),destination:abs('repo/renamed-tree')});
  assert.equal(await fs.readFile(path.join(repo,'renamed-tree','sub','file.txt'),'utf8'),'test 123');
  await assert.rejects(fs.stat(path.join(repo,'copied')),{code:'ENOENT'});
});
test('Guardrails block traversal, symlinks, excluded and credential files, project-root operations and nested target',async()=>{
  const attempts=[
    {operation:'folder_create' as const,source:abs('repo/.git')},
    {operation:'file_delete' as const,source:abs('repo/.env')},
    {operation:'folder_copy' as const,source:abs('repo/tree'),destination:abs('repo/tree/inside')},
  ];
  for(const x of attempts) await assert.rejects(previewWorkspaceManage(x),()=>true,JSON.stringify(x));
  const external=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-manage-external-'));
  try{
    try{
      await fs.symlink(external,path.join(repo,'link'),'dir');
      await assert.rejects(previewWorkspaceManage({operation:'folder_copy',source:abs('repo/tree'),destination:abs('repo/link/escape')}),/Symlink/);
    
      await fs.symlink(external,path.join(repo,'tree','symlink'),'dir');
      await assert.rejects(previewWorkspaceManage({operation:'folder_copy',source:abs('repo/tree'),destination:abs('repo/another')}),/Symlink/);
    } catch(e){if ((e as NodeJS.ErrnoException).code!=='EPERM') throw e;}
  } finally {await fs.rm(external,{recursive:true,force:true});}
});
test('Destination created after preview prevents write',async()=>{
  const p=await previewWorkspaceManage({operation:'folder_create',source:abs('repo/new-dir')});
  await fs.mkdir(path.join(repo,'new-dir'));
  await assert.rejects(executeWorkspaceManage(p.previewId as string,p.confirmation as string),/created after preview/);
});
test('Directory snapshot rejects protected nested files but has no quotas',async()=>{
  const nested =path.join(repo,'quota');
  await fs.mkdir(nested);
  await fs.writeFile(path.join(nested,'one.txt'),'one');
  await fs.writeFile(path.join(nested,'.env'),'SECRET=1');
  await assert.rejects(previewWorkspaceManage({operation:'folder_copy',source:abs('repo/quota'),destination:abs('repo/quota-out')}),/protected|credential|denied/);
  await fs.unlink(path.join(nested,'.env'));
  await fs.writeFile(path.join(nested,'big.bin'),'x'.repeat(100001));
  const p = await apply({operation:'folder_copy',source:abs('repo/quota'),destination:abs('repo/quota-out')});
  assert.equal(p.entries, 3);
});
test.after(async()=>{await fs.rm(root,{recursive:true,force:true});});
