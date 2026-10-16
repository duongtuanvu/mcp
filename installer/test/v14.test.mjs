import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {installClient,removeClient,clientConfig} from '../clients.mjs';
import {validHostname} from '../https.mjs';

async function inTemp(fn){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-v14-'));try{await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}}

test('Cursor and Claude JSON installer preserves unrelated MCP entries and backs up',async()=>inTemp(async dir=>{
  for(const name of ['cursor','claude']){
    const target=path.join(dir,name,'config.json');
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.writeFile(target,JSON.stringify({mcpServers:{github:{command:'github-mcp'}}}));
    await installClient(name,{force:true,target});
    const config=JSON.parse(await fs.readFile(target,'utf8'));
    assert.equal(config.mcpServers.github.command,'github-mcp');
    assert.equal(config.mcpServers['local-all-in-one'].args.at(-1),`--client=${name}`);
    await installClient(name,{force:true,target});
    assert.equal(Object.keys(JSON.parse(await fs.readFile(target,'utf8')).mcpServers).length,2);
    await removeClient(name,{target});
    const restored=JSON.parse(await fs.readFile(target,'utf8'));
    assert.ok(restored.mcpServers.github);
    assert.equal(restored.mcpServers['local-all-in-one'],undefined);
  }
}));
test('Codex preserves TOML unrelated tables on install and remove',async()=>inTemp(async dir=>{
  const target=path.join(dir,'config.toml');
  await fs.writeFile(target,'model = "gpt"\n\n[mcp_servers.other]\ncommand = "other"\n');
  await installClient('codex',{force:true,target});
  const installed=await fs.readFile(target,'utf8');
  assert.match(installed,/\[mcp_servers.other\]/);
  assert.match(installed,/\[mcp_servers.local_all_in_one\]/);
  await removeClient('codex',{target});
  const removed=await fs.readFile(target,'utf8');
  assert.match(removed,/model = "gpt"/);
  assert.doesNotMatch(removed,/local_all_in_one/);
}));
test('Reject invalid JSON rather than destroying existing config',async()=>inTemp(async dir=>{
  const target=path.join(dir,'broken.json');
  await fs.writeFile(target,'{ invalid');
  await assert.rejects(installClient('cursor',{force:true,target}),/Invalid JSON/);
  assert.equal(await fs.readFile(target,'utf8'),'{ invalid');
}));
test('Reject invalid external hostname while accepting valid public one',()=>{
  assert.equal(validHostname('MCP.Example.com'),'mcp.example.com');
  for(const value of ['localhost','127.0.0.1','http://mcp.example.com','bad name.com','-mcp.example.com','mcp..example.com'])assert.throws(()=>validHostname(value));
});
test('Client config paths resolve on Windows and Linux',()=>{
  assert.match(clientConfig('claude',{platform:'win32',home:'C:\\Users\\Some',appdata:'C:\\Users\\Some\\AppData\\Roaming'}),/Claude/);
  assert.match(clientConfig('cursor',{platform:'linux',home:'/home/a'}),/\.cursor/);
});
