import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {RemoteBrowser} from '../browser.mjs';

test('remote browser binds exact tab and one-use observation to semantic action',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-browser-test-'));
  let clicks=0,markers=0,profileDir;
  const page={
    currentUrl:'about:blank',closed:false,handlers:{},
    frame:{},mainFrame(){return this.frame;},
    url(){return this.currentUrl;},isClosed(){return this.closed;},
    title:async()=> 'Test page',bringToFront:async()=>{},
    goto:async function(url){this.currentUrl=url;this.handlers.framenavigated?.(this.frame);},
    on(name,handler){this.handlers[name]=handler;},
    locator(){return {ariaSnapshot:async()=>'- button "Run"'};},
    evaluate:async(_,position)=>{markers++;assert.deepEqual(position,{x:40,y:40});return true;},
    getByRole(role,options){
      assert.equal(role,'button');assert.deepEqual(options,{name:'Run',exact:true});
      return {waitFor:async()=>{},count:async()=>1,boundingBox:async()=>({x:20,y:30,width:40,height:20}),click:async()=>{clicks++;}};
    },
    close:async function(){this.closed=true;this.handlers.close?.();},
  };
  const context={
    pages:()=>[],newPage:async()=>page,on(){},close:async()=>{},
  };
  const browser=new RemoteBrowser({root,mode:'isolated',loadChromium:async()=>({
    launchPersistentContext:async(dir,options)=>{
      profileDir=dir;
      assert.equal(options.headless,false);
      return context;
    },
  })});
  try{
    await assert.rejects(browser.open('file:///secret'),/HTTP or HTTPS/);
    await assert.rejects(browser.observe(),/open a URL first/);
    const opened=await browser.open('https://example.test/');
    assert.ok(profileDir.endsWith(path.join('mcp-aggregator','browser-profile')));
    assert.equal(opened.url,'https://example.test/');
    assert.ok(opened.aria.includes('button "Run"'));
    const acted=await browser.act({observationId:opened.observationId,action:'click',role:'button',name:'Run'});
    assert.equal(clicks,1);
    assert.equal(markers,1);
    assert.equal(acted.actionCompleted,true);
    assert.equal(acted.cursorMarkerShown,true);
    await assert.rejects(browser.act({observationId:opened.observationId,action:'click',role:'button',name:'Run'}),/already used/);
    const stale=await browser.observe(opened.tabId);
    await page.goto('https://example.test/other');
    await assert.rejects(browser.act({observationId:stale.observationId,action:'click',role:'button',name:'Run'}),/navigated/);
    assert.equal(clicks,1);
    const sameUrl=await browser.observe(opened.tabId);
    await page.goto('https://example.test/other');
    await assert.rejects(browser.act({observationId:sameUrl.observationId,action:'click',role:'button',name:'Run'}),/navigated/);
    let pressedKey=null,uploadedFile=null;
    page.getByRole=(role)=>{
      if(role==='textbox')return {waitFor:async()=>{},count:async()=>1,boundingBox:async()=>null,press:async k=>{pressedKey=k;}};
      return {waitFor:async()=>{},count:async()=>1,boundingBox:async()=>null,setInputFiles:async f=>{uploadedFile=f;}};
    };
    const forPress=await browser.observe(opened.tabId);
    await browser.act({observationId:forPress.observationId,action:'press',role:'textbox',value:'ENTER'});
    assert.equal(pressedKey,'Enter','uppercase ENTER is normalized to Playwright Enter');
    const sampleFile=path.join(root,'sample.jpg');
    await import('node:fs/promises').then(fsp=>fsp.writeFile(sampleFile,'img'));
    const forUpload=await browser.observe(opened.tabId);
    await browser.act({observationId:forUpload.observationId,action:'upload',role:'button',name:'Upload',value:sampleFile});
    assert.equal(uploadedFile,sampleFile);
    const toClose=await browser.observe(opened.tabId);
    assert.deepEqual(await browser.act({observationId:toClose.observationId,action:'close'}),{action:'close',actionCompleted:true,closedTabId:opened.tabId,remainingTabs:0});
  }finally{
    await browser.shutdown();
    await rm(root,{recursive:true,force:true});
  }
});

test('remote browser uses Edge when Chrome is absent',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mcp-browser-fallback-'));
  const attempted=[];
  const context={pages:()=>[],on(){},close:async()=>{}};
  const browser=new RemoteBrowser({root,mode:'isolated',loadChromium:async()=>({
    launchPersistentContext:async(_dir,options)=>{
      attempted.push(options.channel);
      if(options.channel==='chrome')throw new Error("Executable doesn't exist: chrome");
      return context;
    },
  })});
  try{
    await browser.ensureContext();
    assert.deepEqual(attempted,['chrome','msedge']);
    assert.equal(browser.channel,'msedge');
  }finally{await browser.shutdown();await rm(root,{recursive:true,force:true});}
});
