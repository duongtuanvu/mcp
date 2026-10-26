// The Windows Session 0 Gateway can reach GUI tools ONLY through the signed-in
// user's loopback GUI agent. No GUI process is launched by the system service.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const GUI_STATE=path.join(ROOT,'runtime','gui-agent','gui-agent.json');
const isGuiTool=name=>typeof name==='string'&&/^(desktop__|browser__|remote__)/.test(name);
export class GuiBridge{
  constructor({stateFile=GUI_STATE,fetchFn=fetch}={}){this.stateFile=stateFile;this.fetch=fetchFn;}
  async request(pathname,body,timeoutMs=3000){
    let state;
    try{state=JSON.parse(await fs.readFile(this.stateFile,'utf8'));}catch(error){
      if(error.code==='ENOENT')throw Error('GUI_AGENT_OFFLINE: no user session agent');
      throw Error('GUI_AGENT_OFFLINE: unreadable agent metadata');
    }
    if(!Number.isInteger(state.port)||state.port<1024||state.port>65535||
       typeof state.secret!=='string'||!/^[a-f0-9]{64}$/.test(state.secret)||
       !Number.isInteger(state.pid)||state.pid<=0)
      throw Error('GUI_AGENT_OFFLINE: invalid agent metadata');
    let response;
    try{
      response=await this.fetch('http://127.0.0.1:'+state.port+pathname,{
        method:'POST',headers:{authorization:'Bearer '+state.secret,'content-type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)
      });
    }catch{throw Error('GUI_AGENT_OFFLINE: agent is not responding');}
    if(response.status!==200)throw Error(response.status===503?
      'GUI_AGENT_OFFLINE: user desktop not ready':'GUI_AGENT_ERROR: HTTP '+response.status);
    try{return await response.json();}catch{throw Error('GUI_AGENT_ERROR: invalid response');}
  }
  async tools(){
    try{
      const data=await this.request('/tools',{},1500);
      if(!Array.isArray(data.tools))return [];
      return data.tools.filter(t=>isGuiTool(t.name));
    }catch{return [];}
  }
  async call(name,args){
    if(!isGuiTool(name))throw Error('Refusing non-GUI tool via bridge');
    const packet=await this.request('/call',{name,arguments:args||{}},120000);
    if(!packet||typeof packet!=='object'||!Array.isArray(packet.content))throw Error('GUI_AGENT_ERROR: malformed tool result');
    return packet;
  }
}
export {isGuiTool};
