import { spawn } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { checkedWorkspacePath } from './workspaceMutation.js';

type SupportedShell = 'cmd' | 'powershell' | 'pwsh' | 'bash' | 'sh';
interface TerminalPreview {
  shell: SupportedShell;
  command: string;
  cwd: string;
  relativeDir: string;
}
const pending = new Map<string, TerminalPreview>();
function confirmationFor(p: TerminalPreview) { const sha = createHash('sha256').update(p.command).digest('hex').slice(0,16); return `RUN ${p.shell} ${p.relativeDir} ${sha}`; }

export async function previewTerminalCommand(input: {shell: SupportedShell; command: string; cwd: string}): Promise<Record<string, unknown>> {
  if (!['cmd','powershell','pwsh','bash','sh'].includes(input.shell)) throw new Error('Unsupported shell.');

  if (!input.command.trim() || /\0/.test(input.command)) throw new Error('Command is empty or invalid.');
  const dir = await checkedWorkspacePath(input.cwd, true, true);
  if (!dir.exists || !(await fs.stat(dir.absolute)).isDirectory()) throw new Error('Working directory must exist.');
  const previewId = randomUUID();
  const record: TerminalPreview = {shell:input.shell, command:input.command, cwd:dir.absolute,relativeDir:dir.relative};
  pending.set(previewId, record);
  return {
    previewId, shell:record.shell, cwd:record.relativeDir, command:record.command,
    confirmation: confirmationFor(record),
    WARNING:'Arbitrary terminal commands run with the full operating system account permissions. The shell runs with unsandboxed OS account privileges and is NOT a sandbox. This is not a sandbox. Require explicit human approval before terminal_execute.'
  };
}

function childEnvironment(): NodeJS.ProcessEnv {
  // Child processes should not receive tunnel or DB secrets by default.
  // Shells can still access other files and credential stores under the Windows account.
  const env = {...process.env};
  for (const name of Object.keys(env)) {
    if (/(?:API[_-]?KEY|TOKEN|PASSWORD|PASSWD|SECRET|DATABASE_URL|PGPASSWORD|CONTROL_PLANE)/i.test(name)) delete env[name];
  }
  env.GIT_TERMINAL_PROMPT = '0';
  env.CI = '1';
  return env;
}

export function runWindowsShell(shell: SupportedShell, command: string, cwd: string): Promise<{exitCode:number|null; stdout:string; stderr:string; truncated:boolean; durationMs:number}> {
  if (process.platform === 'win32' && ['bash','sh'].includes(shell)) throw new Error('bash/sh shell requires Linux host.');
  if (process.platform !== 'win32' && ['cmd','powershell'].includes(shell)) throw new Error('cmd/powershell.exe requires Windows; on Linux use bash/sh or pwsh if installed.');
  const executable = shell === 'cmd' ? (process.env.ComSpec || 'cmd.exe') : shell === 'powershell' ? 'powershell.exe' : shell === 'pwsh' ? 'pwsh' : shell === 'bash' ? 'bash' : 'sh';
  const args = shell === 'cmd' ? ['/D', '/C', command] : ['powershell','pwsh'].includes(shell) ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command] : ['-c', command];
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const child = spawn(executable, args, {
      cwd, shell:false, windowsHide:true, env:childEnvironment(), stdio:['ignore','pipe','pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    child.stdout?.on('data',(chunk:Buffer)=>{stdout+=chunk.toString('utf8');});
    child.stderr?.on('data',(chunk:Buffer)=>{stderr+=chunk.toString('utf8');});
    child.on('error', error => {if (settled) return; settled=true;reject(error);});
    child.on('close', code => {
      if (settled) return;
      settled=true;
      
      resolve({exitCode:code,stdout,stderr,truncated:false,durationMs:Date.now()-start});
    });
  });
}

export async function executeTerminalCommand(previewId:string, confirmation:string): Promise<Record<string, unknown>> {
  const preview = pending.get(previewId);
  if (!preview) throw new Error('Unknown previewId. Preview the command again.');
  pending.delete(previewId); // one-time, also on error
  if (confirmation !== confirmationFor(preview)) throw new Error('Confirmation mismatch.');
  const cwd = await checkedWorkspacePath(preview.relativeDir, true, true);
  if (cwd.absolute !== preview.cwd || !(await fs.stat(cwd.absolute)).isDirectory()) throw new Error('Working directory changed since preview.');
  return {shell:preview.shell, cwd:preview.relativeDir,command:preview.command,...await runWindowsShell(preview.shell,preview.command,preview.cwd)};
}
