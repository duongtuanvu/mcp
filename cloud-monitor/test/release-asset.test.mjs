import test from 'node:test';
import assert from 'node:assert/strict';
import {routeReleaseAsset} from '../src/release-asset-api.mjs';

const id='99ab814b-2aa2-4cce-9b6a-f5f76c534492';
test('public updates route is scoped to release UUID only and never reads user objects',async()=>{
 const reads=[];
 const env={UPDATE_RELEASES:{
  head:async()=>({size:3}),
  get:async key=>{
    reads.push(key);
    return {size:3,body:new Response('ZIP').body};
  },
 }};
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
 assert.equal(reads.length,1,'invalid release paths never read R2 objects; HEAD only requests metadata');
});
test('updates do not require D1 but fail closed without R2 object',async()=>{
 const path='/updates/'+id+'.zip';
 assert.equal((await routeReleaseAsset(new Request('https://example.test'+path),{},path)).status,503);
 const res=await routeReleaseAsset(new Request('https://example.test'+path),
  {UPDATE_RELEASES:{get:async()=>null}},path);
 assert.equal(res.status,404);
});

test('a single open-ended byte range returns exact R2 suffix and 206',async()=>{
 const reads=[];
 const full=new TextEncoder().encode('SIGNED-ZIP-CONTENTS');
 const env={UPDATE_RELEASES:{
   head:async key=>({size:full.byteLength}),
   get:async (key,options)=>{
     reads.push({key,options});
     const start=options?.range?.offset||0;
     return {size:full.byteLength,body:new Response(full.slice(start)).body};
   },
 }};
 const url='https://ai.example.test/updates/'+id+'.zip';
 const res=await routeReleaseAsset(new Request(url,{headers:{range:'bytes=7-'}}),env,new URL(url).pathname);
 assert.equal(res.status,206);
 assert.equal(res.headers.get('accept-ranges'),'bytes');
 assert.equal(res.headers.get('content-range'),'bytes 7-'+(full.byteLength-1)+'/'+full.byteLength);
 assert.equal(res.headers.get('content-length'),String(full.byteLength-7));
 assert.equal(await res.text(),'ZIP-CONTENTS');
 assert.deepEqual(reads,[{key:'updates/stable/'+id+'.zip',options:{range:{offset:7}}}]);
});

test('invalid range never reads the release body and responds with 416',async()=>{
 const reads=[];
 const env={UPDATE_RELEASES:{
  head:async key=>({size:100}),
  get:async key=>{reads.push(key);return null;},
 }};
 const url='https://ai.example.test/updates/'+id+'.zip';
 for(const range of ['bytes=100-','bytes=-5','bytes=0-5','bytes=0-1,10-12','bytes=99999999999999999-']){
   const response=await routeReleaseAsset(new Request(url,{headers:{range}}),env,new URL(url).pathname);
   assert.equal(response.status,416,range);
   assert.equal(response.headers.get('content-range'),'bytes */100');
 }
 assert.deepEqual(reads,[]);
});
