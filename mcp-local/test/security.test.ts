import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
const { isInsideRoot } = await import('../src/security/sourceRoot.js');
const { assertReadOnlySql, parseDatabaseUrl } = await import('../src/db.js');
const { safeGitRef, safeGitPath } = await import('../src/tools/gitTools.js');

test('source root blocks parent traversal', () => {
  const root = path.resolve('/tmp/project');
  assert.equal(isInsideRoot(root, root), true);
  assert.equal(isInsideRoot(root, path.join(root, 'src', 'a.ts')), true);
  assert.equal(isInsideRoot(root, path.resolve('/tmp/other')), false);
  assert.equal(isInsideRoot(root, path.resolve('/tmp')), false);
});
test('URL protocols and aliases accept PostgreSQL only', () => {
  assert.equal(parseDatabaseUrl('eco3', 'postgresql://reader:password@localhost:5432/eco3').engine, 'postgres');
  assert.equal(parseDatabaseUrl('excel', 'postgres://reader:password@localhost/excel').port, 5432);
  assert.throws(() => parseDatabaseUrl('../bad', 'postgresql://x:p@localhost/db'));
  assert.throws(() => parseDatabaseUrl('erp', 'mssql://x:p@localhost/db'));
  assert.throws(() => parseDatabaseUrl('foo', 'mysql://x:p@localhost/db'));
});
test('read SQL accepts SELECT and CTE; comments and literals may contain semicolons', () => {
  assert.equal(assertReadOnlySql('SELECT 1;'), 'SELECT 1');
  assert.match(assertReadOnlySql('WITH x AS (SELECT 1) SELECT * FROM x'), /^WITH/);
  assert.equal(assertReadOnlySql('EXPLAIN SELECT 1'), 'EXPLAIN SELECT 1');
  assert.doesNotThrow(() => assertReadOnlySql("SELECT ';' AS x"));
});
test('SQL rejects writes and multiple statements', () => {
  for (const sql of ['DELETE FROM users', 'DROP TABLE users', 'SELECT 1; SELECT 2',
    '/* a */ DROP TABLE x']) assert.throws(() => assertReadOnlySql(sql));
});
test('Git arguments reject option/path injection', () => {
  assert.equal(safeGitRef('HEAD~2'), 'HEAD~2');
  assert.throws(() => safeGitRef('--upload-pack=evil'));
  assert.throws(() => safeGitRef('HEAD;echo BAD'));
  assert.throws(() => safeGitPath('../other'));
  assert.throws(() => safeGitPath('C:\\outside'));
  assert.equal(safeGitPath('src/app.ts'), 'src/app.ts');
});
