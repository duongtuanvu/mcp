import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { spawnSync } from 'node:child_process';
import {
  ROOT, LOCAL,CLIENT,BIN,PROFILES,KEYFILE,SETTINGS,
  validateTunnelId,validatedDatabaseUrl,
  downloadVerifiedTunnel,atomicWrite,protectKeyWindows,runProcess
} from './shared.mjs';
import {installWindowsDesktop,disableDesktop} from './desktop.mjs';
import {CLIENTS,detectClient,installClient as installAiClient} from './clients.mjs';
import {readHttps,runHttpsCli} from './https.mjs';

const AUTO=process.argv.includes('--non-interactive');
const USE_LOCAL_BINARY=process.env.MCP_SETUP_TUNNEL_BINARY;  // optional offline test or admin-provided trusted binary
let rl;
function prompt(line,defaultValue) {
  if(AUTO){
    const variable=line.includes('Profile')?'MCP_SETUP_PROFILE':line.includes('Tunnel ID')?'MCP_SETUP_TUNNEL_ID':null;
    return Promise.resolve((variable && process.env[variable])||defaultValue||'');
  }
  if(!rl) rl=createInterface({input:stdin,output:stdout});
  return rl.question(`${line}${defaultValue?` [${defaultValue}]`:''}: `).then(x=>x.trim()||defaultValue||'');
}
function hidden(question,{optional=false}={}) {
  if(AUTO) {
    const key=process.env.MCP_SETUP_CONTROL_PLANE_API_KEY || '';
    if(!key && !optional) throw new Error('Set MCP_SETUP_CONTROL_PLANE_API_KEY for noninteractive OpenAI setup.');
    return Promise.resolve(key);
  }
  if(!stdin.isTTY||!stdin.setRawMode) throw new Error('Secret input requires interactive terminal.');
  if(rl) {rl.close();rl=undefined;}
  stdout.write(question);
  return new Promise((resolve,reject)=>{
    let buffer='';
    stdin.setRawMode(true);stdin.resume();stdin.setEncoding('utf8');
    const cleanup=()=>{stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n');};
    function onData(chunk) {
      for(const key of chunk) {
        if(key==='\r'||key==='\n'){cleanup();resolve(buffer);return;}
        if(key==='\u0003'){cleanup();reject(new Error('Cancelled.'));return;}
        if(key==='\u007f'||key==='\b'){buffer=buffer.slice(0,-1);continue;}
        if(key.charCodeAt(0)>=32) buffer+=key;
      }
    }
    stdin.on('data',onData);
  });
}
function escapeWindowsPath(value) {
  // Quoted argument in --mcp-command is parsed by tunnel-client; avoid shell expansion.
  if(/["\r\n]/.test(value)) throw new Error('Installation path contains unsupported double quote/newline.');
  return value.replaceAll('\\','/');
}
function mcpLaunchCommand() {
  if(process.platform==='win32') {
    return `cmd /d /c "${escapeWindowsPath(path.join(ROOT,'run-aggregate.cmd'))}"`;
  }
  return `bash "${path.join(ROOT,'run-aggregate.sh')}"`;
}
async function installClient() {
  await fsp.mkdir(path.dirname(BIN),{recursive:true});
  if(fs.existsSync(BIN)) {
    console.log(`[SAFE] Reusing existing tunnel-client: ${BIN}`);
  }
  if(!fs.existsSync(BIN)) {
    const bytes=USE_LOCAL_BINARY?await fsp.readFile(USE_LOCAL_BINARY):await downloadVerifiedTunnel();
    // Atomic binary install: interrupted downloads don't replace a valid executable.
    await atomicWrite(BIN,bytes,0o755);
    if(process.platform!=='win32') await fsp.chmod(BIN,0o755);
  }
  runProcess(BIN,['--version']);
}
async function setupDatabase() {
  const dest=path.join(LOCAL,'databases.json');
  if(!fs.existsSync(dest)) {
    await atomicWrite(dest,'{}\n');
    if(process.platform!=='win32') await fsp.chmod(dest,0o600);
  }
  const entries=JSON.parse(await fsp.readFile(dest,'utf8'));
  if(!entries||typeof entries!=='object'||Array.isArray(entries)) throw new Error('databases.json must be a JSON object of alias -> PostgreSQL URL.');
  console.log(`[DATABASES] ${Object.keys(entries).length} connection(s) already configured.`);
  // No Y/N wizard: paste a URL when needed, or press Enter to skip.
  if(AUTO) {console.log('[DATABASES] Keep existing URLs; use npm run db:add alias URL after setup.');return;}
  for(;;) {
    const raw=(await hidden('PostgreSQL URL (Enter to skip/finish): ',{optional:true})).trim();
    if(!raw)break;
    let url;
    try{url=validatedDatabaseUrl(raw);}catch(e){console.log('[ERROR] '+e.message);continue;}
    const alias=await prompt('Database alias (e.g. vudt)','');
    if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(alias)) {console.log('[ERROR] Invalid alias.');continue;}
    entries[alias]=url;
    await atomicWrite(dest,JSON.stringify(entries,null,2)+'\n');
    console.log(`[OK] Database '${alias}' saved. To verify: cd mcp-local && npm run db:test ${alias}`);
  }
}
async function runNpm() {
  const version=process.versions.node.split('.').map(Number);
  if(version[0]<20) throw new Error('Node.js 20+ required.');
  const npm=process.platform==='win32'?'npm.cmd':'npm';
  console.log(`[NODE] ${process.version}`);
  console.log('[INSTALL] npm install (mcp-local)');
  if(process.env.MCP_INSTALLER_TEST_MODE==='1') {console.log('[TEST] Skipping npm and typecheck only in installer self-test.');return;}
  const execNpm=(args,cwd=LOCAL)=>{
    const options={cwd,env:{...process.env}};
    return process.platform==='win32'?runProcess(process.env.ComSpec||'cmd.exe',['/d','/c','npm',...args],options):runProcess(npm,args,options);
  };
  execNpm(['install','--no-audit','--no-fund']);
  console.log('[CHECK] TypeScript');
  execNpm(['run','typecheck']);
  console.log('[CHECK] Tests');
  execNpm(['test']);
  console.log('[INSTALL] npm ci (mcp-aggregator remote browser)');
  execNpm(['ci','--ignore-scripts','--no-audit','--no-fund'],path.join(ROOT,'mcp-aggregator'));
}
async function configureProfile(tunnelId,profile,key) {
  await fsp.mkdir(PROFILES,{recursive:true,mode:0o700});
  await fsp.mkdir(path.dirname(KEYFILE),{recursive:true,mode:0o700});
  const currentProfile=path.join(PROFILES,`${profile}.yaml`);
  const backup=currentProfile+'.before-reconfigure';
  const exists=fs.existsSync(currentProfile);
  if(exists) {
    await fsp.copyFile(currentProfile,backup);
    await fsp.rm(currentProfile);
  }
  try {
    console.log(`[TUNNEL] Initializing profile '${profile}' using unified stdio MCP aggregator.`);
    const env={...process.env,CONTROL_PLANE_API_KEY:key,TUNNEL_CLIENT_PROFILE_DIR:PROFILES};
    // Official CLI, not hand-crafted YAML. One argument carries the MCP launch command.
    runProcess(BIN,[
      'init','--sample','sample_mcp_stdio_local',
      '--profile',profile,'--tunnel-id',tunnelId,
      '--mcp-command',mcpLaunchCommand()
    ],{env});
    if(!fs.existsSync(currentProfile)) throw new Error('tunnel-client init did not create the expected profile YAML.');
    await atomicWrite(SETTINGS,JSON.stringify({profile,tunnelId,platform:process.platform},null,2)+'\n');
    if(exists) await fsp.rm(backup,{force:true});
    console.log('[CHECK] Tunnel profile doctor');
    // doctor requires network access, so don't claim success until it works.
    const result=spawnSync(BIN,['doctor','--profile',profile,'--explain'],{env,stdio:'inherit',windowsHide:true});
    if(result.status!==0) console.log('[WARNING] Doctor did not pass (network/auth may be unavailable). You can rerun doctor later.');
  } catch(e) {
    if(exists) await fsp.rename(backup,currentProfile).catch(()=>{});
    throw e;
  }
}
async function main() {
  if(!AUTO&&!stdin.isTTY) throw new Error('Run setup in a real terminal to answer each prompt.');
  console.log('===============================================');
  console.log(' MCP All-in-One 1.4 / Minimal Setup - Windows/Linux');
  console.log('===============================================');
  console.log(`Install folder: ${ROOT}`);
  console.log('Works with existing Tunnel IDs. No admin key is required.');
  await fsp.mkdir(CLIENT,{recursive:true});
  await fsp.mkdir(path.join(ROOT,'runtime'),{recursive:true});
  const envDest=path.join(LOCAL,'.env');
  if(!fs.existsSync(envDest)) await fsp.copyFile(path.join(LOCAL,'.env.example'),envDest);
  console.log('[SAFE] MCP .env uses GIT_WRITE_ENABLED only. Existing .env preserved.');
  await runNpm();
  console.log('[GATEWAY] Initializing local-only authenticated multi-client gateway.');
  runProcess(process.execPath,[path.join(ROOT,'mcp-gateway','cli.mjs'),'init']);
  // Protect the gateway authentication token on Windows NTFS too.
  await protectKeyWindows(path.join(ROOT,'mcp-gateway','secrets','gateway-token'));
  const gatewayTest=path.join(ROOT,'mcp-gateway','test','gateway.test.mjs');
  if(fs.existsSync(gatewayTest)){
    console.log('[CHECK] Gateway multi-client integration tests');
    runProcess(process.execPath,['--test',gatewayTest]);
  }else{
    console.log('[PACKAGE] Gateway source-only test suite omitted from clean ZIP; runtime smoke test will still run.');
  }
  // Automatically retain an existing OpenAI setup; otherwise request only the
  // runtime API key and Tunnel ID. A blank key means 'no OpenAI'.
  let existing={};
  try{existing=JSON.parse(await fsp.readFile(SETTINGS,'utf8'));}catch{}
  const savedKey=fs.existsSync(KEYFILE)?(await fsp.readFile(KEYFILE,'utf8')).trim():'';
  const hasExisting=Boolean(savedKey && existing.tunnelId && fs.existsSync(BIN) && fs.existsSync(path.join(PROFILES,(existing.profile||'local-source-db')+'.yaml')));
  let pendingTunnel=null;
  let profile=null;
  if(hasExisting && !(AUTO && process.env.MCP_SETUP_OPENAI==='false')) {
    console.log('[OPENAI] Reusing saved Runtime API Key, Tunnel ID and profile without prompting.');
    profile=existing.profile||'local-source-db';
    pendingTunnel=null; // Existing profile was initialized in this same All-in-One directory.
  } else {
    let key='';
    const wantsOpenAI=AUTO
      ? process.env.MCP_SETUP_OPENAI==='true' || Boolean(process.env.MCP_SETUP_CONTROL_PLANE_API_KEY)
      : true;
    if(wantsOpenAI){
      console.log('[OPENAI] Runtime API Key is optional. Press Enter to skip OpenAI entirely.');
      key=(await hidden('OpenAI Runtime API Key (hidden; Enter = skip): ',{optional:true})).trim();
    }
    if(key) {
      console.log('Tunnel ID: https://platform.openai.com/settings/organization/tunnels');
      const tunnelId=validateTunnelId(await prompt('Tunnel ID',existing.tunnelId));
      profile='local-source-db'; // Deterministic; never ask the user to choose a profile.
      pendingTunnel={tunnelId,profile,key};
      await installClient();
      await atomicWrite(KEYFILE,key+'\n');
      await protectKeyWindows(KEYFILE);
    } else console.log('[OPENAI] Not configured; start will run Gateway only.');
  }
  if(process.platform==='win32') {
    // CursorTouch is part of Windows All-in-One; install uv, managed Python and
    // windows-mcp via PyPI automatically. Fail visibly if dependencies cannot install.
    console.log('[DESKTOP] Windows detected: automatically installing CursorTouch and its dependencies.');
    await installWindowsDesktop();
  } else await disableDesktop();
  console.log('[CHECK] Real MCP aggregator + child MCP tools (no tunnel needed)');
  runProcess(process.execPath,[path.join(ROOT,'mcp-aggregator','smoke.mjs')]);
  await setupDatabase();
  if(process.env.MCP_V2_PARALLEL_TEST==='1'||process.env.MCP_SETUP_SKIP_CLIENTS==='1'){
    console.log('[CLIENTS] Parallel test: skip all Claude/Cursor/Codex configuration changes.');
  }else if(process.env.MCP_INSTALLER_TEST_MODE!=='1'){
    console.log('[CLIENTS] Auto-registering installed Claude, Cursor and Codex; preserving other MCP entries.');
    for(const name of CLIENTS){
      try{const x=detectClient(name);if(x.detected){const res=await installAiClient(name);console.log(`[CLIENTS] ${name}: ${res.status}`);}}
      catch(error){console.warn(`[CLIENTS] ${name}: ${error.message}; use mcp clients:install ${name} after setup`);}
    }
  }
  const httpsState=await readHttps();
  if(!AUTO&&!httpsState.active){
    const wantsHttps=(await prompt('Configure HTTPS via Cloudflare or ngrok now? (yes/no)','no')).toLowerCase();
    if(['yes','y'].includes(wantsHttps)){if(rl){rl.close();rl=undefined;}await runHttpsCli('setup');}
  }
  if(pendingTunnel)await configureProfile(pendingTunnel.tunnelId,pendingTunnel.profile,pendingTunnel.key);
  if(rl) {rl.close();rl=undefined;}
  console.log('\n[SUCCESS] Installer completed.');
  console.log(`  MCP: ${LOCAL}`);
  console.log(`  Aggregator: ${path.join(ROOT,'mcp-aggregator','server.mjs')}`);
  console.log(`  Desktop: ${path.join(ROOT,'desktop-mcp')}`);
  console.log(`  Tunnel client: ${BIN}`);
  console.log(`  OpenAI profile: ${profile?path.join(PROFILES,profile+'.yaml'):'not configured'}`);
  console.log('  Git writes: disabled by default in mcp-local/.env');
  console.log(`  Start: ${process.platform==='win32'?'start.cmd':'./start.sh'}`);
  console.log(`  Doctor: ${process.platform==='win32'?'doctor.cmd':'./doctor.sh'}`);
  console.log('  V2 Gateway: setup-v2.cmd selects the port (default 8386, auto fallback); port saved in mcp-gateway/gateway-port.json.');
  console.log('  Stop: '+(process.platform==='win32'?'stop.cmd':'./stop.sh'));
  console.log('  PostgreSQL commands: cd mcp-local && npm run db:add alias URL | db:test alias | db:remove alias');
  console.log('  Management: mcp.cmd (Windows) / ./mcp.sh (Linux) config:show | clients:list | https:status');
  console.log('Run start when ready. OpenAI uses the existing connector; refresh actions if tools changed.');
}
main().catch(err=>{console.error('[ERROR] '+(err?.message||err));process.exitCode=1;}).finally(()=>{if(rl)rl.close();});
