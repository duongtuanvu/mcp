// Loopback control socket between the V4 PC Agent and the Screen Agent.
// The bearer token never leaves this PC and is not written to application logs.
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES=new Set(['screen.start','screen.stop']);

function sameToken(left,right){
  const a=Buffer.from(String(left)),b=Buffer.from(String(right));
  return a.length===b.length&&a.length>0&&timingSafeEqual(a,b);
}
function protect(file){
  if(process.platform!=='win32')return;
  const who=spawnSync('whoami.exe',['/user'],{encoding:'utf8',windowsHide:true});
  const sid=who.stdout?.match(/S-1-[0-9]+(?:-[0-9]+)+/)?.[0];
  if(!sid||who.status!==0)return;
  spawnSync('icacls.exe',[file,'/inheritance:r','/grant:r','*'+sid+':F','*S-1-5-18:F'],{windowsHide:true});
}

export function startScreenControl({onCommand,token=randomBytes(32).toString('hex')}={}){
  if(typeof onCommand!=='function'||!/^[0-9a-f]{64}$/.test(token))throw Error('invalid_screen_control');
  const server=createServer(async(request,response)=>{
    const deny=(status,code)=>{response.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});response.end(JSON.stringify({ok:false,code}));};
    if(request.socket.remoteAddress!=='127.0.0.1'&&request.socket.remoteAddress!=='::ffff:127.0.0.1'){request.destroy();return;}
    if(request.method!=='POST'||request.url!=='/control')return deny(404,'not_found');
    const header=request.headers.authorization||'';
    if(!header.startsWith('Bearer ')||!sameToken(header.slice(7),token))return deny(401,'unauthorized');
    const chunks=[];let size=0;
    for await(const chunk of request){size+=chunk.length;if(size>1024)return deny(413,'too_large');chunks.push(chunk);}
    let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return deny(400,'invalid_session');}
    if(!body||!TYPES.has(body.type)||keys(body)!=='sessionId,type,viewerId'||!UUID.test(body.sessionId||'')||!UUID.test(body.viewerId||''))return deny(400,'invalid_session');
    try{
      const result=await onCommand({type:body.type,sessionId:body.sessionId,viewerId:body.viewerId});
      const status=result?.ok?200:409;
      response.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
      response.end(JSON.stringify({ok:Boolean(result?.ok),state:result?.state||null,code:result?.code||null}));
    }catch{deny(503,'screen_unavailable');}
  });
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>resolve({server,port:server.address().port,token}));
  });
}
function keys(value){return Object.keys(value).sort().join(',');}

export async function writeControlFile(root,control){
  const file=path.join(root,'runtime','monitor','screen-control.json');
  await fs.mkdir(path.dirname(file),{recursive:true});
  const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
  await fs.writeFile(temp,JSON.stringify({port:control.port,token:control.token,pid:process.pid})+'\n',{flag:'wx',mode:0o600});
  protect(temp);
  await fs.rename(temp,file);
  protect(file);
  return file;
}

export async function readControlFile(root){
  const file=path.join(root,'runtime','monitor','screen-control.json');
  const data=JSON.parse(await fs.readFile(file,'utf8'));
  if(!Number.isInteger(data.port)||data.port<1||data.port>65535||!/^[0-9a-f]{64}$/.test(data.token))throw Object.assign(Error('screen_unavailable'),{code:'screen_unavailable'});
  return data;
}
