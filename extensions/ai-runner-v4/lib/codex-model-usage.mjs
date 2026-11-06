// Best-effort, local-only Codex per-response usage audit. Not used for charging.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
const uuid=/^[a-f0-9-]{36}$/i;
const fields=['input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens'];
const counts=raw=>Object.fromEntries(fields.filter(k=>Number.isSafeInteger(raw?.[k])&&raw[k]>=0).map(k=>[k,raw[k]]));
async function findJournal(home,thread,at){
  if(!home||!uuid.test(String(thread||'')))return null;
  const start=Date.parse(at);const anchor=Number.isFinite(start)?start:Date.now();
  for(const delta of [0,1,-1,2,-2]){
    const d=new Date(anchor+delta*86400000);
    const dir=path.join(home,'sessions',String(d.getUTCFullYear()),String(d.getUTCMonth()+1).padStart(2,'0'),String(d.getUTCDate()).padStart(2,'0'));
    const names=await fsp.readdir(dir).catch(()=>[]);
    const name=names.find(n=>n.endsWith('-'+thread+'.jsonl'));
    if(name)return path.join(dir,name);
  }return null;
}
export async function readModelUsage({codexHome,threadId,since,model}){
  const file=await findJournal(codexHome,threadId,since);if(!file)return [];
  const records=[];let journalLine=0;const sinceMs=Date.parse(since);
  const input=fs.createReadStream(file,{encoding:'utf8'});
  try{for await(const line of readline.createInterface({input,crlfDelay:Infinity})){
    journalLine++;if(line.length>200000||!line.includes('"token_count"'))continue;
    try{const row=JSON.parse(line);
      if(row.type!=='event_msg'||row.payload?.type!=='token_count')continue;
      const usage=counts(row.payload.info?.last_token_usage);if(!Object.keys(usage).length)continue;
      const ms=Date.parse(row.timestamp);if(!Number.isFinite(ms)||(Number.isFinite(sinceMs)&&ms<sinceMs))continue;
      records.push({index:records.length+1,at:new Date(ms).toISOString(),provider:'openai',model:typeof model==='string'?model.slice(0,128):null,threadId,journalLine,usage,source:'codex.session.token_count'});
    }catch{/* Ignore partial/invalid journal rows. */}
  }}finally{input.destroy();}
  return records;
}
export async function writeModelUsage({jobsDir,jobId,...options}){
  if(!uuid.test(String(jobId||'')))return 0;
  const records=await readModelUsage(options);if(!records.length)return 0;
  const dir=path.join(jobsDir,jobId);await fsp.mkdir(dir,{recursive:true});
  const target=path.join(dir,'model-usage.jsonl');const tmp=target+'.'+process.pid+'.'+randomUUID()+'.tmp';
  try{await fsp.writeFile(tmp,records.map(x=>JSON.stringify(x)).join('\n')+'\n',{encoding:'utf8',mode:0o600});await fsp.rename(tmp,target);}
  finally{await fsp.unlink(tmp).catch(()=>{});}
  return records.length;
}
