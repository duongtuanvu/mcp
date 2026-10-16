import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-db-test-'));
const connectionsFile = path.join(root, 'databases.json');

const { config } = await import('../src/config.js');
config.databasesFile = connectionsFile;
const { listConnections } = await import('../src/db.js');

test('Registry discovers multiple PostgreSQL URLs and reloads file', async () => {
  await fs.writeFile(connectionsFile, JSON.stringify({
    eco3: 'postgresql://reader:secret@127.0.0.1:5432/eco3',
    excel: 'postgres://reader:secret@127.0.0.1:5433/excel',
  }));
  const before = await listConnections();
  assert.equal(before.length, 2);
  assert.deepEqual(before.map(d => d.engine), ['postgres', 'postgres']);
  assert.ok(!JSON.stringify(before).includes('secret'));
  await fs.writeFile(connectionsFile, JSON.stringify({
    other: 'postgresql://reader:password@127.0.0.1:5434/other',
  }));
  const after = await listConnections();
  assert.deepEqual(after.map(d => d.name), ['other']);
});
test('Registry rejects non-PostgreSQL connections', async () => {
  await fs.writeFile(connectionsFile, JSON.stringify({ erp: 'mssql://reader:secret@127.0.0.1:1433/erp' }));
  await assert.rejects(listConnections(), /Only postgres:\/\/ or postgresql:\/\//);
});
test.after(async () => { await fs.rm(root, { recursive: true, force: true }); });
