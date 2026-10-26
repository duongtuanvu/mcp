import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHostname,hashText} from '../src/worker.mjs';
test('per-device hostname is deterministic',()=>{
  const id='b5603883-1456-4627-81da-a185212b7d54';
  assert.equal(makeHostname(id,'linhsumi.io.vn'),'pc-b56038831456462781daa185212b7d54.linhsumi.io.vn');
});
test('invalid device and domain are rejected',()=>{
  assert.throws(()=>makeHostname('pc2','linhsumi.io.vn'));
  assert.throws(()=>makeHostname('b5603883-1456-4627-81da-a185212b7d54','bad$domain'));
});
test('activation code hashes do not expose their plaintext',async()=>{
  const digest=await hashText('abc');
  assert.equal(digest.length,64);
  assert.notEqual(digest,'abc');
  assert.equal(digest,await hashText('abc'));
});
