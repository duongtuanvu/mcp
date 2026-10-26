// Per-installation MCP Gateway port. Store the choice before Cloudflare provisioning.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const PORT_FILE=path.join(ROOT,'mcp-gateway','gateway-port.json');
export const DEFAULT_PORT=8386;
export const MIN_PORT=1024, MAX_PORT=49151;
export function validPort(port){
  return Number.isInteger(port)&&port>=MIN_PORT&&port<=MAX_PORT;
}
export function configuredPort(file=PORT_FILE){
  if(!fs.existsSync(file))return null;
  const cfg=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!cfg||!validPort(cfg.port))throw Error('Invalid saved MCP Gateway port; refusing silent port change');
  return cfg.port;
}
export function gatewayPort({file=PORT_FILE,env=process.env}={}){
  // The override is ONLY used for the isolated PC1 test; it must never
  // accidentally override a production installation's persisted port.
  if(env.MCP_GATEWAY_TEST_MODE==='1'&&env.MCP_GATEWAY_PORT){
    const number=Number(env.MCP_GATEWAY_PORT);
    // Ephemeral TCP test listeners may occupy 49152-65535; installation selection stays below 49152.
    if(!Number.isInteger(number)||number<MIN_PORT||number>65535)
      throw Error('Invalid MCP_GATEWAY_PORT in test mode');
    return number;
  }
  return configuredPort(file)??DEFAULT_PORT;
}
export async function canListen(port,host='127.0.0.1'){
  if(!validPort(port))return false;
  return new Promise((resolve,reject)=>{
    const server=net.createServer();
    server.once('error',error=>{
      if(['EADDRINUSE','EACCES','EADDRNOTAVAIL'].includes(error.code))resolve(false);
      else reject(error);
    });
    server.listen({host,port,exclusive:true},()=>server.close(error=>error?reject(error):resolve(true)));
  });
}
export async function selectGatewayPort({
 file=PORT_FILE,start=DEFAULT_PORT,end=MAX_PORT,probe=canListen,
 tunnelSettings=path.join(ROOT,'https-tunnel','settings.json')
}={}){
  const existing=configuredPort(file);
  // Never switch a previously-provisioned device's port just because another
  // application temporarily occupies it. Its remote ingress already points here.
  if(existing!==null)return {port:existing,reused:true};
  // An older installation may have a Tunnel but no saved Gateway port metadata.
  // Refuse to assign a new port: Cloudflare would still route to the old origin.
  if(fs.existsSync(tunnelSettings))throw Error('Existing HTTPS Tunnel has no saved Gateway port: manual migration required');
  if(!validPort(start)||!validPort(end)||start>end)throw Error('Invalid candidate port range');
  for(let port=start;port<=end;port++){
    if(!(await probe(port)))continue;
    await fsp.mkdir(path.dirname(file),{recursive:true});
    try{
      await fsp.writeFile(file,JSON.stringify({port,version:1})+'\n',{flag:'wx',mode:0o600});
      return {port,reused:false};
    }catch(error){
      if(error.code==='EEXIST')return {port:configuredPort(file),reused:true};
      throw error;
    }
  }
  throw Error('No free TCP port found in range '+start+'-'+end);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const command=process.argv[2];
  if(command==='select'){
    const result=await selectGatewayPort();
    console.log('[GATEWAY_PORT] '+result.port+(result.reused?' (existing)':' (new)'));
  }else if(command==='show')console.log(gatewayPort());
  else{console.error('Usage: node mcp-gateway/port-config.mjs select|show');process.exitCode=1;}
}
