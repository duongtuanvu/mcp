import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { executeWorkspaceManage, listManagedFolder, previewWorkspaceManage, type ManageOperation } from '../security/workspaceManage.js';

const PREVIEW = {readOnlyHint:true,destructiveHint:false,idempotentHint:false,openWorldHint:false} as const;
const READ = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false} as const;
const EXECUTE = {readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false} as const;
const ok = (value:unknown) => ({content:[{type:'text' as const,text:JSON.stringify(value,null,2)}]});
const fail = (error:unknown) => ({isError:true,content:[{type:'text' as const,text:error instanceof Error ? error.message : String(error)}]});
const relative = z.string().min(1).describe('Absolute Windows path, e.g. D:\\Projects\\repo\\testdata');

export function registerWorkspaceManageTools(server:McpServer):void {

  server.registerTool('folder_list',{
    title:'List a permitted folder',description:'List directory entries at any accessible absolute Windows path. Protected credential paths and junctions are hidden.',
    annotations:READ,inputSchema:z.object({path:relative,limit:z.number().int().min(1).optional()})
  },async({path,limit})=>{try{return ok(await listManagedFolder(path,limit));}catch(e){return fail(e);}});

  const onePath: {name:string;operation:ManageOperation;description:string}[] = [
    {name:'folder_create_preview',operation:'folder_create',description:'Preview creation of ONE new directory (its parent must already exist).'},
    {name:'folder_delete_preview',operation:'folder_delete',description:'Preview deletion of an EMPTY directory only. Recursive deletion is forbidden.'},
    {name:'file_delete_preview',operation:'file_delete',description:'Preview deleting one regular file at an accessible Windows path.'},
  ];
  for(const item of onePath){
    server.registerTool(item.name,{
      title:item.name,description:item.description+' Never changes the filesystem. Show the preview to the user and wait for explicit approval before workspace_manage_execute.',
      annotations:PREVIEW,inputSchema:z.object({path:relative})
    },async({path})=>{try{return ok(await previewWorkspaceManage({operation:item.operation,source:path}));}catch(e){return fail(e);}});
  }

  const twoPaths:{name:string;operation:ManageOperation;description:string}[]=[
    {name:'file_copy_preview',operation:'file_copy',description:'Preview copying a file without overwriting the destination.'},
    {name:'file_move_preview',operation:'file_move',description:'Preview moving or renaming a file without overwriting the destination.'},
    {name:'file_rename_preview',operation:'file_move',description:'Preview renaming a file (same rules as file_move).'},
    {name:'folder_copy_preview',operation:'folder_copy',description:'Preview copying a directory tree (no MCP size or depth limit; symlinks and protected credential paths are excluded).'},
    {name:'folder_move_preview',operation:'folder_move',description:'Preview moving or renaming a directory (cannot move drive root).'},
    {name:'folder_rename_preview',operation:'folder_move',description:'Preview renaming a directory (same rules as folder_move).'},
  ];
  for(const item of twoPaths){
    server.registerTool(item.name,{
      title:item.name,description:item.description+' Never changes the filesystem. Show the preview to the user and wait for explicit approval before workspace_manage_execute.',
      annotations:PREVIEW,inputSchema:z.object({source:relative,destination:relative})
    },async({source,destination})=>{try{return ok(await previewWorkspaceManage({operation:item.operation,source,destination}));}catch(e){return fail(e);}});
  }

  server.registerTool('workspace_manage_execute',{
    title:'Apply an approved file/folder operation',
    description:'Apply EXACTLY a previously previewed directory/file operation. Require EXPLICIT USER APPROVAL before invoking. One-time previewId and exact confirmation string. Does not establish OS sandboxing or independently authenticate user approval.',
    annotations:EXECUTE,inputSchema:z.object({previewId:z.string().uuid(),confirmation:z.string().min(1)})
  },async({previewId,confirmation})=>{try{return ok(await executeWorkspaceManage(previewId,confirmation));}catch(e){return fail(e);}});
}
