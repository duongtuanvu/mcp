import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CDP_RECOVERY_TURNS, newCdpRecoveryState, recordCdpEvent, cdpRecoveryPrompt,
} from '../lib/cdp-recovery.mjs';

const target = 'https://reactplusjsc733.sharepoint.com/sites/P1_Serio_NewProject/';
const args = {url:target};
const expectedAction={observationId:'snapshot-123',tool:'Click',
  arguments:{loc:[911,245],button:'left',clicks:1}};
const mcp=(tool,result,argumentsValue={},status='completed')=>({
  type:'item.completed',item:{type:'mcp_tool_call',server:'linsumi_local',tool,
    arguments:argumentsValue,status,
    result:{content:[{type:'text',text:JSON.stringify(result)}]},
  },
});
const pending=mcp('browser__Open',{status:'CDP_ATTACH_PENDING'},args);
const observeVerified=mcp('desktop__Observe',
  {cdpConsentStatus:'verified',expectedAction}, {use_vision:true,use_ui_tree:true});
const observeMissing=mcp('desktop__Observe',{cdpConsentStatus:'consent_dialog_not_verified'});
const actVerified=mcp('desktop__Act',{actionCompleted:true},
  {observationId:'snapshot-123',tool:'Click',arguments:{loc:[911,245],button:'left',clicks:1}});
const openSucceeded=mcp('browser__Open',{tabId:'verified-tab',url:target,verifiedProfile:'Default'},args);

test('ordinary Codex turns never trigger CDP continuation',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.pending,null);
  assert.equal(state.hadPending,false);
});

test('browser pending requires verified Observe, matching Act and original browser retry',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,pending);
  assert.equal(state.stage,'observe');
  recordCdpEvent(state,openSucceeded);
  assert.ok(state.pending,'a browser retry cannot bypass verified consent');
  recordCdpEvent(state,observeVerified);
  assert.equal(state.stage,'act');
  assert.match(cdpRecoveryPrompt(state,1),/desktop__Act/);
  recordCdpEvent(state,mcp('desktop__Act',{actionCompleted:true},
    {observationId:'snapshot-123',tool:'Click',arguments:{loc:[1,1],button:'left',clicks:1}}));
  assert.equal(state.stage,'act','wrong Allow coordinates must not satisfy approval');
  recordCdpEvent(state,actVerified);
  assert.equal(state.stage,'retry_open');
  recordCdpEvent(state,mcp('desktop__Observe',{cdpConsentStatus:'consent_dialog_not_verified'}));
  assert.equal(state.stage,'retry_open','post-click observe must not lose recovery state');
  recordCdpEvent(state,mcp('browser__Open',{tabId:'other-tab',url:'https://example.com/'},{url:'https://example.com/'}));
  assert.ok(state.pending,'wrong target URL must not satisfy retry');
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.pending,null);
  assert.equal(state.recovered,true);
});

test('missing popup cannot authorize a click or falsely complete the browser',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,pending);
  recordCdpEvent(state,observeMissing);
  assert.equal(state.stage,'observe');
  assert.equal(state.blockedReason,'consent_dialog_not_verified');
  recordCdpEvent(state,actVerified);
  recordCdpEvent(state,openSucceeded);
  assert.ok(state.pending);
  assert.equal(state.recovered,false);
});

test('a second pending URL cannot silently replace the original SharePoint target',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,pending);
  recordCdpEvent(state,mcp('browser__Open',{status:'CDP_ATTACH_PENDING'},
    {url:'https://example.com/'}));
  assert.equal(state.pending.requestedUrl,target);
  assert.equal(state.blockedReason,'different_browser_target_pending');
});

test('Tabs pending also requires a real verified click and refreshed tabs list',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Tabs',{status:'CDP_ATTACH_PENDING'}));
  recordCdpEvent(state,observeVerified);
  recordCdpEvent(state,actVerified);
  recordCdpEvent(state,mcp('browser__Tabs',{tabs:[]}));
  assert.equal(state.pending,null);
  assert.equal(state.recovered,true);
});

test('remote Finish does not count as browser recovery',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,pending);
  recordCdpEvent(state,mcp('remote__Finish',{status:'CDP_CONSENT_UNRESOLVED'}));
  assert.ok(state.pending);
  assert.equal(state.stage,'observe');
  assert.equal(MAX_CDP_RECOVERY_TURNS,2);
});

test('nested structuredContent and stringified arguments are recognized',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,{type:'item.completed',item:{type:'mcp_tool_call',
    tool:'browser__Open',status:'completed',arguments:JSON.stringify(args),
    result:{structuredContent:{status:'CDP_ATTACH_PENDING'}}}});
  assert.ok(state.pending);
  recordCdpEvent(state,observeVerified);
  recordCdpEvent(state,{...actVerified,item:{...actVerified.item,
    arguments:JSON.stringify(actVerified.item.arguments)}});
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.recovered,true);
});


test('Chrome foreground denial follows Observe -> taskbar Click -> Observe -> Allow -> retry',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Open',
    {status:'CHROME_FOREGROUND_REQUIRED',requiredNextTool:'desktop__Observe'},args));
  assert.equal(state.stage,'focus_observe');
  assert.match(cdpRecoveryPrompt(state,1),/desktop__Observe/);
  recordCdpEvent(state,mcp('desktop__Observe',
    {status:'CHROME_FOREGROUND_REQUIRED',chromeForeground:false,observationId:'vscode-obs'}));
  assert.equal(state.stage,'focus_act');
  assert.match(cdpRecoveryPrompt(state,1),/taskbar/);
  recordCdpEvent(state,mcp('desktop__Act',
    {actionCompleted:true,chromeForeground:true},
    {tool:'Click',observationId:'vscode-obs',arguments:{loc:[460,1060],button:'left',clicks:1}}));
  assert.equal(state.stage,'focus_observe','must observe Chrome again after foreground Click');
  recordCdpEvent(state,observeVerified);
  assert.equal(state.stage,'act');
  recordCdpEvent(state,actVerified);
  assert.equal(state.stage,'retry_open');
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.pending,null);
  assert.equal(state.recovered,true);
});

test('connected CDP skips Allow even after foreground recovery',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Open',{status:'CHROME_FOREGROUND_REQUIRED'},args));
  recordCdpEvent(state,mcp('desktop__Observe',
    {status:'CHROME_FOREGROUND_REQUIRED',observationId:'vscode-obs'}));
  recordCdpEvent(state,mcp('desktop__Act',
    {actionCompleted:true,chromeForeground:true},
    {tool:'Click',observationId:'vscode-obs',arguments:{loc:[460,1060],button:'left',clicks:1}}));
  recordCdpEvent(state,mcp('desktop__Observe',
    {cdpConsentStatus:'already_connected',chromeForeground:true}));
  assert.equal(state.stage,'retry_open');
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.recovered,true);
});

test('clicking a wrong window cannot complete Chrome foreground recovery',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Open',{status:'CHROME_FOREGROUND_REQUIRED'},args));
  recordCdpEvent(state,mcp('desktop__Observe',{status:'CHROME_FOREGROUND_REQUIRED'}));
  recordCdpEvent(state,mcp('desktop__Act',
    {actionCompleted:true,chromeForeground:false},
    {tool:'Click',observationId:'vscode-obs',arguments:{loc:[460,1060],button:'left',clicks:1}}));
  assert.equal(state.stage,'focus_observe');
  assert.equal(state.blockedReason,'chrome_not_verified_foreground');
  recordCdpEvent(state,openSucceeded);
  assert.ok(state.pending,'browser completion must not bypass unfinished foreground recovery');
});


test('native CDP UIA expectedAction goes directly to desktop__Act without Snapshot',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Open',{
    status:'CDP_ALLOW_REQUIRED',code:'CDP_CONSENT_REQUIRED',
    expectedAction,observationSource:'native_chrome_uia',
  },args));
  assert.equal(state.stage,'act');
  assert.deepEqual(state.verifiedAction,expectedAction);
  assert.doesNotMatch(cdpRecoveryPrompt(state,1),/NEXT: call desktop__Observe/);
  recordCdpEvent(state,mcp('desktop__Act',{actionCompleted:true},
    {observationId:'snapshot-123',tool:'Click',arguments:{loc:[999,999],button:'left',clicks:1}}));
  assert.equal(state.stage,'act','wrong native Allow click does not clear consent');
  recordCdpEvent(state,actVerified);
  assert.equal(state.stage,'retry_open');
  recordCdpEvent(state,openSucceeded);
  assert.equal(state.pending,null);
  assert.equal(state.recovered,true);
});

test('blocked native UIA does not enter CDP recovery loop',()=>{
  const state=newCdpRecoveryState();
  recordCdpEvent(state,mcp('browser__Open',{
    status:'CDP_ATTACH_BLOCKED',uiaStatus:'no_unique_native_chrome_dialog',
  },args));
  assert.equal(state.pending,null);
  assert.equal(state.hadPending,false);
});

