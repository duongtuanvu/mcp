import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTestcaseWriteSql } from '../src/security/dbWritePolicy.js';

test('testcase DML accepts safe INSERT/UPDATE/DELETE, including quoted values and parameters', () => {
  assert.deepEqual(assertTestcaseWriteSql('INSERT INTO public.test_case(id, name) VALUES ($1, $2);'), {
    sql: 'INSERT INTO public.test_case(id, name) VALUES ($1, $2)', verb: 'INSERT',
  });
  assert.equal(assertTestcaseWriteSql('UPDATE t SET name = $1 WHERE id = $2 RETURNING id').verb, 'UPDATE');
  assert.equal(assertTestcaseWriteSql("DELETE FROM t WHERE name = 'semicolon; goes inside a string'").verb, 'DELETE');
  assert.equal(assertTestcaseWriteSql('DELETE FROM t /* WHERE ignored */ WHERE id = $1').verb, 'DELETE');
  assert.equal(assertTestcaseWriteSql('DELETE FROM "WHERE" WHERE id = 1').verb, 'DELETE');
});

test('testcase DML rejects missing top-level WHERE, multiple statements, CTE and DDL', () => {
  for (const sql of [
    'UPDATE customer SET name = $1',
    'DELETE FROM customer',
    'UPDATE foo SET n = (SELECT n FROM bar WHERE id = 1)',
    'DELETE FROM customer /* WHERE id=123 */',
    'DELETE FROM customer WHERE id=1; DROP TABLE customer',
    'INSERT INTO customer(id) VALUES(1); DELETE FROM customer WHERE id=1',
    'TRUNCATE customer',
    'WITH x AS (DELETE FROM customer RETURNING *) SELECT * FROM x',
    'CREATE TABLE customer(id int)',
    'DO $$BEGIN DELETE FROM customer; END$$',
  ]) assert.throws(() => assertTestcaseWriteSql(sql), () => true, sql);
});
