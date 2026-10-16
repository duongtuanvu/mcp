import { McpServer } from '@modelcontextprotocol/server';
import { config } from './config.js';
import { registerSourceTools } from './tools/sourceTools.js';
import { registerPostgresTools } from './tools/postgresTools.js';
import { registerGitTools } from './tools/gitTools.js';
import { registerFileWriteTools } from './tools/fileWriteTools.js';
import { registerTerminalTools } from './tools/terminalTools.js';
import { registerWorkspaceManageTools } from './tools/workspaceManageTools.js';

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: 'local-source-multi-postgres-git', version: '2.4.0' },
    { instructions: `General-purpose local Windows/Linux MCP. File/folder/source/Git/terminal tools accept absolute paths on all filesystem locations accessible to the operating-system account, without project allowlists. File and folder write tools require preview and explicit user approval before execute. SQL DML may target any alias in databases.json; write preview rolls back and execute commits only after explicit user approval. DDL/TRUNCATE are blocked. No MCP-specific timeout, file-size, result-row, or folder-depth caps are imposed; very large operations may exhaust memory or exceed host transport limits. Never touch production DB or destructive filesystem targets without explicit approval. Git write tools exposed: ${config.gitWriteEnabled}. Shell commands are NOT sandboxed and can bypass Git write policy, filesystem protections and other MCP guards: do not use terminal to perform Git mutations when Git write is disabled. Execution previews do not independently authenticate the human; host approvals are important. Never invent a user approval.` },
  );
  registerSourceTools(server);
  registerPostgresTools(server);
  registerGitTools(server);
  registerFileWriteTools(server);
  registerTerminalTools(server);
  registerWorkspaceManageTools(server);
  return server;
}
