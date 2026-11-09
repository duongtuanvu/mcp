#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePackRoot } from './paths.mjs';

const SKILL_FILE = 'SKILL.md';
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---/;

export function parseFrontmatter(content) {
  const match = content.match(FRONTMATTER_RE);
  if (!match) return { error: 'missing_frontmatter' };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  if (!meta.name || !meta.description) return { error: 'missing_name_or_description', meta };
  return { meta, body: content.slice(match[0].length).trim() };
}

export async function validateSkillDir(skillDir) {
  const issues = [];
  const skillPath = path.join(skillDir, SKILL_FILE);
  let content;
  try {
    content = await fs.readFile(skillPath, 'utf8');
  } catch {
    return { ok: false, issues: ['SKILL.md missing'] };
  }
  const parsed = parseFrontmatter(content);
  if (parsed.error) issues.push(parsed.error);
  else {
    const folderName = path.basename(skillDir);
    if (parsed.meta.name !== folderName) {
      issues.push(`name mismatch: frontmatter ${parsed.meta.name} vs folder ${folderName}`);
    }
    if (parsed.meta.description.length < 40) issues.push('description too short for discovery');
    if (parsed.body.length < 200) issues.push('body too short');
  }
  for (const entry of await fs.readdir(skillDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) issues.push(`symlink forbidden: ${entry.name}`);
  }
  return { ok: issues.length === 0, issues, meta: parsed.meta };
}

export async function validateAllPacks(packRoot = resolvePackRoot()) {
  const results = [];
  const entries = await fs.readdir(packRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
    const dir = path.join(packRoot, entry.name);
    const report = await validateSkillDir(dir);
    results.push({ id: entry.name, ...report });
  }
  return results;
}

async function main() {
  const packRoot = resolvePackRoot();
  const results = await validateAllPacks(packRoot);
  const failed = results.filter((r) => !r.ok);
  const out = { packRoot, skills: results, pass: failed.length === 0 };
  console.log(JSON.stringify(out, null, 2));
  if (failed.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
