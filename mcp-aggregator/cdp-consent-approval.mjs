import {spawn} from 'node:child_process';

// Narrow, user-initiated Chrome CDP consent handler (not a generic dialog accepter).
// Verify a fresh Windows-MCP accessibility snapshot twice before any action.
const FOCUSED=/Focused Window:\s*\n([\s\S]*?)(?=\n\s*Opened Windows:|$)/i;
const BUTTON=/^\s*[│├└─ ]*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s+button\s+"Allow"(?=\s|$)/gmi;

export function parseChromeConsentSnapshot(text,channel='chrome'){
  if(channel!=='chrome')return {status:'unsupported_browser'};
  if(typeof text!=='string')return {status:'no_snapshot'};
  const focused=text.match(FOCUSED)?.[1]||'';
  if(!/\bProcess:\s*chrome\.exe\b/i.test(focused)||
     !/\bPID:\s*[1-9]\d*\b/.test(focused)||
     !/\bHWND:\s*[1-9]\d*\b/.test(focused))return {status:'not_foreground_chrome'};
  const tree=text.split(/\n\s*UI Tree:\s*\n/i)[1]||'';
  if(!tree)return {status:'no_accessibility_tree'};
  if(!/Allow remote debugging\?/i.test(tree)||
     !/An external app wants full control over this Chrome session/i.test(tree)||
     !/Turn off in settings/i.test(tree))return {status:'consent_dialog_not_verified'};
  // Require a native dialog role, not a webpage showing a lookalike button.
  if(!/\b(?:dialog|alertdialog)\s+"?Allow remote debugging\?/i.test(tree)){
    return {status:'native_dialog_role_not_verified'};
  }
  const allow=[...tree.matchAll(BUTTON)];
  if(allow.length!==1)return {status:'allow_button_not_unique'};
  const x=Number(allow[0][1]),y=Number(allow[0][2]);
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||
     x<0||y<0||x>20000||y>20000)return {status:'invalid_allow_coordinates'};
  return {
    status:'verified',
    pid:Number(focused.match(/\bPID:\s*(\d+)/)?.[1]),
    hwnd:Number(focused.match(/\bHWND:\s*(\d+)/)?.[1]),
    loc:[x,y]
  };
}
export async function approveChromeConsentIfVisible({
  desktop,channel='chrome',clickWithGuards=false,timeoutMs=20000,
  snapshotText,foregroundFromSnapshot
}){
  if(channel!=='chrome')return {status:'unsupported_browser'};
  if(!desktop)return {status:'desktop_worker_disabled'};
  try{
    await desktop.ensureReady();
    const capture=()=>desktop.request('tools/call',{
      name:'Snapshot',arguments:{use_vision:false,use_ui_tree:true}
    },timeoutMs);
    const first=await capture();
    if(first?.isError)return {status:'snapshot_failed'};
    const verified=parseChromeConsentSnapshot(snapshotText(first),channel);
    if(verified.status!=='verified')return {status:verified.status};
    const secondSnapshot=await capture();
    if(secondSnapshot?.isError)return {status:'pre_click_snapshot_failed'};
    const second=parseChromeConsentSnapshot(snapshotText(secondSnapshot),channel);
    if(second.status!=='verified'||second.hwnd!==verified.hwnd||
       second.pid!==verified.pid||second.loc.join(',')!==verified.loc.join(',')){
      return {status:'foreground_or_dialog_changed'};
    }
    const live=foregroundFromSnapshot(secondSnapshot);
    if(live.pid!==verified.pid||live.hwnd!==verified.hwnd){
      return {status:'foreground_identity_mismatch'};
    }
    const argumentsForClick={loc:verified.loc,button:'left',clicks:1};
    if(clickWithGuards){
      argumentsForClick.expected_pid=verified.pid;
      argumentsForClick.expected_hwnd=verified.hwnd;
    }
    const result=await desktop.request('tools/call',{
      name:'Click',arguments:argumentsForClick
    },timeoutMs);
    if(result?.isError)return {status:'click_rejected'};
    return {status:'consent_clicked'};
  }catch(error){
    return {status:'desktop_error',message:String(error?.message||error).slice(0,240)};
  }
}

// A narrow post-CDP cleanup. This invokes a separate native UIA helper which
// must verify the exact Chrome automation banner before touching its Close X.
// It can never press "Turn off in settings" or close browser tabs/windows.
export async function dismissChromeAutomationInfobarNative({
  executable,script,channel='chrome',timeoutMs=17000
}){
  if(channel!=='chrome')return {status:'unsupported_browser'};
  if(!executable||!script)return {status:'native_helper_unavailable'};
  return new Promise(resolve=>{
    let child,stdout='',done=false,timer;
    const finish=result=>{
      if(done)return;
      done=true;clearTimeout(timer);
      resolve(result);
    };
    try{
      child=spawn(executable,[script,'--dismiss'],{
        windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false
      });
    }catch{
      finish({status:'native_helper_spawn_failed'});return;
    }
    timer=setTimeout(()=>{
      try{child.kill('SIGKILL');}catch{}
      finish({status:'native_helper_timeout'});
    },timeoutMs);
    timer.unref?.();
    child.stdout.on('data',chunk=>{
      if(stdout.length<4096)stdout+=chunk.toString('utf8').slice(0,4096-stdout.length);
    });
    child.on('error',()=>finish({status:'native_helper_spawn_failed'}));
    child.on('exit',code=>{
      if(done)return;
      if(code!==0){finish({status:'native_helper_failed'});return;}
      try{
        const parsed=JSON.parse(stdout.trim());
        finish({status:typeof parsed?.status==='string'
          ?parsed.status:'native_helper_invalid_result'});
      }catch{finish({status:'native_helper_invalid_result'});}
    });
  });
}


// UIA native-dialog fallback for Chrome versions that temporarily report no
// foreground window while the remote-debugging consent modal is displayed.
// The Python helper independently verifies two snapshots of the SAME native
// Chrome pane and invokes only its exact Allow button. Never invokes generic
// prompts, never uses fixed coordinates, and only runs on user browser__Open.
export async function approveChromeConsentNative({
  executable,script,channel='chrome',mode='probe',expected=null,timeoutMs=16000
}){
  if(channel!=='chrome')return {status:'unsupported_browser'};
  if(!executable||!script)return {status:'native_helper_unavailable'};
  if(!['probe','approve'].includes(mode))return {status:'invalid_native_mode'};
  if(mode==='approve'&&(!expected||!Number.isSafeInteger(expected.pid)||
     !Number.isSafeInteger(expected.hwnd)||!Array.isArray(expected.loc)||
     expected.loc.length!==2||!expected.loc.every(Number.isSafeInteger))){
    return {status:'invalid_expected_chrome_identity'};
  }
  return new Promise(resolve=>{
    let child,stdout='',done=false,timer;
    const finish=result=>{
      if(done)return;
      done=true;clearTimeout(timer);
      resolve(result);
    };
    try{
      const argv=mode==='probe'?[script,'--probe']:[
        script,'--approve',String(expected.pid),String(expected.hwnd),
        String(expected.loc[0]),String(expected.loc[1])];
      child=spawn(executable,argv,{
        windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false
      });
    }catch(error){
      finish({status:'native_helper_spawn_failed'});return;
    }
    timer=setTimeout(()=>{
      try{child.kill('SIGKILL');}catch{}
      finish({status:'native_helper_timeout'});
    },timeoutMs);
    timer.unref?.();
    child.stdout.on('data',chunk=>{
      if(stdout.length<4096)stdout+=chunk.toString('utf8').slice(0,4096-stdout.length);
    });
    child.on('error',()=>finish({status:'native_helper_spawn_failed'}));
    child.on('exit',code=>{
      if(done)return;
      if(code!==0){finish({status:'native_helper_failed'});return;}
      try{
        const parsed=JSON.parse(stdout.trim());
        const status=parsed?.status;
        if(typeof status!=='string'){finish({status:'native_helper_invalid_result'});return;}
        const safe={status};
        if((status==='verified'||status==='consent_clicked')&&
           Number.isSafeInteger(parsed.pid)&&Number.isSafeInteger(parsed.hwnd)&&
           parsed.pid>0&&parsed.hwnd>0){
          safe.pid=parsed.pid;
          safe.hwnd=parsed.hwnd;
          if(status==='verified'&&Array.isArray(parsed.loc)&&parsed.loc.length===2&&
             parsed.loc.every(Number.isSafeInteger))safe.loc=parsed.loc;
        }
        finish(safe);
      }catch{finish({status:'native_helper_invalid_result'});}
    });
  });
}
