// Drives a fixed Python JSON plan in a private stdio subprocess.
// Never hands GUI authority to Python: each request invokes the existing
// foreground-bound MCP Observe/Act implementation inside the GUI aggregator.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

export async function runDesktopPythonPlan({plan,python,script,observe,act,guard,timeoutMs=65000}){
  if(!plan || typeof plan!=='object' || Array.isArray(plan))throw Error('DESKTOP_PLAN_INVALID');
  let encoded=JSON.stringify({plan});
  if(Buffer.byteLength(encoded,'utf8')>16384)throw Error('DESKTOP_PLAN_TOO_LARGE');
  if(!Array.isArray(plan.steps)||plan.steps.length<1||plan.steps.length>20 ||
     !plan.target||!Number.isSafeInteger(plan.target.pid)||!Number.isSafeInteger(plan.target.hwnd)||
     plan.target.pid<=0||plan.target.hwnd<=0)throw Error('DESKTOP_PLAN_INVALID');
  let requested=0,step=0,pendingObservation=null,done=false;
  return new Promise((resolve,reject)=>{
    const child=spawn(python,['-u',script],{windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']});
    let queue=Promise.resolve();
    const timer=setTimeout(()=>settle(reject,Error('DESKTOP_PLAN_TIMEOUT')),timeoutMs);
    timer.unref?.();
    function settle(cb,value){
      if(done)return;
      done=true;clearTimeout(timer);
      try{child.kill('SIGKILL');}catch{}
      cb(value);
    }
    function respond(payload){
      if(!done&&!child.stdin.destroyed)
        child.stdin.write(JSON.stringify(payload)+'\n');
    }
    async function handle(line){
      if(done)return;
      if(Buffer.byteLength(line,'utf8')>18000)throw Error('DESKTOP_PLAN_PROTOCOL_OVERSIZE');
      const packet=JSON.parse(line);
      if(!packet||typeof packet!=='object')throw Error('DESKTOP_PLAN_PROTOCOL_INVALID');
      if(packet.kind==='result'){
        const report=packet.report;
        if(!report || !['completed','stopped','rejected'].includes(report.status))
          throw Error('DESKTOP_PLAN_RESULT_INVALID');
        if(report.status==='completed'&&(step!==plan.steps.length||report.completed?.length!==step))
          throw Error('DESKTOP_PLAN_RESULT_MISMATCH');
        guard();
        settle(resolve,report);
        return;
      }
      if(packet.kind!=='request'||++requested>41)
        throw Error('DESKTOP_PLAN_PROTOCOL_INVALID');
      try{
        guard();
        let value;
        if(packet.op==='observe'){
          if(pendingObservation)throw Error('DESKTOP_PLAN_OBSERVATION_PENDING');
          value=await observe();
          pendingObservation=value.observationId;
        }else if(packet.op==='act'){
          if(!pendingObservation||packet.observationId!==pendingObservation)
            throw Error('DESKTOP_PLAN_OBSERVATION_MISMATCH');
          const expected=plan.steps[step];
          if(!expected||expected.tool!==packet.tool||
             JSON.stringify(expected.arguments)!==JSON.stringify(packet.arguments))
            throw Error('DESKTOP_PLAN_ACTION_MISMATCH');
          pendingObservation=null;
          step+=1;
          value=await act({observationId:packet.observationId,tool:packet.tool,
            arguments:packet.arguments,includeScreenshot:false});
        }else throw Error('DESKTOP_PLAN_OPERATION_DENIED');
        guard();
        respond({ok:true,value});
      }catch(err){respond({ok:false,error:String(err?.message||err).slice(0,250)});}
    }
    const output=createInterface({input:child.stdout,crlfDelay:Infinity});
    output.on('line',line=>{queue=queue.then(()=>handle(line)).catch(error=>settle(reject,error));});
    child.on('error',error=>settle(reject,Error('DESKTOP_PLAN_LAUNCH_FAILED: '+error.message)));
    child.on('close',code=>{void queue.then(()=>{
      if(!done)settle(reject,Error('DESKTOP_PLAN_WORKER_EXIT: '+code));
    });});
    respond({plan});
  });
}
