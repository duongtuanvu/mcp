import {redactSecrets} from './sanitize.mjs';

// Reserved, standalone assistant-message line; unlike command traces this is
// explicitly user-facing work progress. Both wrappers must be on ONE line.
const LINE=/^\[\[LINSUMI_PROGRESS\]\](\{[^\r\n]{1,2200}\})$/;
const ID=/^[a-z][a-z0-9_-]{0,31}$/;
const MAX_STEPS=12;
function safeTitle(text){
  if(typeof text!=='string')return '';
  const cleaned=redactSecrets(text).replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
  if(cleaned.length<4||cleaned.length>110||/[\[\]{}<>]/.test(cleaned))return '';
  return cleaned;
}
export function parseWorkProgress(text){
  if(typeof text!=='string'||text.length>20000)return [];
  const result=[];
  for(const line of text.split(/\r?\n/)){
    if(result.length>=24)break;
    const match=LINE.exec(line.trim());
    if(!match)continue;
    try{
      const value=JSON.parse(match[1]);
      if(!value||typeof value!=='object'||Array.isArray(value))continue;
      if(value.kind==='plan'){
        if(!Array.isArray(value.steps)||value.steps.length<1||value.steps.length>MAX_STEPS)continue;
        const ids=new Set(),steps=[];
        for(const entry of value.steps){
          const id=entry?.id,title=safeTitle(entry?.title);
          if(typeof id!=='string'||!ID.test(id)||!title||ids.has(id)){steps.length=0;break;}
          ids.add(id);steps.push({id,title});
        }
        if(steps.length===value.steps.length)result.push({kind:'plan',steps});
      }else if((value.kind==='started'||value.kind==='completed')&&typeof value.id==='string'&&ID.test(value.id)){
        result.push({kind:value.kind,id:value.id});
      }
    }catch{}
  }
  return result;
}
export function stripWorkProgress(text){
  if(typeof text!=='string')return text;
  return text.split(/\r?\n/).filter(line=>!LINE.test(line.trim())).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function successfulToolEvent(event,runtime){
  const codex=runtime==='codex';
  if(event?.type!==(codex?'item.completed':'tool.completed'))return false;
  const item=event.item;
  if(!item||item.status!=='completed')return false;
  if(codex&&!['mcp_tool_call','command_execution','file_change'].includes(item.type))return false;
  const problem=JSON.stringify(item.error||item.result||'');
  return !/Unknown tool|CDP_ATTACH_PENDING|CDP_CONSENT_REQUIRED|CDP_CONSENT_UNRESOLVED/i.test(problem);
}
function workText(event,runtime){
  if(runtime==='codex')
    return event?.type==='item.completed'&&event.item?.type==='agent_message'?event.item.text:null;
  return event?.type==='assistant.message'?event.text:null;
}

export class WorkProgressTracker {
  constructor(){this.plan=new Map();this.steps=new Map();this.toolSuccesses=0;}
  async acceptSdkEvent(event,runtime,emit){
    if(successfulToolEvent(event,runtime))this.toolSuccesses++;
    const message=workText(event,runtime);
    if(typeof message!=='string')return;
    for(const cmd of parseWorkProgress(message)){
      if(cmd.kind==='plan'){
        for(const {id,title} of cmd.steps)this.plan.set(id,title);
        await emit('work.plan',{steps:cmd.steps});
      }else if(cmd.kind==='started'){
        if(!this.plan.has(cmd.id))continue; // no unplanned fabricated milestones
        if(this.steps.has(cmd.id))continue; // retries never reset the step
        this.steps.set(cmd.id,{startSuccessCount:this.toolSuccesses,completed:false});
        await emit('work.step',{id:cmd.id,status:'started',title:this.plan.get(cmd.id)});
      }else if(cmd.kind==='completed'){
        const step=this.steps.get(cmd.id);
        if(!step||step.completed||this.toolSuccesses<=step.startSuccessCount)continue;
        step.completed=true;
        await emit('work.step',{id:cmd.id,status:'completed',title:this.plan.get(cmd.id)});
      }
    }
  }
}
