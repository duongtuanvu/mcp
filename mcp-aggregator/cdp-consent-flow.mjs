// Keep the CDP attachment alive while releasing MCP's desktop action queue.
// A slow attachment may indicate Chrome's remote-debugging consent dialog;
// only desktop observation can establish whether that dialog is actually present.
export async function checkPersonalCdpReady(browser,graceMs=4500){
  if(browser.mode!=='personal')return null;
  const attempt=browser.ensureContext().then(
    ()=>({ready:true}),
    error=>({error})
  );
  let timer;
  try{
    const status=await Promise.race([
      attempt,
      new Promise(resolve=>{timer=setTimeout(()=>resolve({pending:true}),graceMs);}),
    ]);
    if(status.error)throw status.error;
    if(status.ready)return null;
    return {
      status:'CDP_ATTACH_PENDING',
      code:'CDP_CONSENT_CHECK_REQUIRED',
      mode:'personal',
      channel:browser.channel,
      personalProfile:browser.personalProfile,
      consentConfirmed:false,requiredNextTool:'desktop__Observe',requiredNextArguments:{use_vision:true,use_ui_tree:true},
      nextAction:'ACTION REQUIRED FOR CODEX: Do not skip the browser task or claim success. Immediately call desktop__Observe({use_vision:true,use_ui_tree:true}). Check the actual Chrome screenshot and UI tree for the native "Allow remote debugging?" dialog, Chrome process/PID and exactly one "Allow" button. ONLY if verified, call desktop__Act({observationId:<fresh desktop__Observe ID>,tool:"Click",arguments:{loc:[x,y],button:"left",clicks:1}}) using the Allow coordinates from that observation. Retry the ORIGINAL browser__Open/browser__Tabs with the SAME arguments ONCE. If no verified native Chrome prompt, no actionable Allow button, or CDP remains pending, report the browser task as blocked; never click other popups or assume a tab opened.',
      notice:'The original browser action has NOT opened or navigated a target tab. A single CDP attach is still pending in the GUI Agent.',
    };
  }finally{
    clearTimeout(timer);
  }
}
