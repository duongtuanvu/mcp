import test from 'node:test';
import assert from 'node:assert/strict';
import {parseChromeConsentSnapshot,approveChromeConsentIfVisible} from './cdp-consent-approval.mjs';

const valid=`
Focused Window:
Name: Google Chrome
Process: chrome.exe
PID: 12345
HWND: 67890
Opened Windows:
one
UI Tree:
desktop
├── window "Chrome"
│   └── dialog "Allow remote debugging?"
│       ├── text "An external app wants full control over this Chrome session to debug it."
│       ├── button "Turn off in settings"
│       ├── (911,245) button "Allow" [action: click]
│       └── (981,245) button "Cancel" [action: click]
`;
test('valid Chrome native modal yields exactly one verified action',()=>{
  assert.deepEqual(parseChromeConsentSnapshot(valid),{
    status:'verified',pid:12345,hwnd:67890,loc:[911,245]
  });
});
test('reject changed browser, fake page, missing warning and ambiguous button',()=>{
  assert.equal(parseChromeConsentSnapshot(valid.replace('chrome.exe','notepad.exe')).status,'not_foreground_chrome');
  assert.equal(parseChromeConsentSnapshot(valid.replace('dialog "Allow remote debugging?"','document "Allow remote debugging?"')).status,'native_dialog_role_not_verified');
  assert.equal(parseChromeConsentSnapshot(valid.replace('Turn off in settings','Dismiss')).status,'consent_dialog_not_verified');
  assert.equal(parseChromeConsentSnapshot(valid.replace('(981,245) button "Cancel"','(981,245) button "Allow"')).status,'allow_button_not_unique');
});
test('double snapshot with same foreground before one click',async()=>{
  let snapshots=0,clicks=0;
  const desktop={
    ensureReady:async()=>{},
    request:async(method,params)=>{
      assert.equal(method,'tools/call');
      if(params.name==='Snapshot'){snapshots++;return {content:[{type:'text',text:valid}]};}
      assert.equal(params.name,'Click');clicks++;
      assert.deepEqual(params.arguments,{loc:[911,245],button:'left',clicks:1,expected_pid:12345,expected_hwnd:67890});
      return {content:[{type:'text',text:'clicked'}]};
    }
  };
  const r=await approveChromeConsentIfVisible({desktop,clickWithGuards:true,
    snapshotText:r=>r.content[0].text,
    foregroundFromSnapshot:()=>({pid:12345,hwnd:67890})});
  assert.equal(r.status,'consent_clicked');
  assert.equal(snapshots,2);
  assert.equal(clicks,1);
});
test('never click a stale or unrelated foreground',async()=>{
  let calls=0;
  const desktop={
    ensureReady:async()=>{},
    request:async()=>{calls++;return {content:[{type:'text',text:calls===1?valid:valid.replace('HWND: 67890','HWND: 99999')}]};}
  };
  const r=await approveChromeConsentIfVisible({desktop,
    snapshotText:r=>r.content[0].text,
    foregroundFromSnapshot:()=>({pid:12345,hwnd:67890})});
  assert.equal(r.status,'foreground_or_dialog_changed');
  assert.equal(calls,2);
});
