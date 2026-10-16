import test from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';

const { executeWriteTransaction } = await import('../src/db.js');

function mockClient(affectedRows: number) {
  const calls: string[] = [];
  const fake = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.startsWith('INSERT') || sql.startsWith('UPDATE') || sql.startsWith('DELETE')) {
        return { rowCount: affectedRows, command: sql.split(' ')[0], rows: [{ id: 1 }] };
      }
      return { rowCount: 0, command: sql, rows: [] };
    },
  } as unknown as pg.PoolClient;
  return { client: fake, calls };
}

test('preview always rolls back and reports matching row count', async () => {
  const { client, calls } = mockClient(1);
  const result = await executeWriteTransaction(client, 'INSERT INTO t (id) VALUES ($1)', [1], false);
  assert.equal(result.affectedRows, 1);
  assert.equal(calls[0], 'BEGIN READ WRITE');
  assert.equal(calls.at(-1), 'ROLLBACK');
  assert.ok(!calls.includes('COMMIT'));
});

test('execution commits only when preview and actual affected rows match', async () => {
  const { client, calls } = mockClient(2);
  const result = await executeWriteTransaction(client, 'UPDATE t SET flag=true WHERE id=$1', [1], true, 2);
  assert.equal(result.affectedRows, 2);
  assert.equal(calls.at(-1), 'COMMIT');
});

test('unlimited rows allowed, but preview count mismatch rolls back', async () => {
  for (const [count, expected] of [[3, 2], [1, 2]]) {
    const { client, calls } = mockClient(count);
    await assert.rejects(() => executeWriteTransaction(client, 'DELETE FROM t WHERE id=$1', [1], true, expected));
    assert.equal(calls.at(-1), 'ROLLBACK');
    assert.ok(!calls.includes('COMMIT'));
  }
});

test('a write affecting more than 20 rows is permitted when count matches', async () => {
  const { client, calls } = mockClient(2000);
  const result = await executeWriteTransaction(client, 'UPDATE t SET ready=true WHERE id>0', [], true, 2000);
  assert.equal(result.affectedRows, 2000);
  assert.equal(calls.at(-1), 'COMMIT');
});
