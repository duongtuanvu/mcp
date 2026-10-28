// Explicit MockCodex acceptance mode: fixed operations in the job's own workspace.
// No model or external API is called. Production Codex never uses this executor.
import fs from 'node:fs/promises';
import path from 'node:path';
import { initializeMcpSession, gatewayPortForRoot, readGatewayToken } from '../spikes/lib/gateway.mjs';
import { callTool } from '../spikes/lib/mcp-direct.mjs';
import { resolveInstallationPaths, pythonExe } from '../runtime/paths.mjs';
const text=result=>result?.content?.find(c=>c.type==='text')?.text||'';
const quote=value=>"'"+value.replaceAll("'","''")+"'";

export function mockMcpSmokeExecutor(installRoot){
  return async({options})=>{
    const workspace=path.resolve(options.workingDirectory);
    const port=gatewayPortForRoot(installRoot),token=await readGatewayToken(installRoot);
    const session=await initializeMcpSession(port,token,'v4-staging-mockcodex');
    try{
      const target=path.join(workspace,'mock-mcp-acceptance.txt');
      const present=await fs.stat(target).then(()=>true).catch(()=>false);
      const preview=JSON.parse(text(await callTool(port,token,session,'file_write_preview',{path:target,operation:present?'overwrite':'create',content:'LINSUMI_CLOUD_MCP_VERIFIED\n'})));
      await callTool(port,token,session,'file_write_execute',{previewId:preview.previewId,confirmation:preview.confirmation});
      const read=await callTool(port,token,session,'read_source_file',{path:target});
      if(!text(read).includes('LINSUMI_CLOUD_MCP_VERIFIED'))throw Error('MOCK_MCP_READBACK_FAILED');
      const listing=await callTool(port,token,session,'folder_list',{path:workspace});
      if(!text(listing).includes('mock-mcp-acceptance.txt'))throw Error('MOCK_MCP_LIST_FAILED');
      const py=pythonExe(resolveInstallationPaths({installRoot}).dataRoot);
      const command=`& ${quote(py)} -c 'import openpyxl, pandas, docx; print(739201)'`;
      const terminal=JSON.parse(text(await callTool(port,token,session,'terminal_preview',{shell:'powershell',cwd:workspace,command})));
      const executed=JSON.parse(text(await callTool(port,token,session,'terminal_execute',{previewId:terminal.previewId,confirmation:terminal.confirmation})));
      if(executed.exitCode!==0||!String(executed.stdout).includes('739201'))throw Error('MOCK_MCP_LIBRARY_FAILED');
      return {marker:'LINSUMI_CLOUD_MCP_VERIFIED',mcpCalls:6,fileVerified:true,terminalVerified:true,libraryVerified:true};
    }finally{
      await fetch(`http://127.0.0.1:${port}/mcp`,{method:'DELETE',headers:{authorization:`Bearer ${token}`,'mcp-session-id':session},signal:AbortSignal.timeout(5000)}).catch(()=>{});
    }
  };
}
