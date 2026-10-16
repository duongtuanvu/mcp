// Visible Chrome automation isolated from the user's normal browser profile.
import path from 'node:path';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';

const OBSERVATION_MAX_AGE_MS=60000;
const SNAPSHOT_LIMIT=16000;

async function showActionMarker(page,locator){
  if(typeof locator.boundingBox!=='function'||typeof page.evaluate!=='function')return false;
  const marker=(async()=>{
    const bounds=await locator.boundingBox({timeout:500});
    if(!bounds)return false;
    return page.evaluate(({x,y})=>{
      document.getElementById('__mcp_remote_cursor')?.remove();
      const dot=document.createElement('div');
      dot.id='__mcp_remote_cursor';
      Object.assign(dot.style,{
        position:'fixed',left:`${x}px`,top:`${y}px`,width:'30px',height:'30px',
        transform:'translate(-50%, -50%)',border:'3px solid #19b8fa',
        borderRadius:'50%',background:'rgba(25,184,250,.18)',
        boxShadow:'0 0 0 3px rgba(10,25,36,.65)',pointerEvents:'none',
        zIndex:'2147483647',transition:'opacity .3s ease',
      });
      document.documentElement.appendChild(dot);
      setTimeout(()=>{dot.style.opacity='0';},3000);
      setTimeout(()=>dot.remove(),3500);
      return true;
    },{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2});
  })().catch(()=>false);
  let timer;
  try{return await Promise.race([marker,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),600);})]);}
  finally{clearTimeout(timer);}
}

export class RemoteBrowser {
  constructor({root,channel='chrome',loadChromium}={}){
    this.profileDir=path.join(root,'mcp-aggregator','browser-profile');
    this.channel=channel;
    this.loadChromium=loadChromium??(async()=>(await import('playwright-core')).chromium);
    this.context=null;
    this.tabs=new Map();
    this.pageIds=new WeakMap();
    this.navigationVersions=new WeakMap();
    this.activeTabId=null;
    this.observations=new Map();
    this.launching=null;
  }

  async ensureContext(){
    if(this.context)return this.context;
    if(this.launching)return this.launching;
    this.launching=(async()=>{
      fs.mkdirSync(this.profileDir,{recursive:true});
      const chromium=await this.loadChromium();
      const options={channel:this.channel,headless:false,acceptDownloads:false};
      let context;
      try{context=await chromium.launchPersistentContext(this.profileDir,options);}
      catch(error){
        // Windows normally ships with Edge even when Chrome is not installed.
        if(this.channel!=='chrome'||!/not found|not installed|doesn't exist/i.test(error.message))throw error;
        context=await chromium.launchPersistentContext(this.profileDir,{...options,channel:'msedge'});
        this.channel='msedge';
      }
      this.context=context;
      context.on('close',()=>{
        if(this.context!==context)return;
        this.context=null;this.tabs.clear();this.observations.clear();this.activeTabId=null;
      });
      for(const page of context.pages())this.register(page);
      return context;
    })();
    try{return await this.launching;}finally{this.launching=null;}
  }

  register(page){
    let id=this.pageIds.get(page);
    if(id)return id;
    id=randomUUID();
    this.pageIds.set(page,id);
    this.navigationVersions.set(page,0);
    this.tabs.set(id,page);
    if(!this.activeTabId)this.activeTabId=id;
    page.on('close',()=>{
      this.tabs.delete(id);
      for(const [key,value] of this.observations){
        if(value.tabId===id)this.observations.delete(key);
      }
      if(this.activeTabId===id)this.activeTabId=this.tabs.keys().next().value??null;
    });
    page.on('framenavigated',frame=>{
      if(frame===page.mainFrame()){
        this.navigationVersions.set(page,(this.navigationVersions.get(page)??0)+1);
      }
    });
    return id;
  }

  async pageFor(tabId){
    if(!this.context)throw new Error('Remote browser is not open; open a URL first');
    const id=tabId??this.activeTabId;
    const page=this.tabs.get(id);
    if(!page||page.isClosed())throw new Error('Browser tab is missing or closed; list tabs again');
    return {id,page};
  }

  async tabsList(){
    if(!this.context)return [];
    const tabs=[];
    for(const [tabId,page] of this.tabs){
      if(page.isClosed())continue;
      tabs.push({tabId,url:page.url(),title:await page.title(),active:tabId===this.activeTabId});
    }
    return tabs;
  }

  async open(url,tabId){
    let parsed;
    try{parsed=new URL(url);}catch{throw new Error('url must be an absolute HTTP or HTTPS URL');}
    if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password){
      throw new Error('url must be an HTTP or HTTPS URL without embedded credentials');
    }
    const context=await this.ensureContext();
    let id,page;
    if(tabId){({id,page}=await this.pageFor(tabId));}
    else{
      const blank=[...this.tabs].find(([,candidate])=>candidate.url()==='about:blank'&&!candidate.isClosed());
      if(blank)[id,page]=blank;
      else{page=await context.newPage();id=this.register(page);}
    }
    this.activeTabId=id;
    await page.bringToFront();
    await page.goto(parsed.href,{waitUntil:'domcontentloaded',timeout:30000});
    return this.observe(id);
  }

  async observe(tabId){
    const {id,page}=await this.pageFor(tabId);
    const url=page.url();
    const title=await page.title();
    let aria='';
    try{aria=await page.locator('body').ariaSnapshot({timeout:5000});}
    catch(error){aria=`Accessibility snapshot unavailable: ${error.message}`;}
    const snapshot={tabId:id,url,title,aria:aria.slice(0,SNAPSHOT_LIMIT),
      truncated:aria.length>SNAPSHOT_LIMIT};
    const observationId=randomUUID(),createdAt=Date.now();
    this.observations.set(observationId,{
      tabId:id,url,createdAt,navigationVersion:this.navigationVersions.get(page)??0,
    });
    while(this.observations.size>16)this.observations.delete(this.observations.keys().next().value);
    return {...snapshot,observationId,expiresAt:new Date(createdAt+OBSERVATION_MAX_AGE_MS).toISOString()};
  }

  async focus(tabId){
    const {id,page}=await this.pageFor(tabId);
    await page.bringToFront();
    this.activeTabId=id;
    return this.observe(id);
  }

  async act({observationId,action,role,name,value}){
    const observed=this.observations.get(observationId);
    this.observations.delete(observationId);
    if(!observed)throw new Error('Browser observation is missing or already used; observe again');
    if(Date.now()-observed.createdAt>OBSERVATION_MAX_AGE_MS)throw new Error('Browser observation expired; observe again');
    if(!['click','fill','press','close'].includes(action))throw new Error('action must be click, fill, press or close');
    if(action!=='close'&&(typeof role!=='string'||!role.trim()||typeof name!=='string'||!name.trim())){
      throw new Error('role and name are required for a browser action');
    }
    if(['fill','press'].includes(action)&&(typeof value!=='string'))throw new Error('value is required for fill or press');
    const {page}=await this.pageFor(observed.tabId);
    if(page.url()!==observed.url||this.navigationVersions.get(page)!==observed.navigationVersion){
      throw new Error('Browser tab navigated since observation; observe again');
    }
    if(action==='close')return {action,actionCompleted:true,...await this.close(observed.tabId)};
    await page.bringToFront();
    this.activeTabId=observed.tabId;
    const locator=page.getByRole(role,{name,exact:true});
    await locator.waitFor({state:'visible',timeout:8000});
    if(page.url()!==observed.url||this.navigationVersions.get(page)!==observed.navigationVersion){
      throw new Error('Browser tab navigated while waiting for target; observe again');
    }
    const count=await locator.count();
    if(count!==1)throw new Error(`Browser target is ambiguous: ${count} matches for ${role} ${JSON.stringify(name)}`);
    const cursorMarkerShown=await showActionMarker(page,locator);
    if(action==='click')await locator.click({timeout:8000});
    else if(action==='fill')await locator.fill(value,{timeout:8000});
    else await locator.press(value,{timeout:8000});
    try{return {action,actionCompleted:true,cursorMarkerShown,...await this.observe(observed.tabId)};}
    catch(error){return {action,actionCompleted:true,cursorMarkerShown,observationError:error.message};}
  }

  async screenshot(tabId){
    const {id,page}=await this.pageFor(tabId);
    return {tabId:id,buffer:await page.screenshot({type:'png',fullPage:false,timeout:15000})};
  }

  async close(tabId){
    const {id,page}=await this.pageFor(tabId);
    await page.close();
    return {closedTabId:id,remainingTabs:this.tabs.size};
  }

  async shutdown(){
    if(this.launching){
      try{await this.launching;}catch{}
    }
    if(this.context){await this.context.close();this.context=null;}
  }
}
