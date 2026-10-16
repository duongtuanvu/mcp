import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const DIR=path.join(ROOT,'mcp-gateway');
export const SECRETS=path.join(DIR,'secrets');
export const TOKEN_FILE=process.env.MCP_GATEWAY_TEST_MODE==='1' && process.env.MCP_GATEWAY_TOKEN_FILE ? process.env.MCP_GATEWAY_TOKEN_FILE : path.join(SECRETS,'gateway-token');
export const CLIENT_FILE=process.env.MCP_GATEWAY_TEST_MODE==='1' && process.env.MCP_GATEWAY_CLIENT_FILE ? process.env.MCP_GATEWAY_CLIENT_FILE : path.join(SECRETS,'clients.json');
export const HOST='127.0.0.1'; // NEVER bind remotely by default: tools can control the entire computer.
export const PORT=Number(process.env.MCP_GATEWAY_TEST_MODE==='1' && process.env.MCP_GATEWAY_PORT || 31876);
export function hash(token){return createHash('sha256').update(token).digest('hex');}
export function equalHash(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;return timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export async function token(){return (await fsp.readFile(TOKEN_FILE,'utf8')).trim();}
export async function ensureToken(){
  await fsp.mkdir(path.dirname(TOKEN_FILE),{recursive:true,mode:0o700});
  try{const existing=await token();if(existing.length<32)throw new Error('Gateway token is too short');return existing;}
  catch(error){if(error.code!=='ENOENT')throw error;}
  const newToken=randomBytes(32).toString('base64url');
  try{await fsp.writeFile(TOKEN_FILE,newToken+'\n',{flag:'wx',mode:0o600});}
  catch(error){if(error.code!=='EEXIST')throw error;}
  if(process.platform!=='win32')await fsp.chmod(TOKEN_FILE,0o600);
  return token();
}
export async function addClient(name){
  if(!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(name))throw new Error('Client name: letters/numbers/-/_ only');
  await fsp.mkdir(SECRETS,{recursive:true,mode:0o700});
  const data=fs.existsSync(CLIENT_FILE)?JSON.parse(await fsp.readFile(CLIENT_FILE,'utf8')):{};
  const key=randomBytes(32).toString('base64url');
  data[name]=hash(key);
  const tmp=CLIENT_FILE+'.tmp-'+process.pid;
  await fsp.writeFile(tmp,JSON.stringify(data,null,2)+'\n',{mode:0o600});
  await fsp.rename(tmp,CLIENT_FILE);
  if(process.platform!=='win32')await fsp.chmod(CLIENT_FILE,0o600);
  return key;
}
export async function identify(authorization){
  const match=/^Bearer ([a-zA-Z0-9_-]{32,})$/.exec(authorization||'');
  if(!match)return null;
  const candidate=hash(match[1]);
  const main=await token().catch(()=>null);
  if(main && equalHash(candidate,hash(main)))return 'local';
  try{const clients=JSON.parse(await fsp.readFile(CLIENT_FILE,'utf8'));
    for(const [name,digest] of Object.entries(clients))if(equalHash(candidate,digest))return name;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  return null;
}
export async function gatewayUrl(){return `http://${HOST}:${PORT}/mcp`;}
