import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { listConnections, queryMetadata, runReadOnlyQuery, testConnection, previewTestcaseWrite, executeTestcaseWrite } from '../db.js';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE_PREVIEW = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } as const;
const WRITE_COMMIT = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } as const;
function json(value: unknown) {
  const text = JSON.stringify(value, null, 2);
  return { content: [{ type: 'text' as const, text }] };
}
function fail(error: unknown) {
  return { content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }], isError: true };
}
const dbInput = z.object({ database: z.string().optional().describe('Configured PostgreSQL database alias. Omit to use DEFAULT_DATABASE.') });
const schemaInput = dbInput.extend({ schema: z.string().optional().describe('Schema (default: public)') });
const tableInput = schemaInput.extend({ table: z.string().min(1) });
const queryInput = dbInput.extend({
  sql: z.string().min(1),
  params: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).default([]),
});

async function listSchemas(database?: string) {
  return queryMetadata(database, `SELECT schema_name FROM information_schema.schemata
    WHERE schema_name NOT IN ('pg_catalog','information_schema') AND schema_name NOT LIKE 'pg_toast%' AND schema_name NOT LIKE 'pg_temp_%'
    ORDER BY schema_name`);
}
async function listTables(database: string | undefined, schema: string) {
  return queryMetadata(database, `SELECT table_schema,table_name,table_type FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name`, [schema]);
}
async function describeTable(database: string | undefined, schema: string, table: string) {
  const columns = await queryMetadata(database,
    `SELECT ordinal_position,column_name,data_type,udt_name,is_nullable,column_default FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`, [schema, table]);
  const constraints = await queryMetadata(database,
    `SELECT tc.constraint_name,tc.constraint_type,kcu.column_name FROM information_schema.table_constraints tc
     LEFT JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.table_schema=kcu.table_schema
       AND tc.table_name=kcu.table_name WHERE tc.table_schema=$1 AND tc.table_name=$2
     ORDER BY tc.constraint_type,tc.constraint_name,kcu.ordinal_position`, [schema, table]);
  const indexes = await queryMetadata(database,
    `SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=$1 AND tablename=$2 ORDER BY indexname`, [schema, table]);
  return { columns, constraints, indexes };
}

export function registerPostgresTools(server: McpServer): void {
  server.registerTool('db_list_connections', { title: 'List PostgreSQL connections',
    description: 'List configured PostgreSQL aliases (without credentials).', annotations: READ_ONLY },
    async () => { try { return json(await listConnections()); } catch (error) { return fail(error); } });
  server.registerTool('db_test_connection', { title: 'Test PostgreSQL connection',
    description: 'Test a named PostgreSQL connection without exposing credentials.', annotations: READ_ONLY, inputSchema: dbInput },
    async ({ database }) => { try { return json(await testConnection(database)); } catch (error) { return fail(error); } });
  server.registerTool('db_list_schemas', { title: 'List PostgreSQL schemas',
    description: 'List schemas for a configured PostgreSQL connection.', annotations: READ_ONLY, inputSchema: dbInput },
    async ({ database }) => { try { return json(await listSchemas(database)); } catch (error) { return fail(error); } });
  server.registerTool('db_list_tables', { title: 'List PostgreSQL tables',
    description: 'List tables and views in a schema (default: public).', annotations: READ_ONLY, inputSchema: schemaInput },
    async ({ database, schema }) => { try { return json(await listTables(database, schema || 'public')); } catch (error) { return fail(error); } });
  server.registerTool('db_describe_table', { title: 'Describe PostgreSQL table',
    description: 'Show columns, constraints and indexes of a PostgreSQL table.', annotations: READ_ONLY, inputSchema: tableInput },
    async ({ database, schema, table }) => { try { return json(await describeTable(database, schema || 'public', table)); } catch (error) { return fail(error); } });
  server.registerTool('db_query', { title: 'Read-only PostgreSQL query',
    description: 'Run a read-only PostgreSQL query; MCP does not impose a row count limit.',
    annotations: READ_ONLY, inputSchema: queryInput },
    async ({ database, sql, params }) => { try { return json(await runReadOnlyQuery(sql, params, database)); } catch (error) { return fail(error); } });

  {
    server.registerTool('db_write_preview', { title: 'Preview PostgreSQL testcase DML (ROLLBACK)',
      description: `PREVIEW ONLY: execute one INSERT/UPDATE/DELETE in a transaction and ROLLBACK. Any connection alias in databases.json is accepted with no MCP affected-row count cap. UPDATE/DELETE require a WHERE. PostgreSQL sequences and external trigger effects might NOT roll back. Always check user's explicit intent to prepare testcase data. Preview does not authorize commit.`,
      annotations: WRITE_PREVIEW, inputSchema: queryInput },
      async ({ database, sql, params }) => {
        try { return json(await previewTestcaseWrite(sql, params, database)); }
        catch (error) { return fail(error); }
      });
    server.registerTool('db_write_execute', { title: 'Commit previewed PostgreSQL testcase DML',
      description: 'DESTRUCTIVE: commit exactly the DML previewed by db_write_preview using the one-time previewId and exact confirmation string. Ask the USER for explicit approval of database, SQL and affected row count BEFORE invoking this tool. Roll back if affected rows differ from preview. Never use this for migrations/production data.',
      annotations: WRITE_COMMIT,
      inputSchema: z.object({
        previewId: z.string().uuid().describe('One-time ID from db_write_preview'),
        confirmation: z.string().min(1).describe('Exact string from preview, e.g. APPLY eco3 2'),
      }) },
      async ({ previewId, confirmation }) => {
        try { return json(await executeTestcaseWrite(previewId, confirmation)); }
        catch (error) { return fail(error); }
      });
  }

  // Preserve the original tool names used by the v1 MCP integration.
  server.registerTool('postgres_list_schemas', { title: 'List PostgreSQL schemas', description: 'Legacy PG schema tool.',
    annotations: READ_ONLY, inputSchema: dbInput },
    async ({ database }) => { try { return json(await listSchemas(database)); } catch (e) { return fail(e); } });
  server.registerTool('postgres_list_tables', { title: 'List PostgreSQL tables', description: 'Legacy PG table tool.',
    annotations: READ_ONLY, inputSchema: schemaInput },
    async ({ database, schema }) => { try { return json(await listTables(database, schema || 'public')); } catch (e) { return fail(e); } });
  server.registerTool('postgres_describe_table', { title: 'Describe PostgreSQL table', description: 'Legacy PG table description tool.',
    annotations: READ_ONLY, inputSchema: tableInput },
    async ({ database, schema, table }) => { try { return json(await describeTable(database, schema || 'public', table)); } catch (e) { return fail(e); } });
  server.registerTool('postgres_query', { title: 'Query PostgreSQL (read-only)', description: 'Legacy PG SELECT tool.',
    annotations: READ_ONLY, inputSchema: queryInput },
    async ({ database, sql, params }) => { try { return json(await runReadOnlyQuery(sql, params, database)); } catch (e) { return fail(e); } });
}
