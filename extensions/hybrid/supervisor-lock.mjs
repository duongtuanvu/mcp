// One Supervisor per installed root and interactive user. Windows named pipes
// are released by the OS even if the owner crashes or Windows reboots.
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FORMAT = 'os-owned-v1';

export function supervisorEndpoint(stateDir, platform = process.platform) {
  const id = createHash('sha256').update(path.resolve(stateDir).toLowerCase()).digest('hex').slice(0, 32);
  return platform === 'win32' ? `\\\\.\\pipe\\linsumi-supervisor-${id}` :
    platform === 'linux' ? `\0linsumi-supervisor-${id}` : path.join(stateDir, 'supervisor.sock');
}

// Transitional compatibility: v4.0.46 and earlier use only a JSON PID lock.
// Never start a second Supervisor while an actual legacy Supervisor is alive.
export async function inspectWindowsSupervisor(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  const command = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}' -ErrorAction Stop; if($p){[pscustomobject]@{Name=$p.Name;CommandLine=$p.CommandLine}|ConvertTo-Json -Compress}`;
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, timeout: 8000, maxBuffer: 4096 });
  return stdout.trim() ? JSON.parse(stdout) : null;
}

function isExpectedLegacyProcess(info, scriptPath) {
  if (!info || String(info.Name).toLowerCase() !== 'node.exe') return false;
  const commandLine = String(info.CommandLine || '').toLowerCase();
  const needle = path.win32.normalize(scriptPath).toLowerCase();
  const at = commandLine.indexOf(needle);
  if (at < 0) return false;
  return !/[\w.-]/.test(commandLine[at + needle.length] || '');
}

async function readLock(lockFile) {
  try { return JSON.parse(await fs.readFile(lockFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; if (error instanceof SyntaxError) return { invalid: true }; throw error; }
}

async function listenExclusive(server, endpoint) {
  return new Promise((resolve, reject) => {
    const onError = error => { server.off('listening', onListening); reject(error); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(endpoint);
  });
}

async function closeServer(server) {
  await new Promise(resolve => server.close(() => resolve()));
}

export async function acquireSupervisorLock({
  stateDir, lockFile, root, platform = process.platform, pid = process.pid,
  inspectLegacy = platform === 'win32' ? inspectWindowsSupervisor : async () => null,
} = {}) {
  if (!stateDir || !lockFile || !root) throw Error('SUPERVISOR_LOCK_ARGUMENTS_REQUIRED');
  const server = net.createServer(socket => socket.destroy());
  try { await listenExclusive(server, supervisorEndpoint(stateDir, platform)); }
  catch (error) {
    if (error.code === 'EADDRINUSE') return { acquired: false, reason: 'already_running' };
    throw error;
  }
  let temp = null;
  try {
    const previous = await readLock(lockFile);
    if (previous && previous.format !== FORMAT && Number.isSafeInteger(previous.pid) && previous.pid > 0) {
      // New releases must coexist with a live pre-upgrade supervisor, not steal its Agent.
      const info = await inspectLegacy(previous.pid);
      if (isExpectedLegacyProcess(info, path.join(root, 'extensions', 'hybrid', 'v4-pc-agent.mjs'))) {
        await closeServer(server);
        return { acquired: false, reason: 'legacy_running' };
      }
    }
    const token = randomUUID();
    const recoveredStaleLock = Boolean(previous);
    // Persist metadata only after the OS has granted exclusive ownership.
    // The file is NOT the authority, so a stale PID can never block future boots.
    temp = `${lockFile}.${pid}.${token}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ format: FORMAT, pid, token, startedAt: new Date().toISOString() }),
      { flag: 'wx', mode: 0o600 });
    await fs.rename(temp, lockFile);
    temp = null;
    // After successful listen, this listener prevents a late OS socket error from
    // becoming an unhandled event. A socket error must not kill an active job.
    server.on('error', () => {});
    return {
      acquired: true,
      recoveredStaleLock,
      async release({ preserveMetadata = false } = {}) {
        if (!preserveMetadata) {
          try { const current = await readLock(lockFile); if (current?.token === token) await fs.unlink(lockFile); }
          catch { /* Never delete another instance's lock. */ }
        }
        await closeServer(server);
      },
    };
  } catch (error) {
    if (temp) await fs.rm(temp, { force: true }).catch(() => {});
    await closeServer(server);
    throw error;
  }
}
