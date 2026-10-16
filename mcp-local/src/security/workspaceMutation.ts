import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { config } from '../config.js';


const SECRET_NAMES = /^(?:\.env(?:\..*)?|databases\.json|\.npmrc|\.pypirc|\.netrc|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?|credentials(?:\.json)?|secrets?(?:\..*)?|.*\.(?:pem|p12|pfx|key|keystore))$/i;
const tokenStore = new Map<string, FileChange>();
interface FileChange {
  path: string;
  relativePath: string;
  operation: 'create' | 'overwrite';
  expectedSha256: string | null;
  content: string;
  sha256: string;
}
function hash(value: string | Buffer): string { return createHash('sha256').update(value).digest('hex'); }
/** Resolve absolute Windows paths on Windows, or paths relative to the MCP install folder.
 * Deny symlink/junction traversal for mutation to avoid unexpected redirection.
 * There is NO project allowlist and NO SOURCE_ROOT containment.
 */
export async function checkedWorkspacePath(requested: string, requireExistingFile = false, allowDirectory = false): Promise<{absolute: string; relative: string; exists: boolean}> {
  if (!requested || /[\0\r\n]/.test(requested)) throw new Error('A valid file or directory path is required.');
  if (process.platform !== 'win32' && /^(?:[A-Za-z]:[\\/]|\\\\)/.test(requested)) throw new Error('Windows paths require Windows host.');
  const absolute = path.resolve(config.sourceRoot, requested);
  const normalized = path.normalize(absolute);
  const parsed = path.parse(normalized);
  const rest = normalized.slice(parsed.root.length).split(path.sep).filter(Boolean);
  const privateDirs = new Set(['.ssh','.aws','.azure','.gnupg','.kube','.terraform','.gcloud','.docker']);
  if (rest.some(x => x === '..' || x.toLowerCase() === '.git' || privateDirs.has(x.toLowerCase()) || SECRET_NAMES.test(x))) {
    throw new Error('Path contains protected Git/credential content.');
  }
  if (rest.length === 0) throw new Error('Operating-system drive root is not a mutable target.');
  let candidate = parsed.root;
  let exists = true;
  for (const [i, component] of rest.entries()) {
    candidate = path.join(candidate, component);
    try {
      const stat = await fs.lstat(candidate);
      if (stat.isSymbolicLink()) throw new Error('Symlink/junction paths are forbidden for mutation.');
      if (i < rest.length - 1 && !stat.isDirectory()) throw new Error('Parent is not a directory.');
      if (i === rest.length - 1 && requireExistingFile && !(stat.isFile() || (allowDirectory && stat.isDirectory()))) throw new Error('Target must be an existing regular file or permitted directory.');
      if (i === rest.length - 1 && stat.isDirectory() && !allowDirectory) throw new Error('Cannot overwrite a directory.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      if (i !== rest.length - 1) throw new Error('Parent directory must exist; create it with folder_create_preview first.');
      exists = false;
    }
  }
  if (requireExistingFile && !exists) throw new Error('Target does not exist.');
  // relative is always an absolute canonical path, used for token pinning.
  return { absolute: normalized, relative: normalized, exists };
}

export async function previewFileWrite(input: {
  path: string; content?: string; operation: 'create'|'overwrite'|'replace';
  oldText?: string; newText?: string; expectedOccurrences?: number;
}): Promise<Record<string, unknown>> {
  const checked = await checkedWorkspacePath(input.path);
  if (input.operation === 'create' && checked.exists) throw new Error('File already exists; use overwrite or replace.');
  if (input.operation !== 'create' && !checked.exists) throw new Error('File does not exist; use create.');
  const previous = checked.exists ? await fs.readFile(checked.absolute) : null;
  if (previous?.includes(0)) throw new Error('Binary files are not supported.');
  let next: string;
  if (input.operation === 'replace') {
    const oldText = input.oldText || '';
    if (!oldText) throw new Error('oldText must not be empty.');
    const current = previous!.toString('utf8');
    const hits = current.split(oldText).length - 1;
    const expected = input.expectedOccurrences ?? 1;
    if (expected < 1 || hits !== expected) throw new Error(`Expected ${expected} exact occurrences, found ${hits}.`);
    next = current.split(oldText).join(input.newText ?? '');
  } else {
    if (typeof input.content !== 'string') throw new Error('content is required for create/overwrite.');
    next = input.content;
  }
  const previewId = randomUUID();
  const sha256 = hash(next);
  const record: FileChange = {
    path: checked.absolute, relativePath: checked.relative, operation: checked.exists ? 'overwrite' : 'create',
    expectedSha256: previous ? hash(previous) : null, content: next, sha256,
  };
  tokenStore.set(previewId, record);
  const originalText = previous?.toString('utf8') ?? '';
  let commonPrefix = 0;
  while (commonPrefix < originalText.length && commonPrefix < next.length && originalText[commonPrefix] === next[commonPrefix]) commonPrefix++;
  let commonSuffix = 0;
  while (commonSuffix < originalText.length - commonPrefix && commonSuffix < next.length - commonPrefix &&
    originalText[originalText.length-1-commonSuffix] === next[next.length-1-commonSuffix]) commonSuffix++;
  return {
    previewId, path: checked.relative, operation: input.operation,
    previousSha256: record.expectedSha256, proposedSha256: record.sha256,
    oldBytes: previous?.length ?? 0, newBytes: Buffer.byteLength(next, 'utf8'),
    // Small excerpts let the human spot mistakes without dumping huge source files.
    beforeExcerpt: previous ? previous.toString('utf8').slice(0, 800) : null,
    afterExcerpt: next.slice(0, 800),
    changedSection: {
      oldExcerpt: originalText.slice(commonPrefix, originalText.length-commonSuffix).slice(0, 1600),
      newExcerpt: next.slice(commonPrefix, next.length-commonSuffix).slice(0, 1600),
      excerptTruncated: originalText.length-commonPrefix-commonSuffix > 1600 || next.length-commonPrefix-commonSuffix > 1600,
    },
    confirmation: `APPLY FILE ${checked.relative} ${sha256.slice(0, 12)}`,
    warning: 'Preview did NOT modify any file. Require explicit user approval before file_write_execute.',
  };
}

export async function executeFileWrite(previewId: string, confirmation: string): Promise<Record<string, unknown>> {
  const record = tokenStore.get(previewId);
  if (!record) throw new Error('Unknown previewId. Preview the change again.');
  // One-shot even on failed execution.
  tokenStore.delete(previewId);
  if (confirmation !== `APPLY FILE ${record.relativePath} ${record.sha256.slice(0, 12)}`) throw new Error('Confirmation mismatch.');
  const checked = await checkedWorkspacePath(record.relativePath);
  if (checked.absolute !== record.path) throw new Error('Resolved destination changed since preview.');
  const current = checked.exists ? await fs.readFile(checked.absolute) : null;
  if ((current === null ? null : hash(current)) !== record.expectedSha256) throw new Error('File changed since preview; re-preview required.');
  const tmp = path.join(path.dirname(record.path), `.mcp-write-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmp, record.content, { flag: 'wx', mode: 0o600 });
    if (record.operation === 'overwrite') {
      const mode = (await fs.stat(record.path)).mode;
      await fs.chmod(tmp, mode);
    }
    // Check again before rename to reduce TOCTOU risks; full OS sandboxing is not provided.
    const updated = await checkedWorkspacePath(record.relativePath);
    const still = updated.exists ? await fs.readFile(updated.absolute) : null;
    if ((still === null ? null : hash(still)) !== record.expectedSha256) throw new Error('File changed while preparing write.');
    await fs.rename(tmp, record.path);
    return { path: record.relativePath, operation: record.operation, bytesWritten: Buffer.byteLength(record.content), sha256: record.sha256, status: 'applied' };
  } finally {
    await fs.rm(tmp, {force: true}).catch(() => undefined);
  }
}
