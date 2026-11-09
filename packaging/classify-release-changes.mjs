#!/usr/bin/env node
// Classify a product push without confusing Cloud-only UI with installed PC code.
// The allow-list is based on packaging/stage-v4-source.mjs, NOT directory names alone.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export function requiresPcRelease(name) {
  const p = name.replaceAll('\\', '/');
  if (!p || p.startsWith('docs/') || p.startsWith('.github/ISSUE_TEMPLATE/')) return false;
  if (/\.(?:md|markdown)$/i.test(p) && !p.startsWith('extensions/ai-runner-v4/skill-packs/')) return false;
  if (/\/(?:test|tests|fixtures)\//.test(p) || /(?:^|\/)(?:test_|.*\.test\.)/.test(p)) return false;
  if (p.startsWith('cloud-monitor/frontend/') || p.startsWith('cloud-monitor/test/')) return false;
  if (p.startsWith('cloud-monitor/')) {
    return p.startsWith('cloud-monitor/client/') ||
      ['cloud-monitor/src/claim-protocol.mjs',
       'cloud-monitor/src/activity-protocol.mjs',
       'cloud-monitor/public/action-context.mjs'].includes(p);
  }
  if (p.startsWith('.github/')) return p === '.github/workflows/linsumi-installer.yml';
  if (/^[^/]+\\.cmd$/i.test(p)) return true; // Root launchers are staged into Windows EXE.
  if (p.startsWith('packaging/')) return !/(?:^|\/)(?:test_|.*\.test\.)/.test(p);
  return /^(?:extensions|mcp-gateway|mcp-local|mcp-aggregator|desktop-mcp|installer)\//.test(p) ||
    /^(?:package\.json|package-lock\.json|\.gitattributes)$/.test(p);
}

export function classifyChangedFiles(files) {
  const pc = files.filter(requiresPcRelease);
  return { pcChanged: pc.length > 0, pcFiles: pc };
}

function diffFiles(base, head) {
  if (!base || /^0{40}$/.test(base)) return null;
  const result = spawnSync('git', ['diff', '--no-renames', '--name-only', '-z', base, head], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw Error('RELEASE_DIFF_FAILED: ' + String(result.stderr));
  return result.stdout.toString('utf8').split('\0').filter(Boolean);
}

if (process.argv[1] && import.meta.url === new URL('file:///' + process.argv[1].replaceAll('\\', '/').replace(/^\//, '')).href) {
  const base = process.env.GITHUB_EVENT_BEFORE || process.env.GITHUB_BEFORE || '';
  const head = process.env.GITHUB_SHA || 'HEAD';
  const paths = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' ? null : diffFiles(base, head);
  const scope = paths ? classifyChangedFiles(paths) : { pcChanged: true, pcFiles: ['manual-or-initial-release'] };
  const summary = { pcChanged: scope.pcChanged, changedPcFiles: scope.pcFiles.slice(0, 200) };
  console.log(JSON.stringify(summary));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'pc_changed=' + scope.pcChanged + '\n');
}
