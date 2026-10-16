import fs from 'node:fs/promises';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { config } from '../config.js';
import { getRootRealPath, resolveExistingPathInsideRoot, toPosixRelative } from '../security/sourceRoot.js';

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const DEFAULT_TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.txt', '.yml', '.yaml', '.xml',
  '.cs', '.csproj', '.razor', '.cshtml', '.fs', '.fsproj', '.vb', '.vbproj', '.sln', '.props', '.targets', '.java', '.kt', '.kts', '.py', '.go', '.rs', '.php',
  '.sql', '.proto', '.lock', '.editorconfig', '.gitignore', '.html', '.htm', '.css', '.scss', '.less', '.vue', '.svelte', '.sh', '.ps1', '.bat', '.cmd',
  '.ini', '.toml', '.gradle', '.properties', '.conf', '.config', '.graphql', '.gql', '.prisma',
]);

// Prevent accidentally transmitting local credentials from .env files via ChatGPT.
function isSensitiveName(name: string): boolean {
  return /^\.env(?:\.|$)/i.test(name) || /^(databases\.json|id_rsa|id_ed25519|\.npmrc)$/i.test(name);
}

function isSensitivePath(filePath: string): boolean {
  return filePath.split(/[\\/]/).some(part => part === '.git' || isSensitiveName(part));
}

function ok(text: string) {
  return { content: [{ type: 'text' as const, text }] };
}

function fail(error: unknown) {
  return {
    content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
    isError: true,
  };
}

async function isProbablyTextFile(filePath: string): Promise<boolean> {
  const base = path.basename(filePath).toLowerCase();
  if (isSensitiveName(base)) return false;
  if (base === 'dockerfile' || base === 'makefile' || base === 'procfile') return true;
  return DEFAULT_TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

async function walkFiles(
  directory: string,
  options: { recursive: boolean; maxDepth?: number; limit?: number },
): Promise<string[]> {
  const rootReal = await getRootRealPath(config.sourceRoot);
  const results: string[] = [];

  async function visit(dir: string, depth: number): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      if (options.limit !== undefined && results.length >= options.limit) break;
      if (entry.isSymbolicLink() || entry.name === '.git' || isSensitiveName(entry.name)) continue;

      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (options.recursive && (options.maxDepth === undefined || depth < options.maxDepth)) await visit(full, depth + 1);
      } else if (entry.isFile()) {
        results.push(toPosixRelative(rootReal, full));
      }
    }
  }

  await visit(directory, 0);
  return results;
}

export function registerSourceTools(server: McpServer): void {
  server.registerTool(
    'list_source_files',
    {
      title: 'List source files',
      description: 'List files under any accessible Windows directory. Read-only. Symlinks and excluded build/dependency directories are skipped.',
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        path: z.string().default('.').describe('Path absolute Windows path or path relative to MCP installation'),
        recursive: z.boolean().default(false),
        maxDepth: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).optional(),
      }),
    },
    async ({ path: relativePath, recursive, maxDepth, limit }) => {
      try {
        const dir = await resolveExistingPathInsideRoot(config.sourceRoot, relativePath);
        const stat = await fs.stat(dir);
        if (!stat.isDirectory()) throw new Error('The requested path is not a directory.');
        const files = await walkFiles(dir, { recursive, maxDepth, limit });
        return ok(files.length ? files.join('\n') : '[no files]');
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'read_source_file',
    {
      title: 'Read source file',
      description: 'Read a text/source file at any accessible Windows path with optional 1-based line range. Read-only.',
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        path: z.string().min(1).describe('File path absolute Windows path or path relative to MCP installation'),
        startLine: z.number().int().min(1).default(1),
        endLine: z.number().int().min(1).optional(),
      }),
    },
    async ({ path: relativePath, startLine, endLine }) => {
      try {
        if (isSensitivePath(relativePath)) throw new Error('Access to private Git/credential files is denied.');
        const file = await resolveExistingPathInsideRoot(config.sourceRoot, relativePath);
        if (isSensitivePath(file)) throw new Error('Access to private Git/credential files is denied.');
        const stat = await fs.stat(file);
        if (!stat.isFile()) throw new Error('The requested path is not a file.');
        if (!(await isProbablyTextFile(file))) throw new Error('File type is not allowed by the text/source allow-list.');

        const text = await fs.readFile(file, 'utf8');
        const lines = text.split(/\r?\n/);
        const requestedEnd = endLine ?? lines.length;
        if (requestedEnd < startLine) throw new Error('endLine must be >= startLine.');
        const cappedEnd = Math.min(requestedEnd, lines.length);
        const body = lines.slice(startLine - 1, cappedEnd).map((line, i) => `${startLine + i}: ${line}`).join('\n');
        const suffix = requestedEnd > cappedEnd || cappedEnd < lines.length
          ? `\n\n[showing lines ${startLine}-${cappedEnd} of ${lines.length}; request another range to continue]`
          : '';
        return ok(body + suffix);
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'search_source',
    {
      title: 'Search source code',
      description: 'Case-sensitive or case-insensitive literal text search across source files under any accessible Windows directory. Read-only.',
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: z.object({
        query: z.string().min(1),
        path: z.string().default('.').describe('Directory absolute Windows path or path relative to MCP installation'),
        caseSensitive: z.boolean().default(false),
        maxResults: z.number().int().min(1).optional(),
      }),
    },
    async ({ query, path: relativePath, caseSensitive, maxResults }) => {
      try {
        const dir = await resolveExistingPathInsideRoot(config.sourceRoot, relativePath);
        const stat = await fs.stat(dir);
        if (!stat.isDirectory()) throw new Error('The requested search path is not a directory.');

        const rootReal = await getRootRealPath(config.sourceRoot);
        const limit = maxResults;
        const needle = caseSensitive ? query : query.toLowerCase();
        const results: string[] = [];

        async function visit(current: string): Promise<void> {
          if (limit !== undefined && results.length >= limit) return;
          const entries = await fs.readdir(current, { withFileTypes: true });
          for (const entry of entries) {
            if (limit !== undefined && results.length >= limit) break;
            if (entry.isSymbolicLink() || entry.name === '.git' || isSensitiveName(entry.name)) continue;
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
              await visit(full);
              continue;
            }
            if (!entry.isFile() || !(await isProbablyTextFile(full))) continue;

            let text: string;
            try {
              text = await fs.readFile(full, 'utf8');
            } catch {
              continue;
            }
            const lines = text.split(/\r?\n/);
            for (let i = 0; i < lines.length && (limit === undefined || results.length < limit); i++) {
              const haystack = caseSensitive ? lines[i]! : lines[i]!.toLowerCase();
              if (haystack.includes(needle)) {
                const rel = toPosixRelative(rootReal, full);
                const snippet = lines[i]!;
                results.push(`${rel}:${i + 1}: ${snippet}`);
              }
            }
          }
        }

        await visit(dir);
        const text = results.length ? results.join('\n') : '[no matches]';
        return ok(text + (limit !== undefined && results.length >= limit ? `\n\n[stopped at requested ${limit} matches]` : ''));
      } catch (error) {
        return fail(error);
      }
    },
  );
}
