import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {channelFromProgId,progIdFromRegOutput,windowsDefaultChannel,chromiumUserDataDir,recentProfile,largestProfile,retainedProfileBytes,discoverPersonalBrowser} from '../browser-preferences.mjs';

test('Windows HTTPS association maps Chrome and Edge; no guessing other defaults',()=>{
  assert.equal(progIdFromRegOutput('HKEY_CURRENT_USER\\...\n    ProgId    REG_SZ    MSEdgeHTM\n'),'MSEdgeHTM');
  assert.equal(channelFromProgId('ChromeHTML'),'chrome');
  assert.equal(channelFromProgId('ChromeHTML.ABC'),'chrome');
  assert.equal(channelFromProgId('MSEdgeHTM'),'msedge');
  assert.throws(()=>channelFromProgId('FirefoxURL-4C304'),/not supported/);
  assert.equal(windowsDefaultChannel({regQuery:()=> '    ProgId    REG_SZ    ChromeHTML\n'}),'chrome');
  assert.equal(windowsDefaultChannel({regQuery:()=> '    ProgId    REG_SZ    MSEdgeHTM\n'}),'msedge');
});

test('selected browser reacts to Windows default change at a new workflow',()=>{
  const root=path.resolve('C:/Users/Example/AppData/Local');
  assert.match(chromiumUserDataDir('chrome',root),/Google.Chrome.User Data/);
  assert.match(chromiumUserDataDir('msedge',root),/Microsoft.Edge.User Data/);
  let channel='chrome';
  const selected=()=>discoverPersonalBrowser({getChannel:()=>channel,getProfile:()=> 'Profile 2',localAppData:root,env:{}});
  assert.equal(selected().channel,'chrome');
  channel='msedge';
  assert.equal(selected().channel,'msedge');
  assert.equal(selected().personalProfile,'Profile 2');
});

test('profile last_used beats Default, then last_active_profiles and active_time',()=>{
  const root=path.resolve('C:/Test/User Data');
  const exists=p=>['Default','Profile 1','Profile 2'].includes(path.basename(p));
  const make=state=>({exists,readFile:()=>JSON.stringify(state)});
  const state={profile:{last_used:'Profile 2',last_active_profiles:['Profile 1'],
    info_cache:{'Default':{active_time:55},'Profile 1':{active_time:70},
      'Profile 2':{active_time:3},'../evil':{active_time:10000}}}};
  assert.equal(recentProfile(root,make(state)),'Profile 2');
  state.profile.last_used='missing';
  assert.equal(recentProfile(root,make(state)),'Profile 1');
  state.profile.last_active_profiles=[];
  assert.equal(recentProfile(root,make(state)),'Profile 1');
  assert.throws(()=>discoverPersonalBrowser({getChannel:()=> 'chrome',
    getProfile:()=> '../x',localAppData:'C:/x',env:{}}),/Invalid personal profile/);
});

test('largest persistent profile wins even when last_used is Default and cache is huge',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mcp-profile-size-'));
  const userDataDir=path.join(root,'Google','Chrome','User Data');
  const normal=path.join(userDataDir,'Default');
  const primary=path.join(userDataDir,'Profile 2');
  try{
    for(const dir of [normal,primary])fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(userDataDir,'Local State'),JSON.stringify({
      profile:{last_used:'Default',info_cache:{Default:{},'Profile 2':{}}}
    }));
    fs.writeFileSync(path.join(normal,'History'),Buffer.alloc(100));
    fs.mkdirSync(path.join(normal,'Cache'));
    fs.writeFileSync(path.join(normal,'Cache','large-cache.bin'),Buffer.alloc(200000));
    fs.writeFileSync(path.join(primary,'History'),Buffer.alloc(350));
    fs.mkdirSync(path.join(primary,'IndexedDB'));
    fs.writeFileSync(path.join(primary,'IndexedDB','user-data.db'),Buffer.alloc(240));
    assert.equal(retainedProfileBytes(normal),100);
    assert.equal(retainedProfileBytes(primary),590);
    assert.equal(largestProfile(userDataDir),'Profile 2');
    const picked=discoverPersonalBrowser({getChannel:()=> 'chrome',env:{
      MCP_BROWSER_PERSONAL_USER_DATA_DIR:userDataDir
    }});
    assert.equal(picked.personalProfile,'Profile 2');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('when size ranking has no durable signal, fall back to last-used profile',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mcp-profile-zero-'));
  try{
    fs.mkdirSync(path.join(root,'Default'));
    fs.mkdirSync(path.join(root,'Profile 1'));
    fs.writeFileSync(path.join(root,'Local State'),JSON.stringify({profile:{
      last_used:'Profile 1',info_cache:{Default:{},'Profile 1':{}}
    }}));
    assert.equal(largestProfile(root),'Profile 1');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
