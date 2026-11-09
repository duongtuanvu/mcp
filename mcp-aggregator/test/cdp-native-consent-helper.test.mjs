import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {approveChromeConsentNative} from '../cdp-consent-approval.mjs';

test('CDP native probe is read-only and approve is tied to the exact observed dialog',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'linsumi-native-consent-'));
  const script=path.join(dir,'native-helper.mjs');
  const marker=path.join(dir,'approved.txt');
  await writeFile(script,`import fs from 'node:fs';
const [mode,pid,hwnd,x,y]=process.argv.slice(2);
const result={status:'verified',pid:4321,hwnd:9876,loc:[911,245]};
if(mode==='--probe')process.stdout.write(JSON.stringify(result));
else if(mode==='--approve'){
  if(pid==='4321'&&hwnd==='9876'&&x==='911'&&y==='245'){
    fs.writeFileSync(${JSON.stringify(marker)},'clicked');
    process.stdout.write(JSON.stringify({status:'consent_clicked',pid:4321,hwnd:9876}));
  }else process.stdout.write(JSON.stringify({status:'dialog_changed_before_action'}));
}
else process.stdout.write(JSON.stringify({status:'invalid_arguments'}));`);
  try{
    const params={executable:process.execPath,script,channel:'chrome'};
    const probed=await approveChromeConsentNative({...params,mode:'probe'});
    assert.deepEqual(probed,{status:'verified',pid:4321,hwnd:9876,loc:[911,245]});
    await assert.rejects(()=>readFile(marker,'utf8'),{code:'ENOENT'},
      'read-only probe must not click');
    assert.equal((await approveChromeConsentNative({
      ...params,mode:'approve',expected:{pid:4321,hwnd:9876,loc:[1,2]}
    })).status,'dialog_changed_before_action');
    await assert.rejects(()=>readFile(marker,'utf8'),{code:'ENOENT'},
      'changed button coordinates must never click');
    const approved=await approveChromeConsentNative({
      ...params,mode:'approve',expected:{pid:4321,hwnd:9876,loc:[911,245]}
    });
    assert.equal(approved.status,'consent_clicked');
    assert.equal(approved.hwnd,9876);
    assert.equal(await readFile(marker,'utf8'),'clicked');
    assert.equal((await approveChromeConsentNative({...params,mode:'approve'})).status,
      'invalid_expected_chrome_identity');
    assert.equal((await approveChromeConsentNative({...params,channel:'msedge'})).status,
      'unsupported_browser');
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});
