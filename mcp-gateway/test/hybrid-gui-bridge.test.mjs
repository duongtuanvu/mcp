import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {GuiBridge,isGuiTool} from '../gui-bridge.mjs';
const fixture=async fn=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'mcp-v2-gui-'));
 try{return await fn(path.join(dir,'session.json'));}
 finally{await rm(dir,{recursive:true,force:true});}
};
test('GUI absent: Core remains available and GUI tools list is empty',()=>fixture(async file=>{
 const bridge=new GuiBridge({stateFile:file});
 assert.deepEqual(await bridge.tools(),[]);
 await assert.rejects(bridge.call('desktop__Health',{}),/GUI_AGENT_OFFLINE/);
}));
test('GUI tools are dynamically filtered and dispatched to an authenticated loopback peer',()=>fixture(async file=>{
 const secret='a'.repeat(64),calls=[];
 await writeFile(file,JSON.stringify({pid:1234,port:40010,secret}));
 const bridge=new GuiBridge({stateFile:file,fetchFn:async(url,opt)=>{
  calls.push({url,method:opt.method,authorization:opt.headers.authorization,body:JSON.parse(opt.body)});
  return {status:200,json:async()=>url.endsWith('/tools')
    ?{tools:[{name:'folder_list'},{name:'desktop__Health'},{name:'browser__Tabs'},{name:'remote__Finish'}]}
    :{content:[{type:'text',text:'{}'}],isError:false}};
 }});
 const names=(await bridge.tools()).map(x=>x.name);
 assert.deepEqual(names,['desktop__Health','browser__Tabs','remote__Finish']);
 assert.deepEqual(await bridge.call('desktop__Health',{}),{content:[{type:'text',text:'{}'}],isError:false});
 assert.equal(calls.length,2);
 assert.equal(calls[0].authorization,'Bearer '+secret);
 assert.equal(calls[1].url,'http://127.0.0.1:40010/call');
 await assert.rejects(bridge.call('file_delete',{}),/Refusing non-GUI/);
}));
test('Invalid GUI metadata is refused; callers cannot provide arbitrary hosts',()=>fixture(async file=>{
 await writeFile(file,JSON.stringify({pid:1,port:8390,secret:'short'}));
 const b=new GuiBridge({stateFile:file});
 assert.deepEqual(await b.tools(),[]);
 await assert.rejects(b.call('desktop__Health',{}),/invalid agent metadata/);
 assert.equal(isGuiTool('terminal_execute'),false);
 assert.equal(isGuiTool('browser__Open'),true);
}));
