import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {RemoteBrowser} from '../browser.mjs';

async function fixture(){
  const root=await mkdtemp(path.join(tmpdir(),'linsumi-cdp-reuse-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await mkdir(userDataDir,{recursive:true});
  await writeFile(path.join(userDataDir,'DevToolsActivePort'),
    ['43579','/devtools/browser/fake',''].join(String.fromCharCode(10)));
  const pages=[],connections=[];
  let newPageCalls=0,launches=0;
  const other={pages:()=>[],on(){}};
  const verified={pages:()=>pages,on(){},newPage(){newPageCalls++;throw Error('Cross-profile newPage is forbidden');}};
  function connect(){
    let connected=true,disconnectHandler=()=>{};
    const connection={
      contexts:()=>[other,verified],
      on(event,handler){if(event==='disconnected')disconnectHandler=handler;},
      isConnected:()=>connected,
      disconnect(emit=true){connected=false;if(emit)disconnectHandler();}
    };
    connections.push(connection);
    return connection;
  }
  const browser=new RemoteBrowser({
    root,mode:'personal',personalUserDataDir:userDataDir,personalProfile:'Default',
    openPersonalChrome:url=>{
      launches++;
      let currentUrl=url,closed=false;
      const handlers={},frame={};
      pages.push({
        url:()=>currentUrl,isClosed:()=>closed,
        on(event,handler){handlers[event]=handler;},
        mainFrame:()=>frame,
        title:async()=> 'Verified test page',
        bringToFront:async()=>{},
        async goto(target){currentUrl=target;handlers.framenavigated?.(frame);},
        locator(selector){
          if(selector==='#profile_path')return {innerText:async()=>path.join(userDataDir,'Default')};
          return {ariaSnapshot:async()=>'- heading "Verified test page"'};
        },
        async close(){closed=true;handlers.close?.();}
      });
    },
    loadChromium:async()=>({connectOverCDP:async()=>connect()})
  });
  return {
    browser,connections,
    getLaunches:()=>launches,getNewPageCalls:()=>newPageCalls,
    async cleanup(){await browser.shutdown();await rm(root,{recursive:true,force:true});}
  };
}

test('CDP is attached only once while opening multiple new verified personal tabs',async()=>{
  const f=await fixture();
  try{
    const a=await f.browser.open('https://example.org/a');
    const b=await f.browser.open('https://example.org/b');
    assert.equal(a.verifiedProfile,'Default');
    assert.equal(b.verifiedProfile,'Default');
    assert.notEqual(a.tabId,b.tabId);
    assert.equal(f.connections.length,1);
    assert.equal(f.getLaunches(),2);
    assert.equal(f.getNewPageCalls(),0);
    assert.equal((await f.browser.tabsList()).length,2);
    assert.equal(f.connections.length,1);
  }finally{await f.cleanup();}
});

test('disconnect clears the verified context even if it is not contexts()[0]',async()=>{
  const f=await fixture();
  try{
    await f.browser.open('https://example.org/a');
    f.connections[0].disconnect();
    assert.equal(f.browser.context,null);
    assert.equal(f.browser.tabs.size,0);
    assert.deepEqual(await f.browser.tabsList(),[]);
    assert.equal(f.connections.length,2);
    f.connections[0].disconnect();
    assert.ok(f.browser.context,'old disconnect must not clear a newer connection');
  }finally{await f.cleanup();}
});

test('stale tab access must not silently request another Chrome CDP approval',async()=>{
  const f=await fixture();
  try{
    const first=await f.browser.open('https://example.org/a');
    f.connections[0].disconnect(false);
    await assert.rejects(f.browser.observe(first.tabId),/not connected or its tab session expired/);
    assert.equal(f.connections.length,1);
    await f.browser.open('https://example.org/b');
    assert.equal(f.connections.length,2);
  }finally{await f.cleanup();}
});
