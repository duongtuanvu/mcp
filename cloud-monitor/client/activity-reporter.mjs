// Bounded, best-effort signed metadata publisher. No prompts, args, results or screen data.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,sign} from 'node:crypto';
import {activityMessage,activityLiveMessage,validLiveMetadata} from '../src/activity-protocol.mjs';
export function normalizeToolName(value){
  if(typeof value!=='string')return null;
  const name=value.toLowerCase();return /^[a-z][a-z0-9_]{1,63}$/.test(name)?name:null;
}
export function createActivityReporter({root,monitorUrl,enabled=false,fetchFn=fetch,maxInFlight=2,timeoutMs=1800,identity}={}){
  if(!enabled)return {emit:async()=>false,emitLive:async()=>false,enabled:false};
  if(typeof monitorUrl!=='string')throw Error('Monitor URL required');
  const url=new URL(monitorUrl);
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw Error('Monitor must use HTTPS, except loopback staging');
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Invalid Monitor URL');
  if(!Number.isInteger(maxInFlight)||maxInFlight<1||maxInFlight>4)throw Error('Invalid concurrency');
  let inFlight=0,keyPromise=null;
  function key(){
    if(!keyPromise)keyPromise=(identity?Promise.resolve(identity):fs.readFile(path.join(root,'extensions','secrets','device.json'),'utf8').then(JSON.parse))
      .catch(e=>{keyPromise=null;throw e});
    return keyPromise;
  }
  async function publish(fields,live){
    if(inFlight>=maxInFlight)return false;
    inFlight++;
    try{
      const id=await key();if(!id?.deviceId||!id?.privateKeyPem)return false;
      const event={...fields,provisionDeviceId:id.deviceId,eventId:randomUUID(),eventTime:Math.floor(Date.now()/1000)};
      if(live&&!validLiveMetadata(event))return false;
      const signature=sign('sha256',Buffer.from(live?activityLiveMessage(event):activityMessage(event)),{key:id.privateKeyPem,dsaEncoding:'ieee-p1363'}).toString('base64url');
      const response=await fetchFn(new URL('/api/activity/events',url),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...event,signature}),signal:AbortSignal.timeout(timeoutMs)});
      return response.status===201;
    }catch{return false}finally{inFlight--}
  }
  async function emit({toolName,ok,durationMs}={}){
    const safe=normalizeToolName(toolName);if(!safe||typeof ok!=='boolean'||!Number.isFinite(durationMs))return false;
    return publish({toolName:safe,outcome:ok?'ok':'error',durationMs:Math.min(300000,Math.max(0,Math.round(durationMs)))},false);
  }
  async function emitLive(fields){return publish({protocolVersion:2,...fields},true)}
  return {enabled:true,emit,emitLive};
}
