import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { config } from '../config.js';
import { executeTerminalCommand, previewTerminalCommand } from '../security/terminalExecution.js';
const WRITES = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } as const;
function json(value: unknown) { return {content:[{type:'text' as const,text:JSON.stringify(value,null,2)}]}; }
function fail(e: unknown) {return {isError:true,content:[{type:'text' as const,text:e instanceof Error?e.message:String(e)}]};}
export function registerTerminalTools(server:McpServer):void {
  server.registerTool('terminal_preview', {
    title:'Preview shell command (Windows CMD/PowerShell or Linux Bash/Sh)',
    description:'Preview arbitrary local shell command. THIS IS UNSANDBOXED: it may access the entire OS account, including files outside SOURCE_ROOT. Does NOT run command. Ask user for explicit approval before execution.',
    annotations:WRITES,
    inputSchema:z.object({shell:z.enum(['cmd','powershell','pwsh','bash','sh']),cwd:z.string().min(1).describe('Absolute working directory on the current OS'),command:z.string().min(1)})
  },async input=>{try{return json(await previewTerminalCommand(input));}catch(e){return fail(e);}});
  server.registerTool('terminal_execute',{
    title:'Execute explicitly approved shell command',
    description:'DANGEROUS: execute exactly the shell command from terminal_preview using a one-time previewId and confirmation. ALWAYS ask user to approve the command and working directory; never assume approval from preview.',
    annotations:WRITES,
    inputSchema:z.object({previewId:z.string().uuid(),confirmation:z.string().min(1)})
  },async ({previewId,confirmation})=>{try{return json(await executeTerminalCommand(previewId,confirmation));}catch(e){return fail(e);}});
}
