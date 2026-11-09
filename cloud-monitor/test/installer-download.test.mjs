import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
for(const method of ['GET','HEAD'])test(method+' public installer redirects to R2 latest',async()=>{
 const res=await worker.fetch(new Request('https://ai.linhsumi.io.vn/download',{method}),{});
 assert.equal(res.status,302);
 assert.equal(res.headers.get('location'),'https://download.linhsumi.io.vn/LinSuMi-Setup.exe');
 assert.equal(res.headers.get('cache-control'),'no-store');
});
test('public installer forbids POST',async()=>{
 const res=await worker.fetch(new Request('https://ai.linhsumi.io.vn/download',{method:'POST'}),{});
 assert.equal(res.status,405);
});
