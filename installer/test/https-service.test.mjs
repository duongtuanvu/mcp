import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
const BASE=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
async function freePort(){const srv=createServer();await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));const port=srv.address().port;await new Promise(resolve=>srv.close(resolve));return port;}
function invoke(root,command,env){return execFileSync(process.execPath,['installer/service.mjs',command],{cwd:root,env:{...process.env,...env},timeout:20000,encoding:'utf8'});}
test('One start/stop controls Gateway and optional HTTPS ngrok process (mock binary)',{skip:process.platform==='win32'},async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-v14-service-'));
 const root=path.join(temp,'mcp'),port=await freePort(),token=path.join(temp,'gateway-token');
 let env;
 try{
  await fs.cp(BASE,root,{recursive:true,filter:src=>!/node_modules|gateway-audit\.jsonl|tunnel\.pid\.json/.test(src)});
  const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
  const config=path.join(temp,'children.json');
  await fs.writeFile(config,JSON.stringify({local:{command:process.execPath,args:[fake,'local']}}));
  env={MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),MCP_GATEWAY_TOKEN_FILE:token,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config};
  const program=path.join(temp,'fake-ngrok');
  await fs.writeFile(program,'#!/usr/bin/env node\nif(process.argv.includes("version")){console.log("fake-ngrok");process.exit(0)}setInterval(()=>{},1000);\n');
  await fs.chmod(program,0o755);
  await fs.mkdir(path.join(root,'https-tunnel','secrets'),{recursive:true});
  await fs.writeFile(path.join(root,'https-tunnel','settings.json'),JSON.stringify({active:'ngrok',providers:{ngrok:{hostname:'mcp.ngrok.app',binary:program}}}));
  await fs.writeFile(path.join(root,'https-tunnel','secrets','ngrok.token'),'fake-ngrok-credential-123456789\n');
  assert.match(invoke(root,'start',env),/HTTPS tunnel running/);
  assert.match(invoke(root,'status',env),/Running ngrok/);
  assert.match(invoke(root,'stop',env),/HTTPS tunnel stopped/);
  assert.match(invoke(root,'status',env),/HTTPS\] Not running/);
 }finally{if(env)try{invoke(root,'stop',env);}catch{}await fs.rm(temp,{recursive:true,force:true});}
});
