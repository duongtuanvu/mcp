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
      consentConfirmed:false,
      nextAction:'Call desktop__Observe with screenshot and UI tree. If the real Chrome "Allow remote debugging?" dialog is visible, verify Chrome window identity and use desktop__Act on its Allow button. Then retry this browser tool with the same arguments. If no dialog is visible, check Chrome state rather than clicking anything.',
      notice:'The original browser action has NOT opened or navigated a target tab. A single CDP attach is still pending in the GUI Agent.',
    };
  }finally{
    clearTimeout(timer);
  }
}
