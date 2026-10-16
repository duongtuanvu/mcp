import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { executeFileWrite, previewFileWrite } from '../security/workspaceMutation.js';
const WRITES = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } as const;
function json(value: unknown) { return { content: [{type:'text' as const, text: JSON.stringify(value, null, 2)}] }; }
function fail(e: unknown) {return {isError: true, content:[{type:'text' as const,text: e instanceof Error ? e.message : String(e)}]};}
export function registerFileWriteTools(server: McpServer): void {
  server.registerTool('file_write_preview', {
    title:'Preview source file create / overwrite / replace',
    description:'Prepare a change to a text file at an accessible Windows path. Does not write. For replace, give oldText and newText; exact occurrence count is checked. Rejects protected credential paths and .git; no MCP file-size limit. Show preview to user and require explicit approval before execution.',
    annotations: WRITES,
    inputSchema: z.object({
      path: z.string().min(1).describe('Absolute Windows path, e.g. D:\\Projects\\repo\\src\\Main.java'),
      operation: z.enum(['create','overwrite','replace']),
      content: z.string().optional().describe('Entire new file content for create or overwrite'),
      oldText: z.string().optional().describe('Literal text to replace for replace operation'),
      newText: z.string().optional().describe('Replacement text'),
      expectedOccurrences: z.number().int().min(1).default(1),
    })
  }, async input => { try { return json(await previewFileWrite(input)); } catch (e) {return fail(e);} });
  server.registerTool('file_write_execute', {
    title:'Apply previewed source file change',
    description:'Writes a source file, exactly as previewed, only after the USER explicitly approves file path and change. One-time previewId, unchanged-file SHA check, and exact confirmation are mandatory.',
    annotations: WRITES,
    inputSchema: z.object({previewId: z.string().uuid(), confirmation: z.string().min(1)})
  }, async ({previewId, confirmation}) => {try{return json(await executeFileWrite(previewId, confirmation));}catch(e){return fail(e);}});
}
