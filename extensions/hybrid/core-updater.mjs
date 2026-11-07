// The existing LocalService Core owns signed updates on a protected Windows install.
// This controller has no Desktop/Browser/AI execution surface.
import path from 'node:path';
import { loadDeviceIdentity } from '../ai-runner-v4/client/agent-sign.mjs';
import { CloudJobTransport } from '../ai-runner-v4/client/cloud-transport.mjs';
import { UpdateAgent } from '../ai-runner-v4/client/update-agent.mjs';
import { buildHealthReport, readInstallVersion } from '../ai-runner-v4/client/health-report.mjs';
import { isProtectedWindowsInstall, readJson, serviceUpdateStatePath } from '../ai-runner-v4/lib/safe-files.mjs';

const SUPPORTED_CHANNELS=new Set(['stable','staging']);

export async function createCoreUpdater(installRoot,{
  platform=process.platform,
  env=process.env,
  transportFactory=null,
  agentFactory=null,
}={}){
  if(!isProtectedWindowsInstall(installRoot,platform,env))return null;
  const config=await readJson(path.join(installRoot,'runtime','v4-agent','config.json'));
  if(config?.enabled!==true||!/^https:\/\/[^\s/]+\/?$/.test(config.monitorUrl||''))
    return null;
  const channel=SUPPORTED_CHANNELS.has(config.updateChannel)?config.updateChannel:'stable';
  const stateFile=serviceUpdateStatePath(installRoot,{platform,env});
  const transport=transportFactory
    ?await transportFactory(config)
    :new CloudJobTransport({
      monitorBaseUrl:config.monitorUrl,
      identity:await loadDeviceIdentity(installRoot),
    });
  const updater=agentFactory
    ?agentFactory({installRoot,stateDir:path.dirname(stateFile),channel})
    :new UpdateAgent({
      installRoot,stateDir:path.dirname(stateFile),channel,
      // Cross-process maintenance gate blocks a running AI job.
      isJobActive:()=>false,
      // Only reports signed, observed updater state; never guesses progress.
      onState:async state=>{
        if(!transport.reportHealth)return;
        const report=await buildHealthReport({installRoot,updateState:state,supervisorHealthy:null});
        await transport.reportHealth(report);
      },
    });
  let inFlight=false, reportedCompletion=null;
  return {
    stateFile,
    async check(){
      if(inFlight)return false;
      inFlight=true;
      try{
        // Recover a partially applied, signed update before considering a new one.
        await updater.recover();
        const current=await readInstallVersion(installRoot);
        const previous=await updater.loadState();
        // The restarted Core can confirm successful installation. The Core
        // that committed the files must not prematurely release the Cloud gate.
        if(previous.status==='completed'&&previous.targetReleaseId&&
          previous.targetReleaseId===current.releaseId&&
          previous.targetVersion===current.version&&
          reportedCompletion!==previous.targetReleaseId&&transport.updateOutcome){
          reportedCompletion=previous.targetReleaseId;
          await transport.updateOutcome({
            releaseId:previous.targetReleaseId,status:'completed',
            currentVersion:current.version,lastErrorCode:null,
          }).catch(()=>{}); // Authenticated update-check also reconciles as fallback.
        }
        const manifest=await readJson(path.join(installRoot,
          'extensions','ai-runner-v4','skill-packs','manifest.json'));
        const result=await transport.updateCheck({
          channel,
          currentVersion:current.version,
          currentPackVersion:current.packVersion||manifest?.packVersion||'0.0.0',
        });
        if(!result?.updateAvailable)return false;
        // The Cloud API returns a manifest only after explicit owner approval.
        // A legacy Core cannot distinguish notification-only from approval:
        // server-side gating is mandatory for backward compatibility.
        const updated=await updater.maybeApplyFromCheck(transport,result);
        // Keep Cloud's job gate until the RESTARTED Core confirms the target
        // version. Never unlock as soon as the old Core finishes file writes.
        if(['needs_attention','rolled_back'].includes(updated?.status)&&transport.updateOutcome){
          const installed=await readInstallVersion(installRoot);
          await transport.updateOutcome({
            releaseId:result.manifest.releaseId,
            status:updated.status==='completed'?'completed':'failed',
            currentVersion:installed.version,
            lastErrorCode:updated.lastErrorCode||null,
          }).catch(()=>{});
        }
        return updated?.status==='completed';
      }catch(error){
        // A running user job holds the shared lock. Retry next cycle without
        // touching live code. Retain the last signed update state for recovery.
        if(error?.message==='MAINTENANCE_BUSY')return false;
        const state=await updater.loadState().catch(()=>null);
        if(['needs_attention','rolled_back'].includes(state?.status)&&state.manifest?.releaseId&&transport.updateOutcome){
          const installed=await readInstallVersion(installRoot).catch(()=>null);
          await transport.updateOutcome({
            releaseId:state.manifest.releaseId,status:'failed',
            currentVersion:installed?.version||'0.0.0',
            lastErrorCode:String(state.lastErrorCode||error?.message||'UPDATE_FAILED').slice(0,120),
          }).catch(()=>{});
        }
        throw error;
      }finally{inFlight=false;}
    },
  };
}
