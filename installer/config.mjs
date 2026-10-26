/** Interactive and scripted management of the optional OpenAI tunnel connection. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {stdin,stdout} from 'node:process';
import {createInterface} from 'node:readline/promises';
import {spawnSync} from 'node:child_process';
import {ROOT,BIN,PROFILES,KEYFILE,SETTINGS,atomicWrite,protectKeyWindows,validateTunnelId,runProcess} from './shared.mjs';
const PROFILE='local-source-db';
export const profileName=PROFILE;
export async function readOpenAI(){
  try{return JSON.parse(await fsp.readFile(SETTINGS,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}
}
export async function promptText(label,{defaultValue=''}={}){
  if(!stdin.isTTY)throw new Error('Interactive terminal required.');
  const rl=createInterface({input:stdin,output:stdout});
  try{return (await rl.question(`${label}${defaultValue?` [${defaultValue}]`:''}: `)).trim()||defaultValue;}finally{rl.close();}
}
/**
 * Masked interactive secret prompt with a visible character counter.
 * Never prints the actual secret. Optional I/O streams allow deterministic tests.
 */
export async function promptSecret(label,{input=stdin,output=stdout}={}){
  if(!input.isTTY||typeof input.setRawMode!=='function')throw new Error('Interactive terminal required to enter a secret.');
  return new Promise((resolve,reject)=>{
    let value='',finished=false,lastWidth=0;
    const wasRaw=Boolean(input.isRaw);
    const charCount=()=>Array.from(value).length;
    function render(){
      const count=charCount();
      // Keep the prompt on one console line even for very long pasted tokens.
      const line=label+': '+'*'.repeat(Math.min(count,12))+(count>12?'...':'')+' ['+count+' ký tự]';
      output.write('\r'+line+' '.repeat(Math.max(0,lastWidth-line.length)));
      if(lastWidth>line.length)output.write('\r'+line);
      lastWidth=line.length;
    }
    function cleanup(){
      input.off('data',onData);
      input.off('end',onEnd);
      input.off('error',onError);
      try{input.setRawMode(wasRaw);}catch{}
      input.pause();
    }
    function finish(error){
      if(finished)return;
      finished=true;
      cleanup();
      output.write('\n');
      if(error)reject(error);
      else{
        output.write('[INFO] Đã nhận '+charCount()+' ký tự (nội dung được ẩn).\n');
        resolve(value);
      }
    }
    function onEnd(){finish(new Error('Terminal input closed'));}
    function onError(error){finish(error);}
    function onData(chunk){
      // Terminal paste may arrive as one large chunk. Redraw only once per chunk.
      const text=String(chunk).replace(/\u001b\[[0-9;]*[A-Za-z~]/g,'');
      let changed=false;
      for(const char of text){
        if(char==='\r'||char==='\n'){finish();return;}
        if(char==='\u0003'){finish(new Error('Cancelled'));return;}
        if(char==='\u007f'||char==='\b'){
          value=Array.from(value).slice(0,-1).join('');
          changed=true;
        }else if(char==='\u0015'){
          value='';changed=true;
        }else if(char.codePointAt(0)>=32){
          value+=char;changed=true;
        }
      }
      if(changed&&!finished)render();
    }
    try{
      input.setRawMode(true);
      input.setEncoding('utf8');
      input.resume();
      input.on('data',onData);
      input.once('end',onEnd);
      input.once('error',onError);
      render();
    }catch(error){finish(error);}
  });
}
export async function configureOpenAI(key,id){
  const tunnelId=validateTunnelId(id);
  if(!key||!key.trim())throw new Error('OpenAI Runtime API Key required');
  if(!fs.existsSync(BIN))throw new Error('OpenAI tunnel-client binary not installed; run setup first.');
  await fsp.mkdir(PROFILES,{recursive:true});
  const profileFile=path.join(PROFILES,PROFILE+'.yaml');
  const old=fs.existsSync(profileFile)?await fsp.readFile(profileFile):null;
  const launch=process.platform==='win32'?`cmd /d /c "${path.join(ROOT,'run-aggregate.cmd').replaceAll('\\','/')}"`:`bash "${path.join(ROOT,'run-aggregate.sh')}"`;
  const env={...process.env,CONTROL_PLANE_API_KEY:key,TUNNEL_CLIENT_PROFILE_DIR:PROFILES};
  try{
    await fsp.rm(profileFile,{force:true});
    runProcess(BIN,['init','--sample','sample_mcp_stdio_local','--profile',PROFILE,'--tunnel-id',tunnelId,'--mcp-command',launch],{env});
    if(!fs.existsSync(profileFile))throw new Error('Tunnel client did not generate the profile');
    await atomicWrite(KEYFILE,key+'\n');await protectKeyWindows(KEYFILE);
    await atomicWrite(SETTINGS,JSON.stringify({profile:PROFILE,tunnelId,platform:process.platform},null,2)+'\n');
  }catch(error){if(old)await atomicWrite(profileFile,old);throw error;}
  console.log(`[PASS] OpenAI tunnel profile ${PROFILE} updated. Run stop/start to reload if active.`);
}
export async function removeOpenAI(){
  if(fs.existsSync(SETTINGS)){
    // Stop only the tunnel; preserve the shared Gateway and all other clients.
    runProcess(process.execPath,[path.join(ROOT,'installer','service.mjs'),'stop-openai']);
  }
  await fsp.rm(KEYFILE,{force:true});await fsp.rm(SETTINGS,{force:true});
  await fsp.rm(path.join(PROFILES,PROFILE+'.yaml'),{force:true});
  console.log('[PASS] OpenAI configuration removed; Gateway preserved.');
}
export async function runConfigCli(command){
  if(command==='show'){
    const state=await readOpenAI();
    console.log(JSON.stringify({openai:!!state,profile:state?.profile||null,tunnelId:state?.tunnelId||null,apiKey:state?'configured (hidden)':'not configured',gateway:'independent'},null,2));return;
  }
  if(command==='remove-openai'){await removeOpenAI();return;}
  if(!['key','tunnel','openai'].includes(command))throw new Error('Usage: config:key | config:tunnel | config:openai | config:show | config:remove-openai');
  const old=await readOpenAI();
  let key=fs.existsSync(KEYFILE)?(await fsp.readFile(KEYFILE,'utf8')).trim():'';
  let id=old?.tunnelId||'';
  if(command==='openai'||command==='key')key=(await promptSecret('New OpenAI Runtime API Key')).trim();
  if(command==='openai'||command==='tunnel')id=await promptText('Tunnel ID',{defaultValue:id});
  if(!key||!id)throw new Error('Both Runtime API Key and Tunnel ID must be configured; use config:openai.');
  await configureOpenAI(key,id);
}
