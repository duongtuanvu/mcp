// MCP browser: consented personal Chrome via CDP, or explicitly isolated Playwright profile.
import path from 'node:path';
import fs from 'node:fs';

import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';

const OBSERVATION_MAX_AGE_MS=60000;
const SNAPSHOT_LIMIT=16000;
const KEY_ALIASES={
  ENTER:'Enter',RETURN:'Enter',ESC:'Escape',ESCAPE:'Escape',TAB:'Tab',
  SPACE:'Space',BACKSPACE:'Backspace',DELETE:'Delete',DEL:'Delete',INSERT:'Insert',
  HOME:'Home',END:'End',PAGEUP:'PageUp',PAGEDOWN:'PageDown',
  ARROWUP:'ArrowUp',ARROWDOWN:'ArrowDown',ARROWLEFT:'ArrowLeft',ARROWRIGHT:'ArrowRight',
  UP:'ArrowUp',DOWN:'ArrowDown',LEFT:'ArrowLeft',RIGHT:'ArrowRight',
};
function normalizePlaywrightKey(raw){
  if(typeof raw!=='string')return raw;
  const trimmed=raw.trim();
  if(!trimmed)return raw;
  if(trimmed.includes('+')){
    return trimmed.split('+').map(part=>{
      const p=part.trim();
      const up=p.toUpperCase();
      if(up==='CTRL'||up==='CONTROL')return 'Control';
      if(up==='ALT')return 'Alt';
      if(up==='SHIFT')return 'Shift';
      if(up==='META'||up==='CMD'||up==='WIN')return 'Meta';
      return KEY_ALIASES[up]||(p.length===1?p.toLowerCase():p);
    }).join('+');
  }
  return KEY_ALIASES[trimmed.toUpperCase()]||trimmed;
}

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
  constructor({root,channel='chrome',loadChromium,mode='personal',personalUserDataDir,personalProfile,openPersonalChrome,focusPersonalWindow=null}={}){
    if(!['personal','isolated'].includes(mode))throw Error('Browser mode must be personal or isolated');
    if(!['chrome','msedge'].includes(channel))throw Error('Browser channel must be chrome or msedge');
    this.profileDir=path.join(root,'mcp-aggregator','browser-profile');
    this.channel=channel;
    this.mode=mode;
    const localAppData=process.env.LOCALAPPDATA||path.join(process.env.USERPROFILE||'', 'AppData','Local');
    this.personalUserDataDir=personalUserDataDir||process.env.MCP_BROWSER_PERSONAL_USER_DATA_DIR||
      path.join(localAppData,...(channel==='msedge'?['Microsoft','Edge','User Data']:['Google','Chrome','User Data']));
    this.personalProfile=personalProfile||process.env.MCP_BROWSER_PERSONAL_PROFILE||null;
    this.openPersonalChrome=openPersonalChrome??(url=>this.startPersonalChrome(url));
    this.focusPersonalWindow=focusPersonalWindow;
    this.preparedPersonalUrl=null;
    // A Windows foreground denial is recoverable via observed desktop Click.
    // Never silently switch profile or create another browser window.
    this.foregroundRecovery=null;
    this.loadChromium=loadChromium??(async()=>(await import('playwright-core')).chromium);
    this.context=null;
    this.personalConnection=null;
    this.tabs=new Map();
    this.pageIds=new WeakMap();
    this.navigationVersions=new WeakMap();
    this.activeTabId=null;
    this.observations=new Map();
    this.launching=null;
    this.lastPersonalLaunchAt=0;
  }

  resetContext(context){
    if(this.context!==context)return;
    this.context=null;this.personalConnection=null;
    this.tabs.clear();this.observations.clear();this.activeTabId=null;
    this.pageIds=new WeakMap();
    this.navigationVersions=new WeakMap();
  }

  personalEndpoint(){
    // Chrome 144+ writes this only when Remote Debugging is enabled in
    // chrome://inspect/#remote-debugging. It is not a password or cookie store.
    const portFile=path.join(this.personalUserDataDir,'DevToolsActivePort');
    let parts;
    try{parts=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
    const port=Number(parts[0]);
    const webSocketPath=parts[1]?.trim();
    if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid personal Chrome debugging port');
    // Chrome 144+ consented DevTools serves WebSocket directly; its HTTP
    // /json/version discovery endpoint may return 404. The second line is
    // the browser WebSocket path, scoped to Chrome's live debugging session.
    if(!webSocketPath?.startsWith('/devtools/browser/') ||
       !/^[a-z0-9._-]+$/i.test(webSocketPath.slice('/devtools/browser/'.length))){
      throw Error('Invalid personal browser DevTools WebSocket path');
    }
    return 'ws://127.0.0.1:'+port+webSocketPath;
  }

  async startPersonalChrome(targetUrl){
    if(process.platform!=='win32')throw Error('Automatic personal browser launch requires Windows');
    const isEdge=this.channel==='msedge';
    const filename=isEdge?'msedge.exe':'chrome.exe';
    const candidates=isEdge?[
      path.join(process.env['ProgramFiles(x86)']||'', 'Microsoft','Edge','Application',filename),
      path.join(process.env.ProgramFiles||'', 'Microsoft','Edge','Application',filename),
    ]:[
      path.join(process.env.ProgramFiles||'', 'Google','Chrome','Application',filename),
      path.join(process.env['ProgramFiles(x86)']||'', 'Google','Chrome','Application',filename),
      path.join(process.env.LOCALAPPDATA||'', 'Google','Chrome','Application',filename),
    ];
    const custom=process.env.MCP_BROWSER_PERSONAL_EXECUTABLE;
    const executable=custom||candidates.find(candidate=>fs.existsSync(candidate));
    if(!executable||!fs.existsSync(executable))throw Error('Personal '+(isEdge?'Edge':'Chrome')+' executable not found. Configure MCP_BROWSER_PERSONAL_EXECUTABLE.');
    // Do not pass --user-data-dir or --remote-debugging-port: they would
    // create an isolated profile or bypass Chrome's personal-profile consent.
    const profile=this.personalProfile;
    if(profile&&!/^(Default|Profile [1-9]\d{0,2})$/.test(profile))throw Error('Invalid MCP_BROWSER_PERSONAL_PROFILE');
    const args=profile?['--profile-directory='+profile]:[];
    if(targetUrl){
      let target;
      try{target=new URL(targetUrl);}catch{throw Error('Invalid personal browser target URL');}
      if((!['http:','https:'].includes(target.protocol)||target.username||target.password)&&targetUrl!=='about:blank')
        throw Error('Personal browser target must be an HTTP(S) URL without credentials or a blank tab');
      args.push('--new-tab',targetUrl);
    }else{
      args.push((isEdge?'edge':'chrome')+'://inspect/#remote-debugging');
    }
    const child=spawn(executable,args,{detached:true,stdio:'ignore',windowsHide:false});
    child.on('error',()=>{});
    child.unref();
    // User-visible navigation should foreground the existing personal Chrome.
    // The native CDP UIA scanner works independently of foreground, so focus
    // denial must never prevent CDP attach or the verified Allow action.
    this.foregroundRecovery=null;
    if(targetUrl&&this.focusPersonalWindow){
      try{
        const status=await this.focusPersonalWindow({channel:this.channel,targetUrl,executable});
        if(status!=='focused')this.foregroundRecovery={status:String(status)};
      }catch(error){
        this.foregroundRecovery={status:String(error?.message||error).slice(0,200)};
      }
    }
  }

  async preparePersonalTab(url='about:blank'){
    if(this.preparedPersonalUrl){
      if(this.preparedPersonalUrl!==url)throw Error('PERSONAL_BROWSER_OPEN_PENDING: finish the previous browser request first');
      return;
    }
    // Launch the actual requested URL (or a blank tab), not a localhost
    // verification page. Chrome itself handles reuse of the personal profile.
    await this.openPersonalChrome(url);
    this.preparedPersonalUrl=url;
  }

  async openVerifiedPersonalTab(context,targetUrl){
    if(!this.personalProfile)throw Error('Personal profile was not selected');
    const allContexts=()=>this.personalConnection?.contexts()||[context];
    let page=null,verifiedContext=null;
    try{
      const prepared=this.preparedPersonalUrl;
      if(prepared&&prepared!==targetUrl)
        throw Error('PERSONAL_BROWSER_OPEN_PENDING: pending URL does not match the requested URL');
      const originalPages=new Set(allContexts().flatMap(item=>item.pages()));
      if(!prepared)await this.openPersonalChrome(targetUrl);
      // The target URL was opened by Chrome in its selected personal profile.
      // Never create a localhost probe or adopt a tab from an unrelated context.
      const matchesFor=()=>allContexts().flatMap(item=>item.pages()
        .filter(candidate=>{
          if(candidate.isClosed()||(!prepared&&originalPages.has(candidate)))return false;
          const current=candidate.url();
          if(current===targetUrl)return true;
          if(targetUrl==='about:blank')return ['about:blank','chrome://newtab/','edge://newtab/'].includes(current);
          try{
            const wanted=new URL(targetUrl),actual=new URL(current);
            return actual.origin===wanted.origin&&actual.pathname===wanted.pathname;
          }catch{return false;}
        }).map(candidate=>({candidate,item})));
      let matches=[];
      for(let attempt=0;attempt<80;attempt++){
        matches=matchesFor();
        if(matches.length>=1)break;
        await new Promise(resolve=>setTimeout(resolve,200));
      }
      if(matches.length<1)
        throw Error('PERSONAL_BROWSER_TARGET_NOT_VISIBLE: requested website tab is not available in the approved CDP connection');
      const canonical=value=>path.win32.normalize(value.trim()).replace(/[\\/]+$/,'').toLowerCase();
      const expected=path.join(this.personalUserDataDir,this.personalProfile);
      if(matches.length===1){
        page=matches[0].candidate;verifiedContext=matches[0].item;
        // Verify the Chrome profile with its own profile path before any AI
        // action. This uses the SAME requested tab, never a temporary tab.
        await page.goto((this.channel==='msedge'?'edge':'chrome')+'://version/',{waitUntil:'domcontentloaded',timeout:15000});
        const actual=await page.locator('#profile_path').innerText({timeout:5000});
        if(canonical(actual)!==canonical(expected))
          throw Error('Browser profile mismatch: expected '+expected+' but got '+actual);
      }else{
        // When the user already had one or more tabs open at the same URL before
        // CDP attached (`prepared` flow), pick the newest matching tab in the
        // verified personal profile rather than failing with AMBIGUOUS.
        let lastMismatch=null;
        for(let i=matches.length-1;i>=0;i--){
          const candidate=matches[i].candidate;
          try{
            await candidate.goto((this.channel==='msedge'?'edge':'chrome')+'://version/',{waitUntil:'domcontentloaded',timeout:15000});
            const actual=await candidate.locator('#profile_path').innerText({timeout:5000});
            if(canonical(actual)===canonical(expected)){
              page=candidate;verifiedContext=matches[i].item;
              break;
            }
            lastMismatch=actual;
            await candidate.goto(targetUrl,{waitUntil:'domcontentloaded',timeout:15000}).catch(()=>{});
          }catch{}
        }
        if(!page){
          if(lastMismatch)throw Error('Browser profile mismatch: expected '+expected+' but got '+lastMismatch);
          throw Error('PERSONAL_BROWSER_TARGET_NOT_VISIBLE: requested website tab is not available in the approved CDP connection');
        }
      }
      this.preparedPersonalUrl=null;
      this.context=verifiedContext;
      return page;
    }catch(error){
      if(page)await page.close().catch(()=>{});
      this.preparedPersonalUrl=null;
      throw error;
    }
  }

  async connectPersonal(chromium){
    // browser__Open prepares and focuses its personal tab before calling
    // this method. Read-only browser__Tabs retains its original connect flow.
    let endpoint=this.personalEndpoint();
    if(!endpoint){
      if(!this.preparedPersonalUrl&&Date.now()-this.lastPersonalLaunchAt>8000){
        this.lastPersonalLaunchAt=Date.now();
        await this.openPersonalChrome();
      }
      // Give Chrome a chance to start after being closed. Do not auto-enable
      // debugging or silently open a different profile.
      for(let i=0;i<30&&!endpoint;i++){
        await new Promise(resolve=>setTimeout(resolve,250));
        endpoint=this.personalEndpoint();
      }
    }
    if(!endpoint)throw Error('Personal '+(this.channel==='msedge'?'Edge':'Chrome')+
      ' opened or detected, but remote debugging is not enabled. In your personal browser, open '+
      (this.channel==='msedge'?'edge':'chrome')+
      '://inspect/#remote-debugging, enable Remote Debugging, then retry. MCP will not switch to an isolated profile automatically.');
    let connection;
    try{connection=await chromium.connectOverCDP(endpoint,{timeout:60000});}
    catch(error){throw Error('Cannot attach to personal browser CDP. Approve the browser debugging prompt, then retry. Details: '+error.message);}
    const context=connection.contexts()[0];
    if(!context){
      // Do not close() a personal Chrome process as a recovery action.
      throw Error('Personal browser CDP did not expose a browser context');
    }
    // Playwright CDP attach can name downloads by GUID and redirect their path.
    // Restore only the default browser context's native download behavior.
    if(typeof connection.newBrowserCDPSession==='function'){
      let session;
      try{
        session=await connection.newBrowserCDPSession();
        await session.send('Browser.setDownloadBehavior',{behavior:'default'});
      }catch{
        // A download-policy reset failure must not break the existing CDP flow.
        console.warn('[mcp-browser] Could not restore personal browser download behavior');
      }finally{
        if(session)await session.detach().catch(()=>{});
      }
    }
    this.personalConnection=connection;
    connection.on('disconnected',()=>{
      // The verified profile can belong to a different CDP context from
      // contexts()[0]. Only the current attachment may clear our state.
      if(this.personalConnection===connection)this.resetContext(this.context);
    });
    return context;
  }

  async ensureContext(){
    // An exited Chrome can leave an old context object behind before the
    // asynchronous disconnected event fires. Never reuse that stale CDP.
    if(this.mode==='personal'&&this.personalConnection?.isConnected?.()===false){
      this.resetContext(this.context);
    }
    if(this.context)return this.context;
    if(this.launching)return this.launching;
    this.launching=(async()=>{
      const chromium=await this.loadChromium();
      let context;
      if(this.mode==='personal'){
        context=await this.connectPersonal(chromium);
      }else{
        fs.mkdirSync(this.profileDir,{recursive:true});
        const options={channel:this.channel,headless:false,acceptDownloads:false};
        try{context=await chromium.launchPersistentContext(this.profileDir,options);}
        catch(error){
          if(this.channel!=='chrome'||!/not found|not installed|doesn't exist/i.test(error.message))throw error;
          context=await chromium.launchPersistentContext(this.profileDir,{...options,channel:'msedge'});
          this.channel='msedge';
        }
        context.on('close',()=>this.resetContext(context));
      }
      this.context=context;
      // CDP can expose unrelated Chrome profiles; do not adopt their tabs.
      if(this.mode==='isolated')for(const page of context.pages())this.register(page);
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
    // Do not trigger a new Chrome consent prompt just to access a stale tab ID.
    if(this.mode==='personal'&&this.personalConnection?.isConnected?.()===false){
      this.resetContext(this.context);
    }
    if(!this.context){
      if(this.mode!=='personal')throw new Error('Remote browser is not open; open a URL first');
      if(tabId)throw new Error('Remote browser is not connected or its tab session expired; open a URL again');
      await this.ensureContext();
    }
    const id=tabId??this.activeTabId;
    const page=this.tabs.get(id);
    if(!page||page.isClosed())throw new Error('Browser tab is missing or closed; list tabs again');
    return {id,page};
  }

  async tabsList(){
    if(!this.context){
      if(this.mode==='personal')await this.ensureContext();
      else return [];
    }
    const tabs=[];
    for(const [tabId,page] of this.tabs){
      if(page.isClosed())continue;
      tabs.push({tabId,url:page.url(),title:await page.title(),active:tabId===this.activeTabId});
    }
    return tabs;
  }

  async open(url='about:blank',tabId){
    let parsed;
    try{parsed=new URL(url||'about:blank');}catch{throw new Error('url must be an absolute HTTP or HTTPS URL');}
    if((!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)&&parsed.href!=='about:blank'){
      throw new Error('url must be an HTTP or HTTPS URL without embedded credentials');
    }
    const context=await this.ensureContext();
    let id,page;
    if(tabId){({id,page}=await this.pageFor(tabId));}
    else{
      if(this.mode==='personal'){
        page=await this.openVerifiedPersonalTab(context,parsed.href);
        id=this.register(page);
      }else{
        const blank=[...this.tabs].find(([,candidate])=>candidate.url()==='about:blank'&&!candidate.isClosed());
        if(blank)[id,page]=blank;
        else{page=await context.newPage();id=this.register(page);}
      }
    }
    this.activeTabId=id;
    await page.bringToFront();
    await page.goto(parsed.href,{waitUntil:'domcontentloaded',timeout:30000});
    const snapshot=await this.observe(id);
    return this.mode==='personal'?{...snapshot,verifiedProfile:this.personalProfile}:snapshot;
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
    if(!['click','fill','press','upload','close'].includes(action))throw new Error('action must be click, fill, press, upload or close');
    if(action!=='close'&&(typeof role!=='string'||!role.trim()||
       (name!==undefined&&(typeof name!=='string'||!name.trim())))){
      throw new Error('role is required; name, if supplied, must be nonempty');
    }
    if(['fill','press','upload'].includes(action)&&(typeof value!=='string'||(action==='upload'&&!value.trim())))
      throw new Error('value is required for fill, press or upload');
    if(action==='upload'){
      const filePath=value.trim();
      if(!path.isAbsolute(filePath)||!fs.existsSync(filePath))
        throw new Error('upload value must be an existing absolute file path');
    }
    const {page}=await this.pageFor(observed.tabId);
    if(page.url()!==observed.url||this.navigationVersions.get(page)!==observed.navigationVersion){
      throw new Error('Browser tab navigated since observation; observe again');
    }
    if(action==='close')return {action,actionCompleted:true,...await this.close(observed.tabId)};
    await page.bringToFront();
    this.activeTabId=observed.tabId;
    // An unnamed accessible element can still be targeted when its role
    // uniquely identifies it. Never pick first()/nth() or guess a name.
    const locator=name===undefined?page.getByRole(role):page.getByRole(role,{name,exact:true});
    await locator.waitFor({state:'visible',timeout:8000});
    if(page.url()!==observed.url||this.navigationVersions.get(page)!==observed.navigationVersion){
      throw new Error('Browser tab navigated while waiting for target; observe again');
    }
    const count=await locator.count();
    if(count!==1)throw new Error(`Browser target is ambiguous: ${count} matches for ${role} ${name===undefined?'(unnamed selector)':JSON.stringify(name)}`);
    const cursorMarkerShown=await showActionMarker(page,locator);
    if(action==='click')await locator.click({timeout:8000});
    else if(action==='fill')await locator.fill(value,{timeout:8000});
    else if(action==='press')await locator.press(normalizePlaywrightKey(value),{timeout:8000});
    else if(action==='upload'){
      const filePath=value.trim();
      if(typeof locator.setInputFiles==='function'){
        try{
          await locator.setInputFiles(filePath,{timeout:4000});
        }catch{
          if(typeof page.waitForEvent==='function'){
            const chooserPromise=page.waitForEvent('filechooser',{timeout:8000});
            await locator.click({timeout:8000});
            const chooser=await chooserPromise;
            await chooser.setFiles(filePath);
          }else throw new Error('Browser target does not accept file upload');
        }
      }else if(typeof page.waitForEvent==='function'){
        const chooserPromise=page.waitForEvent('filechooser',{timeout:8000});
        await locator.click({timeout:8000});
        const chooser=await chooserPromise;
        await chooser.setFiles(filePath);
      }else{
        throw new Error('Browser target does not support file upload');
      }
    }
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
    if(this.context&&this.mode==='isolated')await this.context.close();
    // A CDP attachment is not ownership of the user's personal browser.
    // Never close its tabs or browser window on shutdown.
    this.context=null;this.personalConnection=null;
    this.preparedPersonalUrl=null;
    this.foregroundRecovery=null;
  }
}







