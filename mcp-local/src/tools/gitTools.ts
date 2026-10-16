import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { config } from '../config.js';
import { resolveExistingPathInsideRoot } from '../security/sourceRoot.js';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const repoSchema = { repo: z.string().default('.').describe('Absolute working directory of any Git repository on Windows, e.g. D:\\Projects\\eco3-std') };
const repoInput = z.object(repoSchema);
const pathArg = z.string().min(1);

export function safeGitRef(ref: string): string {
  // Do not let user-controlled refs inject arbitrary git CLI flags.
  if (!/^[A-Za-z0-9_./~^@{}+]+$/.test(ref) || ref.startsWith('-') || ref.includes('..\\')) {
    throw new Error('Invalid Git revision. Supply a commit hash, branch, tag or HEAD~N.');
  }
  return ref;
}

export function safeGitPath(file: string): string {
  if (path.isAbsolute(file) || /^[a-zA-Z]:/.test(file) || file.startsWith('\\\\') ||
      file.split(/[\\/]/).includes('..') || /[\0\r\n]/.test(file) || file.startsWith(':')) {
    throw new Error('Git path must be relative to the repository and cannot contain ..');
  }
  return file;
}

async function rawGit(cwd: string, args: string[]): Promise<string> {
  return await new Promise((resolve, reject) => {
    // No shell. No user-provided executable or free-form CLI args.
    const child = spawn('git', [
      '-c', 'core.fsmonitor=false', '-c', 'diff.external=',
      '-c', 'core.pager=cat', '-c', 'core.hooksPath=/dev/null',
      '--no-optional-locks', '-C', cwd, ...args,
    ], { shell: false, windowsHide: true,
      env: { ...process.env, GIT_PAGER: 'cat', GIT_EXTERNAL_DIFF: '', GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.on('error', error => { reject(error); });
    child.on('close', code => {
      if (code === 1 && args[0] === 'grep') resolve('[no matches]');
      else if (code !== 0) reject(new Error((stderr || `git exited with code ${code}`).trim()));
      else resolve(output || '[no output]');
    });
  });
}

export async function verifiedRepo(relative = '.'): Promise<string> {
  const requested = await resolveExistingPathInsideRoot(config.sourceRoot, relative);
  if (!(await fs.stat(requested)).isDirectory()) throw new Error('Git repo path must be a directory');
  const top = (await rawGit(requested, ['rev-parse', '--show-toplevel'])).trim();
  const repoRoot = await fs.realpath(top);
  return repoRoot;
}
export async function runGit(repo: string, args: string[]): Promise<string> {
  return rawGit(await verifiedRepo(repo), args);
}

function ok(text: string) { return { content: [{ type: 'text' as const, text }] }; }
function fail(error: unknown) {
  return { content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }], isError: true };
}

export function registerGitTools(server: McpServer) {
  server.registerTool('git_status', { title: 'Git status',
    description: 'Read branch, staged/unstaged and untracked changes. Read-only.', annotations: READ_ONLY, inputSchema: repoInput },
    async ({ repo }) => { try { return ok(await runGit(repo, ['status', '--short', '--branch', '--untracked-files=normal'])); } catch (e) { return fail(e); } });

  server.registerTool('git_diff', { title: 'Git diff',
    description: 'Read unstaged, staged or commit-vs-commit diff. No external diff helper or textconv.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, staged: z.boolean().default(false),
      base: z.string().optional().describe('Optional base revision, e.g. HEAD~1'),
      head: z.string().optional().describe('Optional target revision; requires base'),
      path: pathArg.optional().describe('Optional file path within repository') }) },
    async ({ repo, staged, base, head, path: file }) => {
      try {
        if (head && !base) throw new Error('head requires base');
        if (staged && head) throw new Error('staged and head cannot be combined');
        const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=3'];
        if (staged) args.push('--cached');
        if (base) args.push(safeGitRef(base));
        if (head) args.push(safeGitRef(head));
        args.push('--');
        if (file) args.push(safeGitPath(file));
        return ok(await runGit(repo, args));
      } catch (e) { return fail(e); }
    });

  server.registerTool('git_log', { title: 'Git commit history',
    description: 'Read recent commits, subjects, dates and authors.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, limit: z.number().int().min(1).optional(),
      path: pathArg.optional() }) },
    async ({ repo, limit, path: file }) => {
      try { return ok(await runGit(repo, ['log', ...(limit ? [`--max-count=${limit}`] : []), '--date=iso-strict',
        '--pretty=format:%h | %ad | %an | %s', '--', ...(file ? [safeGitPath(file)] : [])])); }
      catch (e) { return fail(e); }
    });

  server.registerTool('git_show', { title: 'Inspect Git commit',
    description: 'Read a commit patch/stat with external diff tools disabled.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, revision: z.string().default('HEAD'), statOnly: z.boolean().default(false) }) },
    async ({ repo, revision, statOnly }) => {
      try { return ok(await runGit(repo, ['show', '--no-ext-diff', '--no-textconv', '--no-renames', '--format=fuller',
        statOnly ? '--stat' : '--patch', safeGitRef(revision), '--'])); } catch (e) { return fail(e); }
    });

  server.registerTool('git_branches', { title: 'Git branches and tags',
    description: 'Read local and remote refs without fetching.', annotations: READ_ONLY, inputSchema: repoInput },
    async ({ repo }) => { try { return ok(await runGit(repo, ['branch', '-a', '--no-color'])); } catch (e) { return fail(e); } });

  server.registerTool('git_blame', { title: 'Git blame',
    description: 'Show who last changed lines in a tracked file.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, path: pathArg, startLine: z.number().int().min(1).optional(),
      endLine: z.number().int().min(1).optional() }) },
    async ({ repo, path: file, startLine, endLine }) => {
      try {
        if ((startLine === undefined) !== (endLine === undefined)) throw new Error('Provide both startLine and endLine');
        if (startLine !== undefined && endLine! < startLine) throw new Error('Invalid line range');
        return ok(await runGit(repo, ['blame', '--no-progress', ...(startLine ? ['-L', `${startLine},${endLine}`] : []),
          '--', safeGitPath(file)]));
      } catch (e) { return fail(e); }
    });

  server.registerTool('git_ls_files', { title: 'Git tracked files',
    description: 'List tracked files only. Does not execute Git hooks.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, path: pathArg.optional() }) },
    async ({ repo, path: file }) => { try { return ok(await runGit(repo,
      ['ls-files', '--cached', '--', ...(file ? [safeGitPath(file)] : [])])); } catch (e) { return fail(e); } });

  server.registerTool('git_grep', { title: 'Git grep',
    description: 'Search tracked content with git grep, never invoking a shell.', annotations: READ_ONLY,
    inputSchema: z.object({ ...repoSchema, query: z.string().min(1),
      ignoreCase: z.boolean().default(true), path: pathArg.optional() }) },
    async ({ repo, query, ignoreCase, path: file }) => {
      try { return ok(await runGit(repo, ['grep', '-n', '-I', '-F', ...(ignoreCase ? ['-i'] : []), '-e', query,
        '--', ...(file ? [safeGitPath(file)] : [])])); }
      catch (e) { return fail(e); }
    });

  if (!config.gitWriteEnabled) return; // IMPORTANT: no Git mutation tool is registered in default mode.
  server.registerTool('git_stage', { title: 'Stage Git file (WRITE ENABLED)',
    description: 'Stage one explicitly named repository-relative file. Requires GIT_WRITE_ENABLED=true.',
    annotations: WRITES, inputSchema: z.object({ ...repoSchema, path: pathArg }) },
    async ({ repo, path: file }) => { try { return ok(await runGit(repo,
      ['add', '--', safeGitPath(file)])); } catch (e) { return fail(e); } });

  server.registerTool('git_unstage', { title: 'Unstage Git file (WRITE ENABLED)',
    description: 'Remove one file from index without changing its working tree content.',
    annotations: WRITES, inputSchema: z.object({ ...repoSchema, path: pathArg }) },
    async ({ repo, path: file }) => { try { return ok(await runGit(repo,
      ['restore', '--staged', '--', safeGitPath(file)])); } catch (e) { return fail(e); } });

  server.registerTool('git_commit', { title: 'Git commit (WRITE ENABLED)',
    description: 'Commit staged changes with hooks and GPG signing disabled; does not stage additional files.',
    annotations: WRITES, inputSchema: z.object({ ...repoSchema, message: z.string().min(1) }) },
    async ({ repo, message }) => { try { return ok(await runGit(repo,
      ['-c', 'commit.gpgsign=false', 'commit', '-m', message])); } catch (e) { return fail(e); } });
}
