import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {RemoteBrowser} from '../browser.mjs';

test('personal browser attaches over CDP without launching isolated Chrome and never closes personal context',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-personal-test-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await fs.mkdir(userDataDir,{recursive:true});
  await fs.writeFile(path.join(userDataDir,'DevToolsActivePort'),'43579\n/devtools/browser/fake\n');
  let endpoint='', launched=0, contextClosed=0, cdpClosed=0;
  let connectOptions;
  const downloadCalls=[];
  const page={
    on(){},url(){return 'https://example.org/'},title:async()=> 'Personal tab',
    isClosed:()=>false,mainFrame:()=>{},bringToFront:async()=>{},
    locator:()=>({ariaSnapshot:async()=>'- heading "Personal tab"'}),
  };
  const context={pages:()=>[page],on(){},close:async()=>{contextClosed++;},newPage:async()=>page};
  const fakeCDP={
    contexts:()=>[context],on(){},close:async()=>{cdpClosed++;},
    newBrowserCDPSession:async()=>({
      send:async(method,params)=>{downloadCalls.push([method,params]);},
      detach:async()=>{downloadCalls.push(['detach']);}
    })
  };
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:userDataDir,
    openPersonalChrome:()=>{launched++;},
    loadChromium:async()=>({
      connectOverCDP:async(url,options)=>{endpoint=url;connectOptions=options;return fakeCDP;},
      launchPersistentContext:async()=>{throw Error('must not launch isolated profile');}
    })
  });
  try{
    const tabs=await browser.tabsList();
    assert.equal(endpoint,'ws://127.0.0.1:43579/devtools/browser/fake');
    assert.deepEqual(connectOptions,{timeout:60000},'keep existing CDP connection options');
    assert.deepEqual(downloadCalls,[
      ['Browser.setDownloadBehavior',{behavior:'default'}],['detach']
    ]);
    await browser.tabsList();
    assert.equal(downloadCalls.length,2,'do not reset downloads again on a reused connection');
    assert.equal(launched,0);
    // CDP exposes tabs across Chrome profiles; do not adopt unverified tabs.
    assert.equal(tabs.length,0);
    await browser.shutdown();
    assert.equal(contextClosed,0);
    assert.equal(cdpClosed,0);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('personal CDP remains usable when native download reset fails',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-personal-download-failure-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await fs.mkdir(userDataDir,{recursive:true});
  await fs.writeFile(path.join(userDataDir,'DevToolsActivePort'),'43579\n/devtools/browser/fake\n');
  let detached=0;
  const context={pages:()=>[],on(){}};
  const connection={
    contexts:()=>[context],on(){},
    newBrowserCDPSession:async()=>({
      send:async()=>{throw Error('Unsupported download command');},
      detach:async()=>{detached++;}
    })
  };
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:userDataDir,
    loadChromium:async()=>({connectOverCDP:async()=>connection})
  });
  try{
    assert.deepEqual(await browser.tabsList(),[]);
    assert.equal(browser.context,context);
    assert.equal(browser.personalConnection,connection);
    assert.equal(detached,1);
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});

test('personal browser without consent never falls back to isolated profile',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-personal-denied-'));
  let started=0, isolatedLaunched=0;
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:path.join(root,'Absent Profile'),
    openPersonalChrome:()=>{started++;},
    loadChromium:async()=>({
      connectOverCDP:async()=>{throw Error('No port');},
      launchPersistentContext:async()=>{isolatedLaunched++;throw Error('unexpected');}
    })
  });
  try{
    await assert.rejects(browser.tabsList(),/remote debugging is not enabled/);
    assert.equal(started,1);
    assert.equal(isolatedLaunched,0);
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});

test('personal CDP endpoint rejects malformed WebSocket paths rather than guessing ports',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-personal-endpoint-'));
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:root});
  try{
    await fs.writeFile(path.join(root,'DevToolsActivePort'),'43456\n/evil/browser/attack\\n');
    assert.throws(()=>browser.personalEndpoint(),/Invalid personal browser DevTools WebSocket path/);
    await fs.writeFile(path.join(root,'DevToolsActivePort'),'0\n/devtools/browser/id\\n');
    assert.throws(()=>browser.personalEndpoint(),/Invalid personal Chrome debugging port/);
  }finally{await rm(root,{recursive:true,force:true});}
});


test('personal open uses Chrome profile-aware launcher, verifies actual profile path and never adopts other profile tabs',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'linsumi-browser-profile-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await fs.mkdir(userDataDir,{recursive:true});
  await fs.writeFile(path.join(userDataDir,'DevToolsActivePort'),'43579\n/devtools/browser/fake\n');
  const wrongProfilePage={
    url:()=> 'https://chatgpt.com/',title:async()=> 'Wrong Chrome profile',
    isClosed:()=>false,on(){},mainFrame:()=>({}),
  };
  let gotoCount=0,launchedUrl='',newPageCalls=0;
  const navigatedPaths=[];
  const pages=[];
  const unrelatedContext={pages:()=>[wrongProfilePage],on(){}};
  const verifiedPage={
    currentUrl:'',closed:false,handlers:{},
    url(){return this.currentUrl;},isClosed(){return this.closed;},
    on(name,cb){this.handlers[name]=cb;},mainFrame(){return {};},
    title:async()=> 'Verified personal tab',bringToFront:async()=>{},
    goto:async function(url){gotoCount++;navigatedPaths.push(url);this.currentUrl=url;},
    locator(selector){
      if(selector==='#profile_path')return {innerText:async()=>path.join(userDataDir,'Default')};
      return {ariaSnapshot:async()=>'- heading "Right profile"'};
    },
    close:async function(){this.closed=true;this.handlers.close?.();}
  };
  const context={pages:()=>pages,on(){},newPage:async()=>{newPageCalls++;throw Error('Must not call newPage on multi-profile CDP context');}};
  const conn={contexts:()=>[unrelatedContext,context],on(){}};
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:userDataDir,personalProfile:'Default',
    openPersonalChrome:url=>{
      launchedUrl=url;
      verifiedPage.currentUrl=url;
      pages.push(verifiedPage);
    },
    loadChromium:async()=>({connectOverCDP:async()=>conn})
  });
  try{
    const before=await browser.tabsList();
    assert.equal(before.length,0,'unverified tabs from other Chrome profiles must not be listed');
    const opened=await browser.open('https://example.org/');
    assert.equal(launchedUrl,'https://example.org/','open the requested URL directly, never a localhost probe');
    assert.equal(opened.verifiedProfile,'Default');
    assert.equal(opened.url,'https://example.org/');
    assert.equal(gotoCount,2);
    assert.deepEqual(navigatedPaths,['chrome://version/','https://example.org/']);
    assert.equal(newPageCalls,0);
    const after=await browser.tabsList();
    assert.equal(after.length,1);
    assert.equal(after[0].url,'https://example.org/');
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});

test('personal open refuses a different Chrome profile even if CDP reports successful connection',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'linsumi-browser-mismatch-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await fs.mkdir(userDataDir,{recursive:true});
  await fs.writeFile(path.join(userDataDir,'DevToolsActivePort'),'43579\n/devtools/browser/fake\n');
  let closed=false,navigated=false;
  const pages=[];
  const wrongTab={
    address:'',url(){return this.address;},isClosed:()=>closed,on(){},
    locator:()=>({innerText:async()=>path.join(userDataDir,'Profile 18')}),
    close:async()=>{closed=true;},goto:async url=>{wrongTab.address=url;if(url.includes('youtube'))navigated=true;}
  };
  const context={pages:()=>pages,on(){}};
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:userDataDir,personalProfile:'Default',
    openPersonalChrome:url=>{wrongTab.address=url;pages.push(wrongTab);},
    loadChromium:async()=>({connectOverCDP:async()=>({contexts:()=>[context],on(){}})})
  });
  try{
    await assert.rejects(browser.open('https://youtube.com/'),/profile mismatch/);
    assert.equal(navigated,false,'must never navigate an unverified Chrome profile');
    assert.equal(closed,true,'only the new verification tab is closed');
    assert.deepEqual(await browser.tabsList(),[]);
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});

test('personal open with preparedPersonalUrl succeeds even when user already had an existing tab at the same URL',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'linsumi-browser-multi-tab-'));
  const userDataDir=path.join(root,'Chrome','User Data');
  await fs.mkdir(userDataDir,{recursive:true});
  await fs.writeFile(path.join(userDataDir,'DevToolsActivePort'),'43579\n/devtools/browser/fake\n');
  const makeTab=(initialUrl,profileDir)=>({
    currentUrl:initialUrl,closed:false,handlers:{},
    url(){return this.currentUrl;},isClosed(){return this.closed;},
    on(name,cb){this.handlers[name]=cb;},mainFrame(){return {};},
    title:async()=> 'Zalo Web',bringToFront:async()=>{},
    goto:async function(url){this.currentUrl=url;},
    locator(selector){
      if(selector==='#profile_path')return {innerText:async()=>path.join(userDataDir,profileDir)};
      return {ariaSnapshot:async()=>'- heading "Zalo Web"'};
    },
    close:async function(){this.closed=true;this.handlers.close?.();}
  });
  const existingZaloTab=makeTab('https://chat.zalo.me/','Default');
  const newlyPreparedTab=makeTab('https://chat.zalo.me/','Default');
  const pages=[existingZaloTab];
  const context={pages:()=>pages,on(){}};
  const browser=new RemoteBrowser({root,mode:'personal',personalUserDataDir:userDataDir,personalProfile:'Default',
    openPersonalChrome:()=>{pages.push(newlyPreparedTab);},
    loadChromium:async()=>({connectOverCDP:async()=>({contexts:()=>[context],on(){}})})
  });
  try{
    // Simulate first call before CDP attach: preparePersonalTab opens a new tab while an old Zalo tab already exists
    await browser.preparePersonalTab('https://chat.zalo.me/');
    const opened=await browser.open('https://chat.zalo.me/');
    assert.equal(opened.verifiedProfile,'Default');
    assert.equal(opened.url,'https://chat.zalo.me/');
    assert.equal(existingZaloTab.isClosed(),false,'existing user tab is untouched');
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});
