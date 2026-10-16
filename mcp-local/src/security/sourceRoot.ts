import fs from 'node:fs/promises';
import path from 'node:path';

// Retained function names for compatibility with existing source/git tools.
// This is NOT a filesystem confinement boundary anymore.
export async function getRootRealPath(root: string): Promise<string> {
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error(`Default working directory is not a directory: ${root}`);
  return fs.realpath(root);
}

export function isInsideRoot(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Accept any absolute path accessible to the MCP's Windows account. A relative
// path resolves under the MCP installation folder; absolute paths are preferred.
export async function resolveExistingPathInsideRoot(defaultDirectory: string, request = '.'): Promise<string> {
  if (/\0|\r|\n/.test(request)) throw new Error('Invalid path.');
  if (process.platform !== 'win32' && /^(?:[A-Za-z]:[\\/]|\\\\)/.test(request)) {
    throw new Error('Windows absolute paths require a Windows host.');
  }
  const absolute = path.resolve(defaultDirectory, request || '.');
  return fs.realpath(absolute);
}

export function toPosixRelative(defaultDirectory: string, target: string): string {
  if (!isInsideRoot(defaultDirectory, target)) return target.split(path.sep).join('/');
  return path.relative(defaultDirectory, target).split(path.sep).join('/') || '.';
}
