// Windows HTTPS default-browser and Chromium profile discovery.
// Read only: never changes Windows defaults or touches cookies/passwords/history.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const HTTPS_USER_CHOICE=String.raw`HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice`;
const PROFILE_NAME=/^(?:Default|Profile [1-9][0-9]{0,2})$/;

export function channelFromProgId(progId){
  const id=String(progId||'').trim();
  if(/^ChromeHTML(?:\.|$)/i.test(id))return 'chrome';
  if(/^MSEdgeHTM(?:\.|$)/i.test(id))return 'msedge';
  throw Error('Windows HTTPS default browser is not supported by the personal CDP backend: '+(id||'<not found>')+'. Set Chrome or Microsoft Edge as the Windows default browser, or explicitly select isolated mode.');
}

export function progIdFromRegOutput(output){
  const match=String(output||'').match(/^\s*ProgId\s+REG_SZ\s+([^\s]+)\s*$/im);
  if(!match)throw Error('Cannot determine the current Windows HTTPS default browser (no UserChoice ProgId).');
  return match[1];
}

export function windowsDefaultChannel({regQuery}={}){
  if(process.platform!=='win32'&&!regQuery)throw Error('Windows default-browser detection requires Windows');
  const query=regQuery??(()=>execFileSync('reg.exe',['query',HTTPS_USER_CHOICE,'/v','ProgId'],
    {encoding:'utf8',timeout:4000,windowsHide:true,maxBuffer:65536}));
  let output;
  try{output=query();}
  catch(e){throw Error('Cannot read Windows HTTPS default browser: '+e.message);}
  return channelFromProgId(progIdFromRegOutput(output));
}

export function chromiumUserDataDir(channel,localAppData=process.env.LOCALAPPDATA){
  if(!localAppData)throw Error('LOCALAPPDATA is missing in the interactive Windows session');
  if(channel==='chrome')return path.join(localAppData,'Google','Chrome','User Data');
  if(channel==='msedge')return path.join(localAppData,'Microsoft','Edge','User Data');
  throw Error('Unsupported Chromium channel: '+channel);
}

export function recentProfile(userDataDir,{readFile=fs.readFileSync,exists=fs.existsSync}={}){
  let state;
  try{state=JSON.parse(readFile(path.join(userDataDir,'Local State'),'utf8'));}
  catch(e){throw Error('Cannot read browser profile metadata from Local State: '+e.message);}
  const profile=state?.profile;
  const cache=profile?.info_cache;
  const keys=cache&&typeof cache==='object'?Object.keys(cache).filter(k=>PROFILE_NAME.test(k)&&exists(path.join(userDataDir,k))):[];
  const lastUsed=profile?.last_used;
  if(keys.includes(lastUsed))return lastUsed;
  const activeProfiles=Array.isArray(profile?.last_active_profiles)?profile.last_active_profiles:[];
  for(const name of activeProfiles)if(keys.includes(name))return name;
  if(keys.length){
    keys.sort((a,b)=>Number(cache[b]?.active_time||0)-Number(cache[a]?.active_time||0));
    return keys[0];
  }
  if(exists(path.join(userDataDir,'Default')))return 'Default';
  throw Error('No usable Chrome/Edge profile was found under '+userDataDir);
}


// Rank profiles by stored user data, not by volatile cache size. All operations
// are size/metadata only: do not read browser history, cookies, or passwords.
// Limit filesystem work so a large/corrupt browser profile cannot freeze GUI.
const PROFILE_FILE_PATHS=[
  'History','History-wal','Bookmarks','Bookmarks.bak','Preferences',
  'Secure Preferences','Web Data','Web Data-wal','Login Data',
  'Favicons','Favicons-wal','Top Sites','Visited Links',
  path.join('Network','Cookies'),path.join('Network','Cookies-wal'),
];
const PROFILE_STORAGE_DIRS=[
  'Local Storage','IndexedDB','Session Storage','Extension State',
  'Sync Extension Settings','File System','Storage',
  path.join('Service Worker','Database'),
];
const SKIP_STORAGE_DIRS=new Set([
  'Cache','Code Cache','GPUCache','CacheStorage','Media Cache',
  'ShaderCache','GrShaderCache','DawnCache','DawnGraphiteCache',
  'Temp','tmp','Crashpad',
]);
const SIZE_SCAN_LIMIT=15000;
const SIZE_CACHE_TTL_MS=5*60*1000;
const sizeCache=new Map();

export function retainedProfileBytes(profileDir,{lstat=fs.lstatSync,readdir=fs.readdirSync,
  limit=SIZE_SCAN_LIMIT}={}){
  let bytes=0,visited=0;
  const fileSize=file=>{
    let stat;
    try{stat=lstat(file);}catch(error){
      if(error.code==='ENOENT')return true;
      return false;
    }
    if(stat.isSymbolicLink())return true;
    if(stat.isFile()){bytes+=stat.size;return true;}
    return !stat.isDirectory();
  };
  for(const relative of PROFILE_FILE_PATHS){
    if(!fileSize(path.join(profileDir,relative)))return null;
  }
  const folders=PROFILE_STORAGE_DIRS.map(relative=>path.join(profileDir,relative));
  while(folders.length){
    const dir=folders.pop();
    let stat;
    try{stat=lstat(dir);}catch(error){
      if(error.code==='ENOENT')continue;
      return null;
    }
    if(!stat.isDirectory()||stat.isSymbolicLink())continue;
    let entries;
    try{entries=readdir(dir,{withFileTypes:true});}catch{return null;}
    for(const entry of entries){
      if(++visited>limit)return null;
      if(entry.isSymbolicLink())continue;
      const current=path.join(dir,entry.name);
      if(entry.isDirectory()){
        if(!SKIP_STORAGE_DIRS.has(entry.name))folders.push(current);
      }else if(entry.isFile()&&!fileSize(current))return null;
    }
  }
  return bytes;
}

export function largestProfile(userDataDir,options={}){
  const fallback=recentProfile(userDataDir,options);
  let metadata;
  try{metadata=JSON.parse((options.readFile||fs.readFileSync)(
    path.join(userDataDir,'Local State'),'utf8')).profile?.info_cache;}
  catch{return fallback;}
  const exists=options.exists||fs.existsSync;
  const names=metadata&&typeof metadata==='object'?Object.keys(metadata)
    .filter(k=>PROFILE_NAME.test(k)&&exists(path.join(userDataDir,k))):[];
  if(names.length<=1)return fallback;
  const realFilesystem=!options.lstat&&!options.readdir&&!options.readFile&&!options.exists;
  let best=fallback,bestBytes=-1;
  for(const name of names){
    const dir=path.join(userDataDir,name);
    const key=dir;
    let bytes;
    const saved=realFilesystem?sizeCache.get(key):null;
    if(saved&&Date.now()-saved.at<SIZE_CACHE_TTL_MS)bytes=saved.bytes;
    else{
      bytes=retainedProfileBytes(dir,options);
      if(realFilesystem)sizeCache.set(key,{at:Date.now(),bytes});
    }
    // A limited/inaccessible scan cannot prove which profile is largest.
    if(bytes===null)return fallback;
    if(bytes>bestBytes||(bytes===bestBytes&&name===fallback)){
      best=name;bestBytes=bytes;
    }
  }
  return bestBytes>0?best:fallback;
}

export function discoverPersonalBrowser({getChannel=windowsDefaultChannel,getProfile=largestProfile,
  localAppData=process.env.LOCALAPPDATA,env=process.env}={}){
  const channel=getChannel();
  const personalUserDataDir=env.MCP_BROWSER_PERSONAL_USER_DATA_DIR||chromiumUserDataDir(channel,localAppData);
  const personalProfile=env.MCP_BROWSER_PERSONAL_PROFILE||getProfile(personalUserDataDir);
  if(!PROFILE_NAME.test(personalProfile))throw Error('Invalid personal profile directory name: '+personalProfile);
  return {channel,personalUserDataDir,personalProfile};
}
