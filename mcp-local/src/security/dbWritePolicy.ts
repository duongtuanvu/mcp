/** Restrictive policy for PostgreSQL testcase DML. The DB user's grants are the final authority. */
export type WriteVerb = 'INSERT' | 'UPDATE' | 'DELETE';

// Hide SQL literals, quoted names and comments while preserving nesting and semicolons.
// Dollar-quoted SQL bodies are deliberately unsupported for testcase writes.
export function sqlCodeOnly(sql: string): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (c === "'") {
      out += ' ';
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) throw new Error('Unterminated SQL string');
      continue;
    }
    if (c === '"') {
      out += ' ';
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) throw new Error('Unterminated quoted identifier');
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      out += ' ';
      i += 2;
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      out += ' ';
      i += 2;
      let depth = 1;
      while (i < sql.length && depth > 0) {
        if (sql.slice(i, i + 2) === '/*') { depth++; i += 2; }
        else if (sql.slice(i, i + 2) === '*/') { depth--; i += 2; }
        else i++;
      }
      if (depth) throw new Error('Unterminated SQL comment');
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Identify a single DML statement; UPDATE and DELETE require a top-level WHERE. */
export function assertTestcaseWriteSql(sql: string): { sql: string; verb: WriteVerb } {
  const trimmed = sql.trim();
  if (!trimmed) throw new Error('SQL is empty');
  const code = sqlCodeOnly(trimmed);
  if (code.includes('$' + '$') || /\$[a-z_][a-z_0-9]*\$/i.test(code)) {
    throw new Error('Dollar-quoted SQL is not supported in testcase write tools');
  }
  if ((code.match(/;/g) || []).length > 1 || /;\s*\S/.test(code)) {
    throw new Error('Only one SQL statement is allowed');
  }
  const verb = code.match(/^\s*(INSERT|UPDATE|DELETE)\b/i)?.[1]?.toUpperCase() as WriteVerb | undefined;
  if (!verb) throw new Error('Only INSERT, UPDATE, DELETE are supported; DDL, WITH, DO and TRUNCATE are blocked');

  if (verb !== 'INSERT') {
    // Count parentheses to ensure the WHERE belongs to the outer UPDATE/DELETE,
    // not to a subquery in the SET or FROM clause.
    let depth = 0;
    let where = false;
    const tokens = code.match(/\(|\)|[a-zA-Z_][a-zA-Z0-9_]*|[^\s]/g) || [];
    for (const token of tokens) {
      if (token === '(') depth++;
      else if (token === ')') { depth--; if (depth < 0) throw new Error('Unbalanced SQL parentheses'); }
      else if (depth === 0 && token.toUpperCase() === 'WHERE') where = true;
    }
    if (depth !== 0) throw new Error('Unbalanced SQL parentheses');
    if (!where) throw new Error(`${verb} requires a top-level WHERE clause`);
  }

  // Return the original SQL (not stripped code) without a final semicolon.
  return { sql: trimmed.replace(/;\s*$/, ''), verb };
}
