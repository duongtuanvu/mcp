import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function openPort(){const srv=createServer();await new Promise(r=>srv.listen(0,'127.0.0.1',r));const p=srv.address().port;await new Promise(r=>srv.close(r));return p;}
const verifier='v'.repeat(52);
const challenge=createHash('sha256').update(verifier).digest('base64url');
test('Opt-in OAuth DCR/PKCE/refresh E2E and legacy static Bearer coexistence',async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mcp-oauth-flow-'));
  const port=await openPort(),issuer='https://mcp.example.com',resource=issuer+'/mcp';
  const tokenFile=path.join(temp,'legacy-token');
  const localToken='L'.repeat(43);
  await fs.writeFile(tokenFile,localToken+'\n');
  const childConfig=path.join(temp,'children.json');
  const fake=path.join(ROOT,'mcp-aggregator','test','fake-child.mjs');
  await fs.writeFile(childConfig,JSON.stringify({local:{command:process.execPath,args:[fake,'local']}}));
  const oauthDir=path.join(temp,'oauth');
  const env={...process.env,MCP_GATEWAY_TEST_MODE:'1',MCP_GATEWAY_TOKEN_FILE:tokenFile,
    MCP_GATEWAY_OAUTH_DIR:oauthDir,MCP_GATEWAY_PUBLIC_HOST:'mcp.example.com',
    MCP_GATEWAY_PORT:String(port),MCP_AGGREGATOR_TEST_MODE:'1',MCP_AGGREGATOR_TEST_CONFIG:childConfig};
  const cliOut=execFileSync(process.execPath,['mcp-gateway/cli.mjs','oauth:setup'],{cwd:ROOT,env,encoding:'utf8'});
  const password=cliOut.match(/OAUTH ADMIN PASSPHRASE: (\S+)/)?.[1];
  assert.ok(password);
  assert.equal((await fs.readFile(path.join(oauthDir,'oauth-config.json'),'utf8')).includes(password),false);
  let gateway,stderr='';
  async function req(p,{method='GET',headers={},body}={}){
    return new Promise((resolve,reject)=>{
      const r=http.request({hostname:'127.0.0.1',port,path:p,method,
        headers:{Host:'mcp.example.com',...(body?{'Content-Length':Buffer.byteLength(body)}:{}),...headers}},res=>{
          const chunks=[];res.on('data',data=>chunks.push(data));res.on('end',()=>resolve({
            status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')
          }));
        });
      r.on('error',reject);r.end(body);
    });
  }
  async function postForm(p,fields){
    return req(p,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams(fields).toString()});
  }
  async function postJson(p,data){
    return req(p,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data)});
  }
  function mcpHeaders(key){return {'Authorization':'Bearer '+key,'Accept':'application/json, text/event-stream','Content-Type':'application/json'};}
  function initialize(){return JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'oauth-test',version:'1'}}});}
  try{
    gateway=spawn(process.execPath,['mcp-gateway/server.mjs'],{cwd:ROOT,env,stdio:['ignore','ignore','pipe']});
    gateway.stderr.on('data',v=>stderr+=v.toString());
    let ready=false;
    for(let i=0;i<150;i++){try{const r=await req('/health');if(r.status===200){ready=true;break;}}catch{}await sleep(100);}
    assert.ok(ready,stderr);
    const denied=await req('/mcp',{method:'POST',headers:{...mcpHeaders('bad')},body:initialize()});
    assert.equal(denied.status,401);
    assert.match(denied.headers['www-authenticate'],/resource_metadata=/);
    const metadata=JSON.parse((await req('/.well-known/oauth-protected-resource/mcp')).body);
    assert.equal(metadata.resource,resource);
    assert.deepEqual(metadata.authorization_servers,[issuer]);
    const provider=JSON.parse((await req('/.well-known/oauth-authorization-server')).body);
    assert.deepEqual(provider.code_challenge_methods_supported,['S256']);
    assert.ok(provider.registration_endpoint);
    for(const origin of ['https://claude.ai','https://gemini.google.com','https://some-future-ai.example']){
      for(const [endpoint,method] of [
        ['/.well-known/oauth-authorization-server','GET'],
        ['/.well-known/oauth-protected-resource/mcp','GET'],
        ['/oauth/register','POST'],
        ['/oauth/token','POST']
      ]){
        const preflight=await req(endpoint,{method:'OPTIONS',headers:{
          Origin:origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':'content-type'
        }});
        assert.equal(preflight.status,204,origin+' '+endpoint+' preflight');
        assert.equal(preflight.headers['access-control-allow-origin'],'*');
        assert.match(preflight.headers['access-control-allow-methods'],new RegExp(method));
        assert.match(preflight.headers['access-control-allow-headers'],/Content-Type/);
        assert.equal(preflight.headers['access-control-allow-credentials'],undefined);
      }
      const crossOriginMetadata=await req('/.well-known/oauth-authorization-server',{headers:{Origin:origin}});
      assert.equal(crossOriginMetadata.status,200,origin+' metadata');
      assert.equal(crossOriginMetadata.headers['access-control-allow-origin'],'*');
    }
    const preexisting=await req('/mcp',{method:'POST',headers:mcpHeaders(localToken),body:initialize()});
    assert.equal(preexisting.status,200,'static Bearer remains operational');
    const callback='https://claude.ai/api/mcp/auth_callback';
    const reg=await req('/oauth/register',{method:'POST',
      headers:{Origin:'https://claude.ai','Content-Type':'application/json'},
      body:JSON.stringify({client_name:'Claude',redirect_uris:[callback],
        token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token']})
    });
    assert.equal(reg.headers['access-control-allow-origin'],'*');
    assert.equal(reg.status,201,reg.body);
    const clientId=JSON.parse(reg.body).client_id;
    assert.ok(clientId);
    const badRegistration=await postJson('/oauth/register',{redirect_uris:['http://example.com/cb']});
    assert.equal(badRegistration.status,400);
    const query=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,
      code_challenge:challenge,code_challenge_method:'S256',resource,scope:'mcp:tools',state:'csrf-state'});
    assert.equal((await req('/oauth/authorize?'+query.toString().replace(encodeURIComponent(resource),encodeURIComponent('https://other.example/mcp')))).status,400);
    const page=await req('/oauth/authorize?'+query);
    assert.equal(page.status,200,page.body);
    assert.match(page.body,/files, database, terminal/);
    // Chromium may enforce form-action CSP against the post-approval redirect chain.
    const consentCsp=page.headers['content-security-policy'];
    assert.match(consentCsp,/form-action https:\/\/mcp\.example\.com https:\/\/claude\.ai;/,
      'consent CSP must explicitly allow BOTH issuer and registered callback origin');
    assert.doesNotMatch(consentCsp,/form-action[^;]*\*/,
      'consent CSP must never allow wildcard callback origins');
    assert.doesNotMatch(consentCsp,/https:\/\/gemini\.google\.com/,
      'unregistered callback origin must not appear in consent CSP');
    const alternateCallback='https://future-ai.example/oauth/callback';
    const alternateClient=await postJson('/oauth/register',{
      client_name:'Future AI',redirect_uris:[alternateCallback],
      token_endpoint_auth_method:'none'
    });
    assert.equal(alternateClient.status,201,alternateClient.body);
    const alternateQuery=new URLSearchParams(query);
    alternateQuery.set('client_id',JSON.parse(alternateClient.body).client_id);
    alternateQuery.set('redirect_uri',alternateCallback);
    const alternatePage=await req('/oauth/authorize?'+alternateQuery);
    assert.equal(alternatePage.status,200,alternatePage.body);
    assert.match(alternatePage.headers['content-security-policy'],/form-action https:\/\/mcp\.example\.com https:\/\/future-ai\.example;/);
    assert.doesNotMatch(alternatePage.headers['content-security-policy'],/https:\/\/claude\.ai/,
      'each client only authorizes its own registered callback origin');
    // Cursor Web's callback is on www.cursor.com; sandboxed form posting must be
    // permitted to the issuer explicitly, not only by the CSP 'self' keyword.
    const cursorCallback='https://www.cursor.com/agents/mcp/oauth/callback';
    const cursorClient=await postJson('/oauth/register',{
      client_name:'Cursor Web',redirect_uris:[cursorCallback],token_endpoint_auth_method:'none'
    });
    assert.equal(cursorClient.status,201,cursorClient.body);
    const cursorQuery=new URLSearchParams(query);
    cursorQuery.set('client_id',JSON.parse(cursorClient.body).client_id);
    cursorQuery.set('redirect_uri',cursorCallback);
    const cursorPage=await req('/oauth/authorize?'+cursorQuery);
    assert.equal(cursorPage.status,200,cursorPage.body);
    const cursorCsp=cursorPage.headers['content-security-policy'];
    assert.match(cursorCsp,/form-action https:\/\/mcp\.example\.com https:\/\/www\.cursor\.com;/,
      'Cursor form-action CSP explicitly allows POST to Gateway and callback to Cursor');
    assert.doesNotMatch(cursorCsp,/form-action[^;]*'self'/,
      'avoid relying on self in opaque-origin browser contexts');
    assert.doesNotMatch(cursorCsp,/https:\/\/claude\.ai/,
      'Cursor consent CSP must not include another registered client callback');
    // Claude can navigate here from its site, potentially carrying a foreign Origin.
    // A navigation may display consent, but cannot approve or call MCP cross-origin.
    for(const externalOrigin of ['https://claude.ai','https://gemini.google.com','https://other-ai.example']){
      const fromExternal=await req('/oauth/authorize?'+query,{headers:{Origin:externalOrigin}});
      assert.equal(fromExternal.status,200,'generic OAuth GET navigation from '+externalOrigin);
      assert.match(fromExternal.body,/authorize client/);
      assert.equal(fromExternal.headers['access-control-allow-origin'],undefined,
        'OAuth login HTML must not be CORS readable');
      const direct=await req('/oauth/authorize',{headers:{Origin:externalOrigin}});
      assert.equal(direct.status,400,'missing OAuth parameters must be invalid_request, not Origin error');
      const crossOriginApproval=await req('/oauth/authorize',{
        method:'POST',headers:{Origin:externalOrigin,'Content-Type':'application/x-www-form-urlencoded'},
        body:'request_id=untrusted&approve=yes&passphrase=fake'
      });
      assert.equal(crossOriginApproval.status,403,'cross-origin approval blocked for '+externalOrigin);
      const crossOriginMcp=await req('/mcp',{
        method:'POST',headers:{...mcpHeaders(localToken),Origin:externalOrigin},body:initialize()
      });
      assert.equal(crossOriginMcp.status,403,'cross-origin MCP tool calls blocked for '+externalOrigin);
    }
    const requestId=page.body.match(/name="request_id" value="([^"]+)"/)?.[1];
    assert.ok(requestId);
    const originHeader={'Content-Type':'application/x-www-form-urlencoded','Origin':issuer};
    const opaqueOriginHeader={'Content-Type':'application/x-www-form-urlencoded','Origin':'null'};
    const invalidOpaque=await req('/oauth/authorize',{
      method:'POST',headers:opaqueOriginHeader,
      body:new URLSearchParams({request_id:'invalid',passphrase:'wrong',approve:'yes'}).toString()
    });
    assert.equal(invalidOpaque.status,400,'literal null Origin must still require valid request_id');
    const opaqueMcp=await req('/mcp',{
      method:'POST',headers:{...mcpHeaders(localToken),Origin:'null'},body:initialize()
    });
    assert.equal(opaqueMcp.status,403,'null Origin must not be accepted for MCP tools');
    const wrong=await req('/oauth/authorize',{method:'POST',headers:originHeader,body:new URLSearchParams({request_id:requestId,passphrase:'wrong',approve:'yes'}).toString()});
    assert.equal(wrong.status,200);
    assert.match(wrong.body,/Incorrect passphrase/);
    const confirm=await req('/oauth/authorize',{method:'POST',headers:opaqueOriginHeader,body:new URLSearchParams({request_id:requestId,passphrase:password,approve:'yes'}).toString()});
    assert.equal(confirm.status,303,'valid approval must redirect with See Other (GET callback)');
    await sleep(50);
    assert.match(stderr,/AUTH_REQUEST_CREATED pid=\d+ ref=[a-zA-Z0-9_-]{12}/);
    assert.match(stderr,/AUTH_REQUEST_POST pid=\d+ ref=[a-zA-Z0-9_-]{12} found=true/);
    assert.match(stderr,/AUTH_REQUEST_POST pid=\d+ ref=[a-zA-Z0-9_-]{12} found=false/);
    assert.match(stderr,/AUTH_REQUEST_APPROVED pid=\d+ ref=[a-zA-Z0-9_-]{12}/);
    assert.equal(stderr.includes(password),false,'OAuth diagnostics must not expose admin passphrase');
    const redirected=new URL(confirm.headers.location);
    assert.equal(redirected.origin,'https://claude.ai');
    assert.equal(redirected.searchParams.get('state'),'csrf-state');
    assert.equal(redirected.searchParams.get('iss'),issuer);
    const code=redirected.searchParams.get('code');
    assert.ok(code);
    const repeatedApproval=await req('/oauth/authorize',{
      method:'POST',headers:opaqueOriginHeader,
      body:new URLSearchParams({request_id:requestId,passphrase:password,approve:'yes'}).toString()
    });
    assert.equal(repeatedApproval.status,400,'already approved requests must not issue new codes');
    assert.match(repeatedApproval.body,/Authorization request expired/);
    const exchange={grant_type:'authorization_code',code,client_id:clientId,redirect_uri:callback,code_verifier:verifier,resource};
    const wrongAud=await postForm('/oauth/token',{...exchange,resource:'https://other.example/mcp'});
    assert.equal(wrongAud.status,400);
    const issued=await req('/oauth/token',{method:'POST',
      headers:{Origin:'https://gemini.google.com','Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams(exchange).toString()
    });
    assert.equal(issued.headers['access-control-allow-origin'],'*');
    assert.equal(issued.status,200,issued.body);
    const tokens=JSON.parse(issued.body);
    assert.equal(tokens.token_type,'Bearer');
    assert.ok(tokens.refresh_token&&tokens.access_token);
    assert.equal((await postForm('/oauth/token',exchange)).status,400,'auth code must be single-use');
    const jwtParts=tokens.access_token.split('.');
    const claims=JSON.parse(Buffer.from(jwtParts[1],'base64url').toString());
    assert.equal(claims.aud,resource);
    const oauthMcp=await req('/mcp',{method:'POST',headers:mcpHeaders(tokens.access_token),body:initialize()});
    assert.equal(oauthMcp.status,200,oauthMcp.body);
    // Browser MCP clients must complete an OPTIONS preflight before POSTing with OAuth.
    // No per-provider origin allowlist; require a valid OAuth JWT for actual cross-site calls.
    for(const externalOrigin of ['https://claude.ai','https://gemini.google.com','https://future-provider.example']){
      const preflight=await req('/mcp',{method:'OPTIONS',headers:{
        Origin:externalOrigin,'Access-Control-Request-Method':'POST',
        'Access-Control-Request-Headers':'authorization,content-type,mcp-protocol-version,mcp-session-id'
      }});
      assert.equal(preflight.status,204,externalOrigin+' MCP preflight');
      assert.equal(preflight.headers['access-control-allow-origin'],'*');
      assert.match(preflight.headers['access-control-allow-headers'],/Authorization/);
      assert.match(preflight.headers['access-control-expose-headers'],/Mcp-Session-Id/);
      assert.equal(preflight.headers['access-control-allow-credentials'],undefined);
      const unauthenticated=await req('/mcp',{method:'POST',headers:{
        Origin:externalOrigin,'Content-Type':'application/json','Accept':'application/json, text/event-stream'
      },body:initialize()});
      assert.equal(unauthenticated.status,401,'browser should be challenged for OAuth');
      assert.match(unauthenticated.headers['www-authenticate'],/resource_metadata/);
      const authorized=await req('/mcp',{method:'POST',
        headers:{...mcpHeaders(tokens.access_token),Origin:externalOrigin},body:initialize()});
      assert.equal(authorized.status,200,'valid OAuth can POST from '+externalOrigin);
      assert.equal(authorized.headers['access-control-allow-origin'],'*');
    }
    const wrongJwt=jwtParts.slice(0,2).join('.')+'.bogus';
    assert.equal((await req('/mcp',{method:'POST',headers:mcpHeaders(wrongJwt),body:initialize()})).status,401);
    const rotated=await postForm('/oauth/token',{grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:clientId,resource});
    assert.equal(rotated.status,200,rotated.body);
    assert.notEqual(JSON.parse(rotated.body).refresh_token,tokens.refresh_token);
    assert.equal((await postForm('/oauth/token',{grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:clientId,resource})).status,400,'refresh must be single-use');
    const invalidHost=await new Promise((resolve,reject)=>{
      const r=http.request({hostname:'127.0.0.1',port,path:'/.well-known/oauth-authorization-server',headers:{Host:'evil.example'}},s=>{
        s.resume();s.on('end',()=>resolve(s.statusCode));});r.on('error',reject);r.end();
    });
    assert.equal(invalidHost,403);
  }finally{
    gateway?.kill('SIGTERM');
    await sleep(180);
    await fs.rm(temp,{force:true,recursive:true});
  }
});
