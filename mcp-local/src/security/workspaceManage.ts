import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { checkedWorkspacePath } from './workspaceMutation.js';

export type ManageOperation = 'folder_create'|'folder_delete'|'folder_move'|'folder_copy'|'file_delete'|'file_move'|'file_copy';
type WorkspaceKind = 'file'|'directory';
type Snapshot = { fingerprint: string; entries: number; bytes: number; directories: string[]; files: string[] };
type Change = { operation: ManageOperation; source: string; destination?: string; sourceFingerprint: string|null; entries: number; bytes: number };
const pending = new Map<string, Change>();
const hash = (content: string|Buffer): string => createHash('sha256').update(content).digest('hex');
const destinationRequired = new Set<ManageOperation>(['folder_create','folder_move','folder_copy','file_move','file_copy']);
const folderOperation = (operation: ManageOperation) => operation.startsWith('folder_');

function enabled(): void {
}
async function checked(relative: string) {
  return checkedWorkspacePath(relative, false, true);
}
async function kind(relative: string): Promise<WorkspaceKind|null> {
  const target = await checked(relative);
  if (!target.exists) return null;
  const stat = await fs.lstat(target.absolute);
  if (stat.isSymbolicLink()) throw new Error('Symlink/junction paths are forbidden.');
  if (stat.isDirectory()) return 'directory';
  if (stat.isFile()) return 'file';
  throw new Error('Only ordinary files and directories are supported.');
}

function isWithin(child: string, ancestor: string): boolean {
  const rel = path.relative(ancestor, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

/** Complete deterministic snapshot; verifies no symlinks before mutations. */
async function snapshot(relative: string, expected: WorkspaceKind): Promise<Snapshot> {
  const base = await checked(relative);
  if (!base.exists) throw new Error('Source no longer exists.');
  if (await kind(relative) !== expected) throw new Error(`Source must be an existing ${expected}.`);
  const directories: string[] = [];
  const files: string[] = [];
  let bytes = 0;
  const h = createHash('sha256');
  async function walk(rel: string, depth: number): Promise<void> {
    const { absolute } = await checked(rel);
    const stat = await fs.lstat(absolute);
    if (stat.isSymbolicLink()) throw new Error('Symlinks/junctions are forbidden inside managed folders.');
    if (stat.isFile()) {
      bytes += stat.size;
      files.push(rel);
      const raw = await fs.readFile(absolute);
      h.update('F\0' + rel.slice(relative.length) + '\0' + hash(raw) + '\0');
    } else if (stat.isDirectory()) {
      directories.push(rel);
      h.update('D\0' + rel.slice(relative.length) + '\0');
      for (const name of (await fs.readdir(absolute)).sort()) {
        // Validates every entry, including ignored/secret names: fail rather than silently omitting files.
        await walk(path.join(rel, name), depth + 1);
      }
    } else throw new Error('Unsupported special file in managed folder.');
  }
  await walk(relative, 0);
  return { fingerprint: h.digest('hex'), entries: files.length + directories.length, bytes, directories, files };
}

function confirmation(item: Change): string {
  const short = hash(`${item.operation}:${item.source}:${item.destination ?? ''}:${item.sourceFingerprint ?? 'new'}`).slice(0,12);
  return `APPLY ${item.operation.toUpperCase()} ${item.source}${item.destination ? ` -> ${item.destination}` : ''} ${short}`;
}

export async function listManagedFolder(relative: string, limit?: number): Promise<Record<string, unknown>> {
  enabled();
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) throw new Error('limit must be positive.');
  const source = await checked(relative);
  if (await kind(relative) !== 'directory') throw new Error('Folder does not exist or is not a directory.');
  const output: {name: string; type: WorkspaceKind}[] = [];
  for (const name of (await fs.readdir(source.absolute)).sort()) {
    try {
      const targetKind = await kind(path.join(source.absolute, name));
      if (targetKind) output.push({name, type: targetKind});
    } catch { /* Never reveal blocked / credential / symlink paths. */ }
    if (limit !== undefined && output.length >= limit) break;
  }
  return {path: source.relative, items: output};
}

export async function previewWorkspaceManage(input: {operation: ManageOperation; source: string; destination?: string}): Promise<Record<string, unknown>> {
  enabled();
  const {operation} = input;
  const src = await checked(input.source);
  const srcKind = await kind(src.relative);
  const targetType: WorkspaceKind = folderOperation(operation) ? 'directory' : 'file';
  if (operation === 'folder_create') {
    if (srcKind !== null) throw new Error('Folder already exists.');
  } else {
    if (srcKind !== targetType) throw new Error(`Source must be an existing ${targetType}.`);
  }
  if (operation === 'folder_delete') {
    if ((await fs.readdir(src.absolute)).length) throw new Error('Folder is not empty: recursive deletion is disabled.');
  }
  let destRel: string | undefined;
  if (destinationRequired.has(operation) && operation !== 'folder_create') {
    if (!input.destination) throw new Error('destination is required.');
    const dest = await checked(input.destination);
    if (dest.exists) throw new Error('Destination already exists; overwriting is forbidden.');
    destRel = dest.relative;
    if (folderOperation(operation) && isWithin(destRel, src.relative)) throw new Error('Cannot move/copy a folder inside itself.');
    if (src.relative.toLowerCase() === destRel.toLowerCase()) throw new Error('Source and destination are the same.');
  } else if (input.destination) {
    throw new Error('destination is not applicable to this operation.');
  }
  let state: Snapshot|null = null;
  if (operation !== 'folder_create') state = await snapshot(src.relative, targetType);
  const item: Change = {operation,source:src.relative,destination:destRel,
    sourceFingerprint:state?.fingerprint ?? null, entries:state?.entries ?? 0, bytes:state?.bytes ?? 0,
};
  const previewId = randomUUID();
  pending.set(previewId,item);
  return {previewId,operation,source:src.relative,destination:destRel ?? null,entries:item.entries,bytes:item.bytes,
    confirmation:confirmation(item),
    warning:'PREVIEW ONLY: nothing was changed. An explicit human approval is required before workspace_manage_execute. MCP cannot independently prove the approval came from the human.'};
}

async function ensureNotExists(relative: string): Promise<string> {
  const c = await checked(relative);
  if (c.exists) throw new Error('Destination was created after preview.');
  return c.absolute;
}
async function copyDirectory(srcRelative: string, dstRelative: string, state: Snapshot): Promise<void> {
  const src = await checked(srcRelative);
  const dst = await checked(dstRelative);
  const temp = path.join(path.dirname(dst.absolute), `.mcp-copy-${randomUUID()}`);
  try {
    await fs.mkdir(temp);
    for (const rel of state.directories.slice(1)) {
      const suffix = rel.slice(src.relative.length + 1);
      await fs.mkdir(path.join(temp, ...suffix.split('/')));
    }
    for (const rel of state.files) {
      const suffix = rel.slice(src.relative.length + 1);
      const file = await checked(rel);
      const stat = await fs.lstat(file.absolute);
      if (!stat.isFile()) throw new Error('Source file changed during copy.');
      await fs.copyFile(file.absolute, path.join(temp, ...suffix.split('/')), constants.COPYFILE_EXCL);
    }
    if ((await snapshot(src.relative, 'directory')).fingerprint !== state.fingerprint) throw new Error('Source changed during copy; nothing was applied.');
    await ensureNotExists(dst.relative);
    await fs.rename(temp, dst.absolute);
  } finally {
    await fs.rm(temp, {recursive:true,force:true}).catch(() => undefined);
  }
}

export async function executeWorkspaceManage(previewId: string, confirmationText: string): Promise<Record<string, unknown>> {
  enabled();
  const item = pending.get(previewId);
  if (!item) throw new Error('Unknown previewId; request a new preview.');
  pending.delete(previewId); // Token is one-shot even on failure.
  if (confirmationText !== confirmation(item)) throw new Error('Confirmation mismatch.');
  const src = await checked(item.source);
  const targetKind: WorkspaceKind = folderOperation(item.operation) ? 'directory' : 'file';
  const srcKind = await kind(src.relative);
  if (item.operation === 'folder_create') {
    if (srcKind !== null) throw new Error('Folder was created after preview.');
    await fs.mkdir(src.absolute);
  } else {
    if (srcKind !== targetKind) throw new Error('Source changed type or disappeared after preview.');
    const fresh = await snapshot(src.relative,targetKind);
    if (fresh.fingerprint !== item.sourceFingerprint) throw new Error('Source changed since preview; preview again.');
    if (item.operation === 'folder_delete') {
      if ((await fs.readdir(src.absolute)).length) throw new Error('Folder is not empty: recursive deletion is disabled.');
      await fs.rmdir(src.absolute);
    } else if (item.operation === 'file_delete') {
      await fs.unlink(src.absolute);
    } else {
      const destination = item.destination;
      if (!destination) throw new Error('Internal error: missing destination.');
      const dst = await ensureNotExists(destination);
      if (item.operation === 'file_copy') {
        await fs.copyFile(src.absolute,dst,constants.COPYFILE_EXCL);
        // Undo a new copy on ANY post-copy verification error, including deletion of source.
        try {
          const after = await snapshot(src.relative,'file');
          if (after.fingerprint !== item.sourceFingerprint) throw new Error('Source changed during copy; nothing was applied.');
        } catch(error) {
          await fs.unlink(dst).catch(() => undefined);
          throw error;
        }
      } else if (item.operation === 'folder_copy') {
        await copyDirectory(src.relative,destination,fresh);
      } else { // file_move / folder_move
        await fs.rename(src.absolute,dst);
      }
    }
  }
  return {status:'applied',operation:item.operation,source:item.source,destination:item.destination ?? null,entries:item.entries,bytes:item.bytes};
}
