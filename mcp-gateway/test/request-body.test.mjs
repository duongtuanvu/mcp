import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {readBoundedBody,RequestBodyTooLarge,MAX_MCP_BODY_BYTES} from '../request-body.mjs';

const input = (header = undefined) => {
 const req = new PassThrough();
 req.headers = header === undefined ? {} : {'content-length': String(header)};
 return req;
};

test('MCP JSON-RPC body limit is bounded to 8 MiB',()=>{
 assert.equal(MAX_MCP_BODY_BYTES,8*1024*1024);
});
test('accepts JSON below the limit and correctly assembles chunks',async()=>{
 const req=input();
 const promise=readBoundedBody(req,128);
 req.write(Buffer.from('{"jsonrpc":'));
 req.end(Buffer.from('"2.0"}'));
 assert.equal(await promise,'{"jsonrpc":"2.0"}');
});
test('rejects Content-Length over limit before reading',async()=>{
 const req=input(129);
 await assert.rejects(readBoundedBody(req,128),RequestBodyTooLarge);
});
test('rejects invalid or unsafe Content-Length header',async()=>{
 for(const length of ['Infinity','1.2','999999999999999999999','-1']){
  const req=input(length);
  await assert.rejects(readBoundedBody(req,128),RequestBodyTooLarge);
 }
});
test('rejects chunked streaming beyond max bytes',async()=>{
 const req=input();
 const promise=readBoundedBody(req,16);
 req.write(Buffer.alloc(10,65));
 req.write(Buffer.alloc(10,66));
 await assert.rejects(promise,RequestBodyTooLarge);
 req.destroy();
});
test('exact boundary is allowed',async()=>{
 const req=input(16),promise=readBoundedBody(req,16);
 req.end('1234567890123456');
 assert.equal(await promise,'1234567890123456');
});
