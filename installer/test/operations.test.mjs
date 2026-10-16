import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, cp, rm, chmod } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
function run(cwd, bin, argv, env={}) {
  const npmCli=path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
  const useNodeForNpm=process.platform==='win32'&&bin==='npm'&&existsSync(npmCli);
  return execFileSync(useNodeForNpm?process.execPath:bin,useNodeForNpm?[npmCli,...argv]:argv,{cwd,encoding:'utf8',timeout:18000,env:{...process.env,...env}});
}
async function freePort(){
  const s=createServer();await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const port=s.address().port;await new Promise(resolve=>s.close(resolve));return port;
}

test('npm run db:add/test/remove alias works without -- or --name (mock PG)', async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),'mcp-db-short-'));
  try {
    await mkdir(path.join(tmp,'scripts'),{recursive:true});
    await cp(path.join(base,'mcp-local','scripts','db-cli.mjs'),path.join(tmp,'scripts','db-cli.mjs'));
    await writeFile(path.join(tmp,'package.json'),JSON.stringify({type:'module',scripts:{'db:add':'node scripts/db-cli.mjs add','db:test':'node scripts/db-cli.mjs test','db:remove':'node scripts/db-cli.mjs remove','db:list':'node scripts/db-cli.mjs list'}}));
    await mkdir(path.join(tmp,'node_modules','pg'),{recursive:true});
    await writeFile(path.join(tmp,'node_modules','pg','package.json'),JSON.stringify({name:'pg',type:'module',exports:'./index.mjs'}));
    await writeFile(path.join(tmp,'node_modules','pg','index.mjs'),`export default {Client: class {async connect(){}async query(){return {rows:[{database:'testdb',username:'dev',ok:1}]}}async end(){}}};`);
    const url='postgresql://dev:secret@localhost:5432/testdb';
    assert.match(run(tmp,'npm',['run','db:add','vudt',url]),/\[OK\] vudt/);
    assert.match(run(tmp,'npm',['run','db:list']),/vudt: localhost:5432\/testdb/);
    assert.match(run(tmp,'npm',['run','db:test','vudt']),/\[PASS\] vudt/);
    assert.match(run(tmp,'npm',['run','db:remove','vudt']),/Removed alias/);
    assert.deepEqual(JSON.parse(await readFile(path.join(tmp,'databases.json'),'utf8')),{});
  } finally {await rm(tmp,{recursive:true,force:true});}
});

test('unified start/stop operates one Gateway and optional tunnel (isolated protocol fixtures)',{skip:process.platform==='win32' ? 'Unix fake executable fixture' : false},async()=>{
  const tmp=await mkdtemp(path.join(os.tmpdir(),'mcp-startstop-'));
  const root=path.join(tmp,'mcp');
  const port=await freePort();
  try {
    await cp(base,root,{recursive:true,filter:(src)=>!/node_modules|\/logs\/gateway-|\/tunnel\.pid\.json$/.test(src)});
    await mkdir(path.join(root,'tunnel-client','bin'),{recursive:true});
    const binary=path.join(root,'tunnel-client','bin','tunnel-client');
    await writeFile(binary,'#!/usr/bin/env node\nif(process.argv.includes("--version")){console.log("fake");process.exit(0)}setInterval(()=>{},1000);\n');
    await chmod(binary,0o755);
    await mkdir(path.join(root,'tunnel-client','secrets'),{recursive:true});
    await mkdir(path.join(root,'tunnel-client','profiles'),{recursive:true});
    await writeFile(path.join(root,'tunnel-client','secrets','runtime-api-key'),'a-test-key\n');
    await writeFile(path.join(root,'tunnel-client','profiles','local-source-db.yaml'),'# test-only profile\n');
    await writeFile(path.join(root,'tunnel-client','settings.json'),JSON.stringify({profile:'local-source-db',tunnelId:'tunnel_0123456789abcdef0123456789abcdef'}));
    const config=path.join(tmp,'children.json'), token=path.join(tmp,'gateway-token');
    const fake=path.join(root,'mcp-aggregator','test','fake-child.mjs');
    await writeFile(config,JSON.stringify({local:{command:process.execPath,args:[fake,'local']}}));
    const env={MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),MCP_GATEWAY_TOKEN_FILE:token,MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:config};
    assert.match(run(root,process.execPath,['installer/service.mjs','start'],env),/OpenAI tunnel started/);
    assert.match(run(root,process.execPath,['installer/service.mjs','status'],env),/Running/);
    assert.match(run(root,process.execPath,['installer/service.mjs','stop'],env),/All-in-One stopped/);
    assert.match(run(root,process.execPath,['installer/service.mjs','stop'],env),/already stopped|not running/i);
    await rm(path.join(root,'tunnel-client','settings.json'));
    assert.match(run(root,process.execPath,['installer/service.mjs','start'],env),/only the shared Gateway is started/);
    assert.match(run(root,process.execPath,['installer/service.mjs','stop'],env),/All-in-One stopped/);
  } finally {
    try {const env={MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_PORT:String(port),MCP_GATEWAY_TOKEN_FILE:path.join(tmp,'gateway-token')};run(root,process.execPath,['installer/service.mjs','stop'],env);}catch{}
    await rm(tmp,{recursive:true,force:true});
  }
});
