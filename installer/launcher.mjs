import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { BIN,PROFILES,KEYFILE,requireInstalled } from './shared.mjs';

async function main() {
  const mode=process.argv[2];
  if(!['run','doctor'].includes(mode)) throw new Error('Usage: launcher.mjs run|doctor');
  const settings=await requireInstalled();
  const key=(await fs.readFile(KEYFILE,'utf8')).trim();
  if(!key) throw new Error('Stored CONTROL_PLANE_API_KEY is empty.');
  const args=mode==='run'?['run','--profile',settings.profile]:['doctor','--profile',settings.profile,'--explain'];
  const proc=spawn(BIN,args.concat(process.argv.slice(3)),{
    stdio:'inherit',shell:false,
    env:{...process.env,CONTROL_PLANE_API_KEY:key,TUNNEL_CLIENT_PROFILE_DIR:PROFILES}
  });
  const cleanup=()=>{if(!proc.killed) proc.kill('SIGTERM');};
  process.once('SIGINT',cleanup);
  process.once('SIGTERM',cleanup);
  proc.on('error',e=>{console.error('[ERROR] '+e.message);process.exitCode=1;});
  proc.on('exit',code=>{process.exitCode=code??1;});
}
main().catch(err=>{console.error('[ERROR] '+err.message);process.exitCode=1;});
