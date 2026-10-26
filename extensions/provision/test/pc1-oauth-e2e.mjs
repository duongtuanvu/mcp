// Real local OAuth → MCP smoke test for the separate V2 Gateway on PC1.
// Only loopback traffic. Reads the clone's OAuth passphrase but never prints it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomBytes, createHash} from 'node:crypto';

const root=path.resolve(import.meta.dirname,'../../..');
const hostname='pc-v2-localtest.linhsumi.io.vn';
const issuer='https://'+hostname,resource=issuer+'/mcp';
const base='http://127.0.0.1:31877';
const redirectUri='http://127.0.0.1:43219/callback';
async function request(route,options={}){
  // A Cloudflare Tunnel forwards the public hostname in the Host header.
  // Node fetch replaces Host with 127.0.0.1; use http.request to exercise public-host CORS.
  return new Promise((resolve,reject)=>{
    const req=http.request({
      hostname:'127.0.0.1',port:31877,path:route,method:options.method||'GET',
      headers:{Host:hostname,...options.headers}
    },res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('end',()=>{
        const body=Buffer.concat(chunks).toString('utf8');
        resolve({
          status:res.statusCode,
          headers:{get:name=>res.headers[name.toLowerCase()]||null},
          text:async()=>body,
          json:async()=>JSON.parse(body)
        });
      });
    });
    req.once('error',reject);
    req.setTimeout(10000,()=>req.destroy(new Error('Loopback HTTP timeout')));
    req.end(options.body??undefined);
  });
}
async function readJson(r,status,name){
  assert.equal(r.status,status,name+' HTTP');
  return await r.json();
}
const metadata=await readJson(await request('/.well-known/oauth-authorization-server'),200,'OAuth metadata');
assert.equal(metadata.issuer,issuer);
assert.ok(metadata.code_challenge_methods_supported.includes('S256'));
console.log('OAUTH_METADATA=PASS');

const reg=await readJson(await request('/oauth/register',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({redirect_uris:[redirectUri],client_name:'V2 PC1 OAuth smoke test'})
}),201,'DCR');
assert.ok(reg.client_id);
console.log('OAUTH_DCR=PASS');

const verifier=randomBytes(32).toString('base64url');
const challenge=createHash('sha256').update(verifier).digest('base64url');
const params=new URLSearchParams({
  response_type:'code',client_id:reg.client_id,redirect_uri:redirectUri,
  code_challenge:challenge,code_challenge_method:'S256',
  resource,scope:'mcp:tools',state:'smoke-test'
});
const approval=await request('/oauth/authorize?'+params.toString());
assert.equal(approval.status,200);
const html=await approval.text();
const requestId=html.match(/name="request_id" value="([^"]+)"/)?.[1];
assert.ok(requestId?.length>20);
console.log('OAUTH_LOGIN_PAGE=PASS');

const passphrase=fs.readFileSync(path.join(root,'extensions','secrets','oauth-passphrase'),'utf8').trim();
assert.ok(passphrase.length>30);
const form=new URLSearchParams({request_id:requestId,passphrase,approve:'yes'});
const approved=await request('/oauth/authorize',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',Origin:issuer},
  body:form.toString()
});
assert.equal(approved.status,303,'OAuth approval');
const callback=new URL(approved.headers.get('location'));
assert.equal(callback.origin,new URL(redirectUri).origin);
assert.equal(callback.searchParams.get('state'),'smoke-test');
const code=callback.searchParams.get('code');
assert.ok(code?.length>30);
console.log('OAUTH_APPROVAL=PASS');

const tokenArgs=new URLSearchParams({
  grant_type:'authorization_code',code,client_id:reg.client_id,
  code_verifier:verifier,redirect_uri:redirectUri,resource
});
const token=await readJson(await request('/oauth/token',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:tokenArgs.toString()
}),200,'PKCE token');
assert.ok(token.access_token?.length>60&&token.refresh_token?.length>30);
console.log('OAUTH_TOKEN_PKCE=PASS');

const initRequest={jsonrpc:'2.0',id:1,method:'initialize',
  params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'oauth-v2-smoke',version:'1.0'}}};
const authHeaders={
  'content-type':'application/json',Accept:'application/json, text/event-stream',
  Authorization:'Bearer '+token.access_token,Origin:'https://client.example.org'
};
const init=await request('/mcp',{method:'POST',headers:authHeaders,body:JSON.stringify(initRequest)});
assert.equal(init.status,200,'MCP OAuth initialize HTTP');
const session=init.headers.get('mcp-session-id');
assert.ok(session);
const initialized=await init.json();
assert.ok(initialized.result?.serverInfo);
console.log('MCP_OAUTH_INITIALIZE=PASS');

const list=await readJson(await request('/mcp',{method:'POST',
  headers:{...authHeaders,'mcp-session-id':session},
  body:JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})
}),200,'MCP tools/list');
assert.ok(Array.isArray(list.result?.tools)&&list.result.tools.length>=35);
console.log('MCP_OAUTH_TOOLS='+list.result.tools.length);

const status=await readJson(await request('/mcp',{method:'POST',
  headers:{...authHeaders,'mcp-session-id':session},
  body:JSON.stringify({jsonrpc:'2.0',id:3,method:'tools/call',
    params:{name:'gateway_status',arguments:{}}})
}),200,'MCP gateway_status');
assert.ok(Array.isArray(status.result?.content));
console.log('MCP_OAUTH_TOOL_CALL=PASS');

assert.ok(list.result.tools.some(x=>x.name==='folder_list'),'Expected real local folder_list tool');
const filesystemCall=await readJson(await request('/mcp',{method:'POST',
  headers:{...authHeaders,'mcp-session-id':session},
  body:JSON.stringify({jsonrpc:'2.0',id:4,method:'tools/call',
    params:{name:'folder_list',arguments:{path:root,limit:40}}})
}),200,'MCP real folder_list');
assert.ok(!filesystemCall.error,'Filesystem tool returned RPC error');
assert.ok(JSON.stringify(filesystemCall.result).includes('mcp-gateway'),'Filesystem tool did not read V2 project directory');
console.log('MCP_REAL_FILESYSTEM_READ=PASS');

const refreshForm=new URLSearchParams({
  grant_type:'refresh_token',refresh_token:token.refresh_token,
  client_id:reg.client_id,resource
});
const refreshed=await readJson(await request('/oauth/token',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:refreshForm.toString()
}),200,'OAuth refresh');
assert.ok(refreshed.access_token&&refreshed.refresh_token!==token.refresh_token);
const replay=await request('/oauth/token',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:refreshForm.toString()
});
assert.equal(replay.status,400,'refresh replay blocked');
console.log('OAUTH_REFRESH_ROTATION=PASS');

const dash=await fetch('http://127.0.0.1:18888/',{signal:AbortSignal.timeout(10000)});
assert.equal(dash.status,200);
const dashboardHtml=await dash.text();
const csrf=dashboardHtml.match(/name="dashboard-key" content="([^"]+)"/)?.[1];
assert.ok(csrf);
assert.ok(!dashboardHtml.includes(passphrase));
const revealed=await fetch('http://127.0.0.1:18888/api/reveal',{
 method:'POST',
 headers:{Origin:'http://localhost:18888','x-dashboard-key':csrf},
 signal:AbortSignal.timeout(10000)
});
assert.equal(revealed.status,200);
assert.ok((await revealed.json()).passphrase===passphrase);
console.log('DASHBOARD_REVEAL_AUTH=PASS');
console.log('V2_PC1_LOCAL_E2E=PASS');
