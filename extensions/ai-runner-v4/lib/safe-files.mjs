import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
/** A protected install is read-only to the interactive Agent. Updates belong
 * to the already installed LocalService Core, never to the AI process. */
export function isProtectedWindowsInstall(installRoot, platform = process.platform, env = process.env) {
  if (platform !== 'win32' || !installRoot) return false;
  const root = path.win32.resolve(installRoot).toLowerCase();
  const bases = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432,
    'C:\\Program Files', 'C:\\Program Files (x86)'];
  return bases.some(base => {
    if (!base) return false;
    const dir = path.win32.resolve(base).replace(/[\\/]+$/, '').toLowerCase();
    return root.startsWith(dir + '\\');
  });
}

export function serviceUpdateStatePath(installRoot, {
  platform = process.platform, env = process.env,
} = {}) {
  if (!isProtectedWindowsInstall(installRoot, platform, env)) return null;
  const id = createHash('sha256').update(path.win32.resolve(installRoot).toLowerCase())
    .digest('hex').slice(0, 16);
  return path.win32.join(env.ProgramData || 'C:\\ProgramData',
    'LinSuMi', 'Updater', id, 'update-state.json');
}

export function maintenanceLockPath(installRoot, {
  platform = process.platform, env = process.env,
} = {}) {
  const root = platform === 'win32' ? path.win32.resolve(installRoot) : path.resolve(installRoot);
  if (!isProtectedWindowsInstall(root, platform, env))
    return path.join(root, 'runtime', 'maintenance.lock');
  const installId = createHash('sha256').update(path.win32.resolve(root).toLowerCase())
    .digest('hex').slice(0, 16);
  const programData = env.ProgramData || 'C:\\ProgramData';
  return path.win32.join(programData, 'LinSuMi', 'MaintenanceLocks', installId, 'maintenance.lock');
}


export function safeRelativePath(name) {
  if (typeof name !== 'string' || !name || name.includes('\\') || /[\x00-\x1f:]/.test(name) || name.startsWith('/')) throw Error('PATH_INVALID');
  const parts = name.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p))) throw Error('PATH_INVALID');
  return name;
}

export function within(root, name) {
  safeRelativePath(name);
  const target = path.resolve(root, name);
  if (!target.startsWith(path.resolve(root) + path.sep)) throw Error('PATH_TRAVERSAL');
  return target;
}

// Check every existing ancestor, including ancestors of root (Windows junctions included).
export async function noLinks(target) {
  target = path.resolve(target);
  const parsed = path.parse(target);
  let current = parsed.root;
  for (const part of target.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
    if (stat?.isSymbolicLink()) throw Error('SYMLINK_ESCAPE');
  }
  return target;
}

export async function checkedRoot(root) {
  if (!root) throw Error('INSTALL_ROOT_REQUIRED');
  root = await noLinks(path.resolve(root));
  if (/^d:\\mcp(?:\\|$)/i.test(root)) throw Error('PROTECTED_PRODUCTION_ROOT');
  return root;
}

export async function atomicWrite(file, bytes) {
  await noLinks(file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  const handle = await fs.open(tmp, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
  try { await fs.rename(tmp, file); }
  catch (e) { await fs.rm(tmp, { force: true }); throw e; }
}

export async function treeDigest(root, sync = false) {
  const hash = createHash('sha256');
  async function walk(file, relative) {
    const stat = await fs.lstat(await noLinks(file));
    if (stat.isDirectory()) {
      hash.update(`D:${relative}\n`);
      for (const name of (await fs.readdir(file)).sort()) await walk(path.join(file, name), `${relative}/${name}`);
    } else if (stat.isFile()) {
      hash.update(`F:${relative}:`);
      hash.update(createHash('sha256').update(await fs.readFile(file)).digest('hex'));
      if (sync) { const handle = await fs.open(file, 'r+'); try { await handle.sync(); } finally { await handle.close(); } }
    } else throw Error('SPECIAL_FILE_FORBIDDEN');
  }
  await walk(root, '');
  return hash.digest('hex');
}

export const writeJson = (file, value) => atomicWrite(file, JSON.stringify(value, null, 2));
export async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(await noLinks(file), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

// One cross-process gate for jobs, provisioning and updates. A dead owner's lock is recoverable.
export async function acquireMaintenanceLock(installRoot) {
  const root = await checkedRoot(installRoot);
  const file = maintenanceLockPath(root);
  await noLinks(file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = randomUUID();
    const claim = path.join(path.dirname(file), `maintenance-claim-${token}.json`);
    // Publish a fully flushed owner record atomically; a kill cannot leave an empty lock.
    await atomicWrite(claim, JSON.stringify({ pid: process.pid, token }));
    try {
      await fs.link(claim, file);
      return async () => {
        const current = await readJson(file);
        if (current?.pid !== process.pid || current?.token !== token) throw Error('MAINTENANCE_LOCK_LOST');
        await fs.unlink(file);
      };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let owner;
      try { owner = await readJson(file); } catch { throw Error('MAINTENANCE_BUSY'); }
      if (!Number.isInteger(owner?.pid) || owner.pid < 1) throw Error('MAINTENANCE_BUSY');
      try { process.kill(owner.pid, 0); throw Error('MAINTENANCE_BUSY'); }
      catch (e) { if (e.code !== 'ESRCH') throw e; }
      await fs.unlink(file);
    } finally { await fs.rm(claim, { force: true }); }
  }
  throw Error('MAINTENANCE_BUSY');
}
