// Metadata snapshot of exactly what LinSuMi prepares before calling Codex SDK.
// This is NOT a reconstructed Responses API payload: internal Codex instructions,
// built-in tool schemas and previously compacted thread context are SDK-owned.
import fs from 'node:fs/promises';
import path from 'node:path';
import { listInstalledSkillPaths } from '../runtime/skill-installer.mjs';
import { defaultThreadOptions } from './codex-provider.mjs';

async function installedSkillMetadata(workspace, codexHome) {
  const files = await listInstalledSkillPaths(workspace, codexHome);
  const results = new Map();
  for (const file of files) {
    const name = path.basename(path.dirname(file));
    if (results.has(name)) continue;
    let description = '';
    try {
      const text = await fs.readFile(file, 'utf8');
      description = text.match(/^description:\s*(.+)$/m)?.[1]?.trim() || '';
    } catch { /* A removed skill should not prevent the Codex turn. */ }
    results.set(name, { name, description: description.slice(0, 190) });
  }
  return [...results.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function snapshotSdkInput({ job, context, prompt, resumeThreadId }) {
  if(job.aiRuntime==='pi')return {
    version:1,capturedAt:new Date().toISOString(),provider:job.aiProvider,runtime:'pi-sdk',
    model:job.model,resumeThreadId:resumeThreadId||null,
    promptKind:job.resumeRequested?'resume_instruction':'user_prompt',
    threadOptions:{model:job.model,workingDirectory:job.workspace},
    sdkConfig:{mcpServer:'linsumi_local',mcpEnabled:context.remoteToolsEnabled,sessionStorage:'local'},
    mcpToolMode:context.remoteToolsEnabled?'gateway_filtered':'disabled',
    installedSkills:[],sdkInternalInstructionsCaptured:false,sdkInternalToolSchemasCaptured:false,sdkThreadHistoryCaptured:false,
  };
  if (job.aiProvider === 'anthropic') return {
    version: 1, capturedAt: new Date().toISOString(), provider: 'anthropic',
    runtime: 'claude-agent-sdk', model: job.model, resumeThreadId: resumeThreadId || null,
    promptKind: job.resumeRequested ? 'resume_instruction' : 'user_prompt',
    threadOptions: { model: job.model, workingDirectory: job.workspace, permissionMode: 'default' },
    sdkConfig: { mcpServer: 'linsumi_local', mcpEnabled: context.remoteToolsEnabled,
      strictMcpConfig: true, persistSession: true },
    mcpToolMode: context.remoteToolsEnabled ? 'gateway_auto' : 'disabled',
    installedSkills: [], sdkInternalInstructionsCaptured: false,
    sdkInternalToolSchemasCaptured: false, sdkThreadHistoryCaptured: false,
  };
  const options = defaultThreadOptions(job.workspace, job.model ? { model: job.model } : {});
  const skills = await installedSkillMetadata(job.workspace, context.codexHome);
  // Keep this event below the Cloud Monitor 4 KB per-event sanitizer limit.
  const snapshot = {
    version: 1,
    capturedAt: new Date().toISOString(),
    promptKind: prompt === job.prompt ? 'user_prompt' : 'resume_instruction',
    resumeThreadId: resumeThreadId || null,
    model: options.model,
    threadOptions: {
      model: options.model,
      workingDirectory: options.workingDirectory,
      sandboxMode: options.sandboxMode,
      approvalPolicy: options.approvalPolicy,
      skipGitRepoCheck: options.skipGitRepoCheck,
      networkAccessEnabled: options.networkAccessEnabled,
      webSearchMode: options.webSearchMode,
    },
    sdkConfig: {
      approvalPolicy: 'never',
      mcpServer: 'linsumi_local',
      mcpEnabled: context.remoteToolsEnabled !== false,
      mcpDefaultToolsApprovalMode: 'approve',
    },
    mcpToolMode: context.remoteToolsEnabled !== false ? 'gateway_auto' : 'disabled',
    mcpToolListCaptured: false,
    installedSkills: skills,
    sdkInternalInstructionsCaptured: false,
    sdkInternalToolSchemasCaptured: false,
    sdkThreadHistoryCaptured: false,
  };
  // Do not accidentally overflow the cloud's JSON event sanitizer.
  if (JSON.stringify(snapshot).length > 3500) {
    snapshot.installedSkills = skills.map(({ name }) => ({ name }));
  }
  return snapshot;
}
