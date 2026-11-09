// Fixed staging resources only. Secrets are DPAPI protected and never printed.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID, pbkdf2Sync } from 'node:crypto';
import { PASSWORD_ITERATIONS } from '../src/auth-policy.mjs';
import { runProcess } from '../../installer/shared.mjs';

export const monitorRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const repoRoot=path.resolve(monitorRoot,'..');
export const base='https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev';
export const workerName='linsumi-cloud-monitor-staging';
const account='cdadc931cb2764297764e70159c2710c';
const databases={monitor:'04a35c15-4d76-4f1b-bf21-152a57b8dd2a',registry:'10e55a47-2709-402a-b301-2a4792adefe6'};
const privateDir=path.join(monitorRoot,'.dev-staging-e2e');
const stateFile=path.join(privateDir,'control.dpapi');
let auth;
export async function guardStaging(){
  if(process.platform!=='win32')throw Error('WINDOWS_REQUIRED');
  const branch=spawnSync('git',['branch','--show-current'],{cwd:repoRoot,encoding:'utf8',windowsHide:true});
  if(branch.status!==0||branch.stdout.trim()!=='v4')throw Error('V4_BRANCH_REQUIRED');
  const config=await fs.readFile(path.join(monitorRoot,'wrangler.staging.toml'),'utf8');
  const actualName=config.match(/^name\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const actualAccount=config.match(/^account_id\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const actualDatabases=[...config.matchAll(/^database_id\s*=\s*"([^"]+)"\s*$/gm)].map(m=>m[1]).sort();
  if(actualName!==workerName||(actualAccount&&actualAccount!==account)||JSON.stringify(actualDatabases)!==JSON.stringify(Object.values(databases).sort()))throw Error('STAGING_CONFIG_MISMATCH');
  if(config.includes('f1b25b19-68cc-4bcc-92dd-e3ed9338c928')||/^\s*(?:routes?\s*=|\[\[routes\]\]|\[\[services\]\])/m.test(config))throw Error('PRODUCTION_BINDING_FORBIDDEN');
}
async function token(){
  if(auth)return auth;
  const config=await fs.readFile(path.join(process.env.APPDATA||path.join(os.homedir(),'AppData/Roaming'),'xdg.config/.wrangler/config/default.toml'),'utf8');
  auth=config.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
  if(!auth)throw Error('WRANGLER_OAUTH_REQUIRED');
  return auth;
}
async function api(route,{method='GET',body}={}){
  await guardStaging();
  for(let attempt=0;attempt<2;attempt++){
    const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${route}`,{method,headers:{authorization:`Bearer ${await token()}`,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
    const data=await response.json();
    if(response.status===401&&attempt===0){
      // Let Wrangler refresh its own OAuth grant. No token is logged or copied.
      runProcess('npm',['exec','--offline','--','wrangler','whoami'],{cwd:monitorRoot,stdio:'pipe',encoding:'utf8',timeout:60000});auth=null;continue;
    }
    if(!response.ok||data.success===false)throw Error(`CF_STAGING_${response.status}_${data.errors?.[0]?.code||'ERROR'}`);
    return data.result;
  }
}
export async function query(database,sql,params=[]){
  if(!databases[database])throw Error('STAGING_DB_REQUIRED');
  const result=await api(`d1/database/${databases[database]}/query`,{method:'POST',body:{sql,params}});
  if(result.some(r=>r.success===false))throw Error('STAGING_QUERY_FAILED');
  return result.flatMap(r=>r.results||[]);
}
function seal(operation,text){
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(repoRoot,'cloud-monitor/client/protected-state.ps1')],{input:JSON.stringify({operation,text}),encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024});
  if(result.status!==0)throw Error('STAGING_DPAPI_FAILED');
  return result.stdout.trim();
}
export async function loadControl(){
  try{return JSON.parse(seal('unprotect',await fs.readFile(stateFile,'utf8')));}
  catch(e){if(e.code!=='ENOENT')throw e;return null;}
}
export async function saveControl(state){
  await fs.mkdir(privateDir,{recursive:true});
  const who=spawnSync('whoami.exe',['/user'],{encoding:'utf8',windowsHide:true});
  const sid=who.stdout?.match(/S-1-\d+(?:-\d+)+/)?.[0];if(!sid)throw Error('STAGING_ACL_FAILED');
  const acl=spawnSync('icacls.exe',[privateDir,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`,'*S-1-5-18:(OI)(CI)F'],{stdio:'ignore',windowsHide:true});
  if(acl.status!==0)throw Error('STAGING_ACL_FAILED');
  await fs.writeFile(stateFile,seal('protect',JSON.stringify(state)),{mode:0o600});
}
export async function prepareAdmin(){
  const state=await loadControl()||{runId:randomUUID().replaceAll('-',''),adminKey:randomBytes(48).toString('base64url'),adminPassword:randomBytes(32).toString('base64url'),devices:[],releases:[]};
  state.adminUsername ||= 'v4admin_'+state.runId.slice(0,12);
  state.adminId ||= randomUUID();
  await saveControl(state);
  // Preserve the existing vault key. Only newly required staging secrets are set.
  for(const [name,text] of Object.entries({MONITOR_RELEASE_ADMIN_KEY:state.adminKey,MONITOR_ADMIN_USERNAMES:state.adminUsername}))await api(`workers/scripts/${workerName}/secrets`,{method:'PUT',body:{name,text,type:'secret_text'}});
  const salt=randomBytes(16).toString('hex'),hash=pbkdf2Sync(state.adminPassword,Buffer.from(salt,'hex'),PASSWORD_ITERATIONS,32,'sha256').toString('hex'),now=Math.floor(Date.now()/1000);
  await query('monitor','INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,must_change_username,created_at,updated_at) VALUES(?,?,?,?,?,0,0,?,?) ON CONFLICT(id) DO UPDATE SET password_salt=excluded.password_salt,password_hash=excluded.password_hash,password_iterations=excluded.password_iterations',[state.adminId,state.adminUsername,salt,hash,PASSWORD_ITERATIONS,now,now]);
  await saveControl(state);return state;
}
export async function migrate(){
  await query('monitor',await fs.readFile(path.join(monitorRoot,'migration-release-health.sql'),'utf8'));
  for(const [table,column,definition] of [['ai_jobs','resume_requested','INTEGER NOT NULL DEFAULT 0'],['ai_job_events','source_seq','INTEGER'],['ai_job_approvals','used_at','INTEGER']]){
    const columns=await query('monitor',`PRAGMA table_info(${table})`);
    if(!columns.some(c=>c.name===column))await query('monitor',`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  await query('monitor','CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_job_events_source ON ai_job_events(job_id,source_seq) WHERE source_seq IS NOT NULL');
  await query('monitor',await fs.readFile(path.join(monitorRoot,'migration-chat-history.sql'),'utf8'));
  await query('monitor',await fs.readFile(path.join(monitorRoot,'migration-ai-websocket.sql'),'utf8'));
}
export async function deploy(){
  await guardStaging();
  const result=runProcess('npm',['exec','--offline','--','wrangler','deploy','--config','wrangler.staging.toml'],{cwd:monitorRoot,env:{...process.env,CLOUDFLARE_ACCOUNT_ID:account},stdio:'pipe',encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024});
  await fs.writeFile(path.join(repoRoot,'logs/staging-deploy.log'),result.stdout+result.stderr);
  const id=result.stdout.match(/Current Version ID:\s*([0-9a-f-]+)/i)?.[1];
  return {url:base,version:id};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const op=process.argv[2];
  if(op==='inspect'){
    const workers=await api('workers/scripts');
    console.log(JSON.stringify({stagingWorkers:workers.filter(w=>/stag|test/i.test(w.id)).map(w=>w.id),tables:await query('monitor',"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"),registryColumns:await query('registry','PRAGMA table_info(device_registrations)')}));
  }else if(op==='prepare'){await migrate();await prepareAdmin();console.log(JSON.stringify({ok:true,stagingMigration:true,adminConfigured:true}));}
  else if(op==='deploy')console.log(JSON.stringify(await deploy()));
  else throw Error('STAGING_CONTROL_USAGE');
}
