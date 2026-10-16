import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {archiveName,platformName,checksumFor,verifiedSha256,extractBinaryFromZip,validateProfile,validateTunnelId,validatedDatabaseUrl} from '../shared.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';

test('release naming and platform selection',()=>{
  assert.equal(platformName('win32','x64'),'windows-amd64');
  assert.equal(platformName('linux','arm64'),'linux-arm64');
  assert.equal(archiveName('v0.0.16','linux-amd64'),'tunnel-client-v0.0.16-linux-amd64.zip');
  assert.throws(()=>platformName('darwin','x64'),/Unsupported/);
});
test('checksums reject a corrupt release',()=>{
  const data=Buffer.from('test data');
  const sha=createHash('sha256').update(data).digest('hex');
  const manifest=`${sha}  tunnel-client-v0.0.16-linux-amd64.zip\n`;
  assert.equal(checksumFor(manifest,'tunnel-client-v0.0.16-linux-amd64.zip'),sha);
  verifiedSha256(data,sha);
  assert.throws(()=>verifiedSha256(Buffer.from('different'),sha),/mismatch/);
});
test('validates tunnel, profile and DB URL without printing secrets',()=>{
  assert.equal(validateProfile('local-source-db'),'local-source-db');
  assert.equal(validateTunnelId('tunnel_0123456789abcdef0123456789abcdef'),'tunnel_0123456789abcdef0123456789abcdef');
  assert.equal(validatedDatabaseUrl('postgresql://tester:password@localhost:5432/eco3'),'postgresql://tester:password@localhost:5432/eco3');
  assert.throws(()=>validateProfile('../hack'));
  assert.throws(()=>validateTunnelId('bad'));
  assert.throws(()=>validatedDatabaseUrl('mssql://a:b@localhost/db'));
});
test('ZIP extraction selects only expected executable, ignores unrelated files',()=>{
  const tmp=mkdtempSync(path.join(os.tmpdir(),'mcp-zip-test-'));
  try{
    const zip=path.join(tmp,'archive.zip');
    const python=`import zipfile\np=r'${zip}'\nwith zipfile.ZipFile(p,'w',compression=zipfile.ZIP_DEFLATED) as z:\n z.writestr('untrusted/subdir/notes.txt','ignore me')\n z.writestr('bin/tunnel-client',b'B'*12000)\n`;
    // Python is used only to construct an offline test ZIP; not required by installer.
    execFileSync(process.platform==='win32'?'python':'python3',['-c',python]);
    const extracted=extractBinaryFromZip(readFileSync(zip),'tunnel-client');
    assert.equal(extracted.length,12000);
    assert.equal(extracted[0],66);
    assert.throws(()=>extractBinaryFromZip(readFileSync(zip),'tunnel-client.exe'),/exactly one/);
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
