import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { routeChatHistoryRequest } from '../src/chat-history-api.mjs';

test('provider preference persists per account; invalid values are rejected', async () => {
  const sql=fs.readFileSync(new URL('../migration-agent-providers.sql', import.meta.url),'utf8');
  const database=new DatabaseSync(':memory:'); database.exec(sql);
  const env={DB:{prepare(statement){
    const st=database.prepare(statement);
    return {bind:(...args)=>({
      first:async()=>st.get(...args)||null,
      run:async()=>({meta:{changes:Number(st.run(...args).changes)}}),
    })};
  }}};
  async function request(method, provider){
    const data=provider===undefined?undefined:JSON.stringify({provider});
    const req=new Request('https://localhost/api/ai/provider-settings',{method,
      headers:{'content-type':'application/json'},body:data});
    return routeChatHistoryRequest({request:req,env,path:'/api/ai/provider-settings',
      getSession:async()=>({id:'test-user'}),readBody:r=>r.json(),
      json:(body,status=200)=>new Response(JSON.stringify(body),{status}),now:()=>123});
  }
  const initial=await request('GET');assert.equal((await initial.json()).provider,'codex');
  const changed=await request('POST','claude');assert.equal(changed.status,200);
  assert.equal((await (await request('GET')).json()).provider,'claude');
  const invalid=await request('POST','unknown');assert.equal(invalid.status,400);
  assert.equal((await (await request('GET')).json()).provider,'claude');
});
