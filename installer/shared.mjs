import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LOCAL = path.join(ROOT, 'mcp-local');
export const CLIENT = path.join(ROOT, 'tunnel-client');
export const BIN = path.join(CLIENT, 'bin', process.platform === 'win32' ? 'tunnel-client.exe' : 'tunnel-client');
export const PROFILES = path.join(CLIENT, 'profiles');
export const KEYFILE = path.join(CLIENT, 'secrets', 'runtime-api-key');
export const SETTINGS = path.join(CLIENT, 'settings.json');
export const RELEASE = 'v0.0.16';
const SHA = /^[a-f0-9]{64}$/i;

export function platformName(platform=process.platform, arch=process.arch) {
  if (!['win32','linux'].includes(platform) || !['x64','arm64'].includes(arch)) throw new Error(`Unsupported platform: ${platform}/${arch}; expected Windows/Linux amd64/arm64.`);
  return `${platform==='win32'?'windows':'linux'}-${arch==='x64'?'amd64':'arm64'}`;
}
export function archiveName(version=RELEASE, platform=platformName()) {
  return `tunnel-client-${version}-${platform}.zip`;
}
export function checksumFor(manifest, fileName) {
  const row = manifest.split(/\r?\n/).map(x=>x.trim()).find(x=>{
    const m=x.match(/^([a-fA-F0-9]{64})\s+\*?(.*)$/);
    return m && m[2].replace(/^\.\//,'')===fileName;
  });
  if (!row) throw new Error(`No SHA-256 for ${fileName} in official checksum manifest.`);
  const hash = row.match(/^([a-fA-F0-9]{64})/)[1];
  if (!SHA.test(hash)) throw new Error('Invalid SHA-256 entry');
  return hash.toLowerCase();
}
export function verifiedSha256(bytes, expected) {
  const actual=createHash('sha256').update(bytes).digest('hex');
  if (actual!==expected.toLowerCase()) throw new Error(`SHA-256 mismatch: downloaded archive is NOT trusted (expected ${expected}, got ${actual}).`);
}
// Extract exactly one executable, not arbitrary archive paths. ZIP64, encrypted and
// symlink entries are rejected (fail-closed). Input archive is verified first.
export function extractBinaryFromZip(bytes, executable=process.platform==='win32'?'tunnel-client.exe':'tunnel-client') {
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) {
    if(bytes.readUInt32LE(i)===0x06054b50) {eocd=i;break;}
  }
  if(eocd<0) throw new Error('Invalid tunnel-client ZIP: missing central directory.');
  const count=bytes.readUInt16LE(eocd+10), dirOffset=bytes.readUInt32LE(eocd+16);
  if(count===0xffff || dirOffset===0xffffffff) throw new Error('Unsupported ZIP64 archive.');
  let cursor=dirOffset;const matches=[];
  for(let i=0;i<count;i++) {
    if(cursor+46>bytes.length || bytes.readUInt32LE(cursor)!==0x02014b50) throw new Error('Invalid ZIP central header.');
    const flags=bytes.readUInt16LE(cursor+8), method=bytes.readUInt16LE(cursor+10);
    const compressed=bytes.readUInt32LE(cursor+20), uncompressed=bytes.readUInt32LE(cursor+24);
    const nameLen=bytes.readUInt16LE(cursor+28),extraLen=bytes.readUInt16LE(cursor+30),commentLen=bytes.readUInt16LE(cursor+32);
    const mode=bytes.readUInt32LE(cursor+38)>>>16;
    const offset=bytes.readUInt32LE(cursor+42);
    const name=bytes.subarray(cursor+46,cursor+46+nameLen).toString('utf8');
    cursor+=46+nameLen+extraLen+commentLen;
    if(name.replaceAll('\\','/').split('/').at(-1)!==executable) continue;
    if(flags&1 || !(method===0||method===8)) throw new Error('Encrypted/unknown ZIP method not allowed.');
    if((mode&0o170000)===0o120000) throw new Error('ZIP symlinks are not accepted.');
    if(offset+30>bytes.length || bytes.readUInt32LE(offset)!==0x04034b50) throw new Error('Invalid ZIP local header.');
    const dataOffset=offset+30+bytes.readUInt16LE(offset+26)+bytes.readUInt16LE(offset+28);
    if(dataOffset+compressed>bytes.length) throw new Error('Truncated ZIP data.');
    const data=bytes.subarray(dataOffset,dataOffset+compressed);
    const result=method===0?Buffer.from(data):inflateRawSync(data);
    if(result.length!==uncompressed) throw new Error('ZIP extracted byte size mismatch.');
    if(result.length<10000) throw new Error('Suspicious tunnel-client executable size.');
    matches.push(result);
  }
  if(matches.length!==1) throw new Error(`Expected exactly one ${executable} binary in release ZIP, found ${matches.length}.`);
  return matches[0];
}
export async function downloadVerifiedTunnel(version=RELEASE) {
  const platform=platformName(), fileName=archiveName(version, platform);
  const bases=[`https://github.com/openai/tunnel-client/releases/download/${version}`,`https://persistent.oaistatic.com/tunnel-client/${version}`];
  async function get(url) {
    const response=await fetch(url,{headers:{'User-Agent':'mcp-local-all-in-one-installer'}});
    if(!response.ok) throw new Error(`Download failed: HTTP ${response.status} from ${url}`);
    return Buffer.from(await response.arrayBuffer());
  }
  console.log(`[DOWNLOAD] OpenAI tunnel-client ${version} (${platform}).`);
  let lastError;
  for(const base of bases) {
    try {
      const manifest=(await get(`${base}/SHA256SUMS.txt`)).toString('utf8');
      const archive=await get(`${base}/${fileName}`);
      verifiedSha256(archive,checksumFor(manifest,fileName));
      console.log('[CHECK] Official release archive SHA-256 verified.');
      return extractBinaryFromZip(archive);
    } catch(error) {
      if(String(error).includes('SHA-256 mismatch')) throw error;
      lastError=error;
      console.warn(`[DOWNLOAD] ${base} unavailable; trying alternative source.`);
    }
  }
  throw lastError;
}
export async function atomicWrite(file,data,mode=0o600) {
  await fsp.mkdir(path.dirname(file),{recursive:true,mode:0o700});
  const tmp=`${file}.tmp-${process.pid}`;
  await fsp.writeFile(tmp,data,{mode});
  try { await fsp.rename(tmp,file); } catch(e) { await fsp.rm(tmp,{force:true}); throw e; }
  if(process.platform!=='win32') await fsp.chmod(file,mode);
}
export function runProcess(command,args,options={}) {
  if(process.platform==='win32' && /^npm(?:\.cmd)?$/i.test(command)){
    const onPath=spawnSync('where.exe',['npm.cmd'],{encoding:'utf8',windowsHide:true});
    const npmDirs=(onPath.stdout||'').trim().split(/\r?\n/).filter(Boolean).map(file=>path.dirname(file));
    const candidates=[process.env.npm_execpath,...[path.dirname(process.execPath),...npmDirs].map(dir=>path.join(dir,'node_modules','npm','bin','npm-cli.js'))];
    const cli=candidates.find(file=>file&&path.basename(file)==='npm-cli.js'&&fs.existsSync(file));
    if(!cli)throw Error('NPM_CLI_NOT_FOUND');
    args=[cli,...args];command=process.execPath;
  }
  const result=spawnSync(command,args,{stdio:'inherit',shell:false,windowsHide:true,...options});
  if(result.error) throw result.error;
  if(result.status!==0) throw new Error(`${path.basename(command)} exited with code ${result.status}`);
  return result;
}
export async function protectKeyWindows(keyFile=KEYFILE) {
  if(process.platform!=='win32') return;
  // Use NTFS ACLs instead of relying on chmod (no-op on Windows).
  const who=spawnSync('whoami',['/user'],{encoding:'utf8',windowsHide:true});
  const sid=who.stdout?.match(/S-1-\d+(?:-\d+)+/)?.[0];
  if(who.status!==0 || !sid) throw new Error('Unable to determine Windows user SID for key ACL.');
  const dir=path.dirname(keyFile);
  runProcess('icacls',[dir,'/inheritance:r', '/grant:r',`*${sid}:(OI)(CI)F`]);
  runProcess('icacls',[keyFile,'/inheritance:r','/grant:r',`*${sid}:F`]);
}
export async function requireInstalled() {
  if(!fs.existsSync(BIN)) throw new Error('Tunnel client missing. Run setup.cmd / setup.sh first.');
  if(!fs.existsSync(KEYFILE)) throw new Error('Tunnel API key missing. Run setup to configure.');
  const settings=JSON.parse(await fsp.readFile(SETTINGS,'utf8'));
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(settings.profile)) throw new Error('Invalid installed profile name.');
  if(!fs.existsSync(path.join(PROFILES,settings.profile+'.yaml'))) throw new Error('Profile YAML missing. Run setup to recreate.');
  return settings;
}
export function validatedDatabaseUrl(raw) {
  let u;try{u=new URL(raw);} catch {throw new Error('Invalid PostgreSQL URL.');}
  if(!['postgres:','postgresql:'].includes(u.protocol)||!u.username||!u.hostname||!u.pathname||u.pathname==='/') throw new Error('Expected postgresql://user:pass@host:5432/dbname');
  return raw;
}
export function validateProfile(p) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(p)) throw new Error('Profile may contain letters, numbers, - or _, length 1..64.');
  return p;
}
export function validateTunnelId(id) {
  if(!/^tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}$/.test(id)) throw new Error('Invalid Tunnel ID format. Example: tunnel_<32 lowercase alphanumeric>.');
  return id;
}
