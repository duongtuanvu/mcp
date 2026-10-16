import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {RemoteOverlay} from '../overlay.mjs';

const CHILD=path.join(path.dirname(fileURLToPath(import.meta.url)),'overlay-child.mjs');

test('overlay reports ready and closes without a stop event',async()=>{
  const stops=[];
  const overlay=new RemoteOverlay({command:process.execPath,script:CHILD,onStop:reason=>stops.push(reason)});
  await overlay.start();
  assert.equal(overlay.active,true);
  overlay.close();
  assert.equal(overlay.active,false);
  await new Promise(resolve=>setTimeout(resolve,60));
  assert.deepEqual(stops,[]);
  await overlay.start();
  assert.equal(overlay.active,true);
  overlay.close();
});

test('overlay Stop event reaches the controller',async()=>{
  const old=process.env.MCP_OVERLAY_TEST_STOP;
  process.env.MCP_OVERLAY_TEST_STOP='1';
  const stops=[];
  const overlay=new RemoteOverlay({command:process.execPath,script:CHILD,onStop:reason=>{
    stops.push(reason);
    overlay.close();
  }});
  try{
    await overlay.start();
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Stop event missing')),1000);
      const check=()=>{if(stops.length){clearTimeout(timer);resolve();}else setTimeout(check,10);};
      check();
    });
    assert.deepEqual(stops,['Stopped from PC overlay']);
  }finally{
    overlay.close();
    if(old===undefined)delete process.env.MCP_OVERLAY_TEST_STOP;
    else process.env.MCP_OVERLAY_TEST_STOP=old;
  }
});
