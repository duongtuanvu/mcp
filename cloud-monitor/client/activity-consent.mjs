// Local PC consent state for metadata-only LinSuMi Monitor.
// Source of truth is a local file created by the interactive on-PC control.
// No global service flag, remote commands or network listener can grant consent.
import fs from 'node:fs/promises';
import path from 'node:path';

export function validateMonitorEndpoint(input){
  if(typeof input!=='string' || input.length>300)return null;
  try{
    const u=new URL(input);
    if(u.protocol!=='https:'&&!(u.protocol==='http:'&&
      ['localhost','127.0.0.1'].includes(u.hostname)))return null;
    if(u.username||u.password||u.hash||u.search||u.pathname!=='/'||u.port&&(!/^\d+$/.test(u.port)))return null;
    return u.origin;
  }catch{return null}
}
export function consentPath(root){
  return path.join(root,'runtime','monitor','activity-consent.json');
}
export async function readActivityConsent(root){
  try{
    const content=await fs.readFile(consentPath(root),'utf8');
    if(content.length>2048)return {enabled:false};
    const data=JSON.parse(content);
    const endpoint=validateMonitorEndpoint(data.url);
    if(![1,2,3].includes(data.version) || data.enabled!==true || !endpoint)
      return {enabled:false};
    if(data.version===3)return {enabled:true,url:endpoint,live:true,screen:data.screen===true,descriptive:data.descriptive===true};
    return data.version===2?{enabled:true,url:endpoint,live:true}:{enabled:true,url:endpoint};
  }catch{return {enabled:false}}
}
