import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { evaluateGatewayToolCatalog, REQUIRED_GATEWAY_CONTROL_TOOLS } from '../runtime/dependency-check.mjs';
import { evaluateDoctorReport } from '../runtime/evaluate-report.mjs';
import { filterAllowedMcpTools } from '../../../mcp-aggregator/tool-policy.mjs';

const manifestPath = fileURLToPath(new URL('../runtime/library-manifest.json', import.meta.url));
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const requiredIds = manifest.capabilities.filter(cap => cap.required).map(cap => cap.id);

test('V4 installer requires Gateway lifecycle tools, never legacy file/terminal MCP tools', () => {
  assert.ok(requiredIds.includes('mcp.gateway'));
  assert.ok(requiredIds.includes('mcp.gateway_control'));
  assert.ok(!manifest.capabilities.some(cap => cap.id === 'mcp.file_terminal'));
  assert.equal(new Set(manifest.capabilities.map(cap => cap.id)).size, manifest.capabilities.length);
  assert.equal(manifest.capabilities.find(cap => cap.id === 'mcp.desktop_browser')?.required, false);
});

test('Gateway lifecycle tool catalog is available in hybrid core without enabling file or terminal tools', () => {
  const actual = filterAllowedMcpTools([
    ...REQUIRED_GATEWAY_CONTROL_TOOLS.map(name => ({ name })),
    { name: 'desktop__Observe' },
    { name: 'browser__Open' },
    { name: 'terminal_preview' },
    { name: 'file_read' },
    { name: 'db_query' },
  ]).map(tool => tool.name);
  assert.deepEqual(evaluateGatewayToolCatalog(actual).status, 'READY');
  assert.ok(!actual.includes('terminal_preview'));
  assert.ok(!actual.includes('file_read'));
  assert.ok(!actual.includes('db_query'));
});

test('Gateway lifecycle check rejects missing tools even when file and terminal tools exist', () => {
  for (const absent of REQUIRED_GATEWAY_CONTROL_TOOLS) {
    const present = REQUIRED_GATEWAY_CONTROL_TOOLS.filter(name => name !== absent);
    const result = evaluateGatewayToolCatalog([...present, 'terminal_preview', 'file_read']);
    assert.equal(result.status, 'MISSING');
    assert.ok(result.detail.includes(absent));
  }
  assert.equal(evaluateGatewayToolCatalog(null).status, 'MISSING');
});

test('Capability Doctor reports healthy with V4 Gateway-only tool catalog', () => {
  const capabilities = requiredIds.map(id => ({ id, status: 'READY' }));
  const report = { capabilities, skills: [], skillPack: { manifestValid: true, integrity: [] } };
  const result = evaluateDoctorReport(report, manifest);
  assert.equal(result.ok, true);
  assert.deepEqual(result.requiredMissing, []);
  const gatewayControl = capabilities.find(cap => cap.id === 'mcp.gateway_control');
  gatewayControl.status = 'MISSING';
  const failure = evaluateDoctorReport(report, manifest);
  assert.equal(failure.ok, false);
  assert.ok(failure.requiredMissing.includes('mcp.gateway_control'));
});
