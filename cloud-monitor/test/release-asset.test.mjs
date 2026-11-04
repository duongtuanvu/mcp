import test from 'node:test';
import assert from 'node:assert/strict';
import {routeReleaseAsset} from '../src/release-asset-api.mjs';

const id='99ab814b-2aa2-4cce-9b6a-f5f76c534492';
test('public updates route is scoped to release UUID only and never reads user objects',async()=>{
 const reads=[];
 const env={UPDATE_RELEASES:{get:async key=>{
  reads.push(key);
  return {size:3,body:new Response('ZIP').body};
 }}};
 const url='https://ai.example.test/updates/'+id+'.zip';
 const response=await routeReleaseAsset(new Request(url),env,new URL(url).pathname);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'application/zip');
 assert.equal(await response.text(),'ZIP');
 assert.deepEqual(reads,['updates/stable/'+id+'.zip']);
 const head=await routeReleaseAsset(new Request(url,{method:'HEAD'}),env,new URL(url).pathname);
 assert.equal(head.status,200);assert.equal(head.body,null);
 assert.equal((await routeReleaseAsset(new Request('https://ai.example.test/updates/../private.txt'),env,'/updates/../private.txt')).status,404);
 assert.equal((await routeReleaseAsset(new Request('https://ai.example.test/updates/x.zip'),env,'/updates/x.zip')).status,404);
 assert.equal((await routeReleaseAsset(new Request(url,{method:'POST'}),env,'/updates/'+id+'.zip')).status,405);
 assert.equal(reads.length,2,'invalid release paths never access the private bucket');
});
test('updates do not require D1 but fail closed without R2 object',async()=>{
 const path='/updates/'+id+'.zip';
 assert.equal((await routeReleaseAsset(new Request('https://example.test'+path),{},path)).status,503);
 const res=await routeReleaseAsset(new Request('https://example.test'+path),
  {UPDATE_RELEASES:{get:async()=>null}},path);
 assert.equal(res.status,404);
});
