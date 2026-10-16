import path from 'node:path';

/**
 * Resolve the production Local MCP child without a shell/batch wrapper.
 * `tsx` is a dependency of mcp-local and resolves relative to its cwd.
 * Supplying the current Node executable makes this safe when Node lives in
 * a path with whitespace or non-ASCII characters on Windows.
 */
export function localNodeLaunch(root, { nodeExecutable = process.execPath, platform = process.platform } = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('MCP root path is required');
  if (typeof nodeExecutable !== 'string' || !nodeExecutable.trim()) throw new TypeError('Node executable path is required');
  const paths = platform === 'win32' ? path.win32 : path.posix;
  return {
    command: nodeExecutable,
    args: ['--import', 'tsx', 'src/index.ts'],
    cwd: paths.join(root, 'mcp-local')
  };
}
