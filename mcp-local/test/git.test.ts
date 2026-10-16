import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-git-test-'));
process.env.GIT_WRITE_ENABLED = 'false';
const { runGit, registerGitTools } = await import('../src/tools/gitTools.js');
function git(dir: string, ...args: string[]) {
  const out = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  if (out.status !== 0) throw new Error(out.stderr);
}

test('Git status and diff read a real repo from arbitrary absolute paths', async () => {
  const repo = path.join(root, 'repo');
  await fs.mkdir(repo);
  git(repo, 'init', '-q');
  await fs.writeFile(path.join(repo, 'hello.txt'), 'original\n');
  git(repo, 'add', 'hello.txt');
  git(repo, '-c', 'user.email=test@example.local', '-c', 'user.name=Test', 'commit', '-qm', 'base');
  await fs.writeFile(path.join(repo, 'hello.txt'), 'original\nupdated\n');
  assert.match(await runGit(repo, ['status', '--short']), /hello.txt/);
  assert.match(await runGit(repo, ['diff', '--no-ext-diff', '--', 'hello.txt']), /\+updated/);
  assert.match(await runGit(repo, ['grep', '-n', '-e', 'original', '--']), /hello.txt/);
  assert.equal(await runGit(repo, ['grep', '-n', '-e', 'NOT_FOUND_12345', '--']), '[no matches]');
  await assert.rejects(() => runGit(root, ['status']), /not a git repository/i);
});

test('Git write tools are absent unless enabled explicitly', () => {
  const names: string[] = [];
  registerGitTools({ registerTool: (name: string) => { names.push(name); } } as never);
  assert.ok(names.includes('git_diff'));
  assert.ok(names.includes('git_status'));
  assert.ok(!names.includes('git_commit'));
  assert.ok(!names.includes('git_stage'));
});

test.after(async () => { await fs.rm(root, { recursive: true, force: true }); });
