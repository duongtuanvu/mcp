import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {
  DEFAULT_PORT,gatewayPort,configuredPort,selectGatewayPort,canListen
} from '../port-config.mjs';
const fixture=async fn=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'mcp-v2-port-test-'));
  try{await fn(path.join(dir,'gateway-port.json'));}finally{await rm(dir,{recursive:true,force:true});}
};
test('New V2 default Gateway port is 8386 and persists',()=>fixture(async file=>{
  assert.equal(DEFAULT_PORT,8386);
  assert.equal(gatewayPort({file,env:{}}),8386);
  const result=await selectGatewayPort({file,tunnelSettings:file+'.tunnel',start:8386,end:8389,probe:async p=>p===8386});
  assert.deepEqual(result,{port:8386,reused:false});
  assert.equal(configuredPort(file),8386);
  assert.equal(gatewayPort({file,env:{}}),8386);
}));
test('Busy default selects first free fallback and never silently changes again',()=>fixture(async file=>{
  const probed=[];
  const probe=async p=>{probed.push(p);return p===8388;};
  assert.deepEqual(await selectGatewayPort({file,tunnelSettings:file+'.tunnel',start:8386,end:8390,probe}),{port:8388,reused:false});
  assert.deepEqual(probed,[8386,8387,8388]);
  assert.deepEqual(await selectGatewayPort({file,tunnelSettings:file+'.tunnel',start:8386,end:8390,probe:async()=>{throw Error('Should not reselect');}}),{port:8388,reused:true});
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{port:8388,version:1});
}));
test('Invalid port configuration and test override are rejected',()=>fixture(async file=>{
  assert.throws(()=>gatewayPort({file,env:{MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:'68686'}}),/Invalid/);
  assert.equal(gatewayPort({file,env:{MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:'31877'}}),31877);
  assert.equal(gatewayPort({file,env:{MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:'65000'}}),65000);
  assert.equal(gatewayPort({file,env:{MCP_GATEWAY_PORT:'31876'}}),8386);
  await assert.rejects(selectGatewayPort({file,tunnelSettings:file+'.tunnel',start:8386,end:8387,probe:async()=>false}),/No free/);
}));
test('Existing Tunnel without saved port refuses dangerous automatic migration',()=>fixture(async file=>{
  await writeFile(file+'.tunnel','{}');
  await assert.rejects(selectGatewayPort({file,tunnelSettings:file+'.tunnel',probe:async()=>true}),/manual migration required/);
}));
test('A real TCP socket occupying a candidate makes it unavailable',async()=>{
  const blocker=net.createServer();
  await new Promise((resolve,reject)=>blocker.once('error',reject).listen({host:'127.0.0.1',port:0},resolve));
  try{
    const port=blocker.address().port;
    assert.equal(await canListen(port),false);
  }finally{await new Promise(r=>blocker.close(r));}
});
