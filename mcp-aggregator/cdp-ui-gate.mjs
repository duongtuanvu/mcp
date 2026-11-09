import {checkPersonalCdpReady} from './cdp-consent-flow.mjs';

// Called only when a personal CDP connection needs to be established.
// CDP attachment starts first; only then can Chrome display its native prompt.
// No desktop screenshot/UI tree, taskbar focus, or automatic click is performed.
export async function checkNativeBrowserConsent({
  browser, probe, connect=checkPersonalCdpReady, graceMs=4500,
}) {
  let pending=null, attachError=null;
  try { pending=await connect(browser,graceMs); }
  catch(error){ attachError=String(error?.message||error).slice(0,200); }
  if(!pending&&!attachError)return {kind:'ready'};
  const native=await probe();
  if(native?.status==='verified'&&Number.isSafeInteger(native.pid)&&native.pid>0&&
     Number.isSafeInteger(native.hwnd)&&native.hwnd>0&&
     Array.isArray(native.loc)&&native.loc.length===2&&native.loc.every(Number.isSafeInteger)){
    return {kind:'allow',native};
  }
  // A consent dialog may disappear during the read-only UIA scan. Re-check
  // the existing attachment once, but never claim success solely from no popup.
  try {
    if(!(await connect(browser,500)))return {kind:'ready'};
  } catch(error){ attachError=String(error?.message||error).slice(0,200); }
  return {
    kind:'blocked',
    status:'CDP_ATTACH_BLOCKED',
    uiaStatus:String(native?.status||'native_probe_unavailable').slice(0,100),
    ...(attachError?{attachError}:{}),
  };
}
