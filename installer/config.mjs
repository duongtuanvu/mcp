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
export async function promptSecret(label){
  if(!stdin.isTTY||typeof stdin.setRawMode!=='function')throw new Error('Interactive terminal required to enter a secret.');
  return new Promise((resolve,reject)=>{
    let value='';stdout.write(label+': ');
    stdin.setRawMode(true);stdin.resume();stdin.setEncoding('utf8');
    function finish(err){stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n');if(err)reject(err);else resolve(value);}
    function onData(chunk){for(const char of chunk){if(char==='\r'||char==='\n')return finish();if(char==='\u0003')return finish(new Error('Cancelled'));if(char==='\u007f'||char==='\b')value=value.slice(0,-1);else if(char.charCodeAt(0)>=32)value+=char;}}
    stdin.on('data',onData);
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
