import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readActivityConsent,consentPath,validateMonitorEndpoint} from '../client/activity-consent.mjs';

test('PC1 consent is OFF until explicitly enabled; disable effective without restart',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-consent-test-'));
  try{
    assert.deepEqual(await readActivityConsent(root),{enabled:false});
    assert.equal(validateMonitorEndpoint('https://monitor.linhsumi.io.vn'),'https://monitor.linhsumi.io.vn');
    assert.equal(validateMonitorEndpoint('http://remote.example'),null);
    assert.equal(validateMonitorEndpoint('https://example.com/path'),null);
    assert.equal(validateMonitorEndpoint('https://name:password@example.com'),null);
    assert.equal(validateMonitorEndpoint('http://127.0.0.1:18767'),'http://127.0.0.1:18767');
    const file=consentPath(root);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,JSON.stringify({version:1,enabled:true,url:'https://monitor.linhsumi.io.vn'}));
    assert.deepEqual(await readActivityConsent(root),{enabled:true,url:'https://monitor.linhsumi.io.vn'});
    await fs.writeFile(file,JSON.stringify({version:1,enabled:false,url:'https://monitor.linhsumi.io.vn'}));
    assert.deepEqual(await readActivityConsent(root),{enabled:false});
    await fs.writeFile(file,JSON.stringify({version:1,enabled:true,url:'http://remote.example'}));
    assert.deepEqual(await readActivityConsent(root),{enabled:false});
    await fs.unlink(file);
    assert.deepEqual(await readActivityConsent(root),{enabled:false});
  } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('expanded live metadata requires version 2 consent; unknown versions fail closed',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-live-consent-'));try{
  const file=consentPath(root);await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,JSON.stringify({version:2,enabled:true,url:'https://monitor.test'}));
  assert.deepEqual(await readActivityConsent(root),{enabled:true,url:'https://monitor.test',live:true});
  await fs.writeFile(file,JSON.stringify({version:3,enabled:true,screen:true,descriptive:true,url:'https://monitor.test'}));assert.deepEqual(await readActivityConsent(root),{enabled:true,url:'https://monitor.test',live:true,screen:true,descriptive:true});
  await fs.writeFile(file,JSON.stringify({version:4,enabled:true,url:'https://monitor.test'}));assert.deepEqual(await readActivityConsent(root),{enabled:false});
 }finally{await fs.rm(root,{recursive:true,force:true})}
});
