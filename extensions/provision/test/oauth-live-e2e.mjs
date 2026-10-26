// Live OAuth E2E for the isolated V2 test Tunnel on PC1. Never prints OAuth secrets.
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const host='pc-f40a4d63fde54498a9d60262fa1ee9dd.linhsumi.io.vn';
const base='https://'+host;
const resource=base+'/mcp';
const redirect='http://127.0.0.1:41988/callback';
const passphrase=(await readFile(path.join(root,'extensions/secrets/oauth-passphrase'),'utf8')).trim();
assert.ok(passphrase.length>=32,'Missing test OAuth passphrase');
const register=await fetch(base+'/oauth/register',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({client_name:'V2-PC1-E2E',redirect_uris:[redirect],
    token_endpoint_auth_method:'none',
    grant_types:['authorization_code','refresh_token'],response_types:['code']})
});
assert.equal(register.status,201,'Client registration failed');
const {client_id:clientId}=await register.json();
assert.ok(clientId,'No client ID');
console.log('OAUTH_DCR_STATUS=201');
const verifier=randomBytes(32).toString('base64url');
const challenge=createHash('sha256').update(verifier).digest('base64url');
const authUrl=new URL(base+'/oauth/authorize');
for(const [k,v] of Object.entries({
  response_type:'code',client_id:clientId,redirect_uri:redirect,
  code_challenge:challenge,code_challenge_method:'S256',resource,state:'pc1-tunnel-e2e'
}))authUrl.searchParams.set(k,v);
const authorize=await fetch(authUrl,{redirect:'manual'});
assert.equal(authorize.status,200,'No OAuth approval page');
const html=await authorize.text();
const requestId=html.match(/name="request_id" value="([^"]+)"/)?.[1];
assert.ok(requestId,'Approval request ID missing');
console.log('OAUTH_AUTHORIZATION_PAGE_STATUS=200');
const approve=await fetch(base+'/oauth/authorize',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({request_id:requestId,approve:'yes',passphrase}),redirect:'manual'
});
assert.equal(approve.status,303,'OAuth approval failed');
const location=approve.headers.get('location');
const issuedCode=new URL(location).searchParams.get('code');
assert.ok(issuedCode,'Missing authorization code');
assert.equal(new URL(location).searchParams.get('state'),'pc1-tunnel-e2e');
console.log('OAUTH_APPROVAL_STATUS=303');
const exchange=await fetch(base+'/oauth/token',{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,
    redirect_uri:redirect,code:issuedCode,code_verifier:verifier,resource})
});
assert.equal(exchange.status,200,'OAuth token exchange failed');
const tokens=await exchange.json();
assert.ok(tokens.access_token&&tokens.refresh_token,'Tokens missing');
console.log('OAUTH_TOKEN_EXCHANGE_STATUS=200');
const init=await fetch(resource,{
 method:'POST',headers:{authorization:'Bearer '+tokens.access_token,accept:'application/json, text/event-stream',
  'content-type':'application/json',origin:'https://example.com'},
 body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',
   params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'v2-oauth-e2e',version:'1.0'}}})
});
assert.equal(init.status,200,'OAuth Bearer MCP initialize failed');
const rpc=await init.json();
assert.ok(rpc.result,'Missing JSON-RPC initialize result');
assert.ok(init.headers.get('mcp-session-id'),'Missing MCP session');
assert.equal(init.headers.get('access-control-allow-origin'),'*');
console.log('OAUTH_AUTHENTICATED_MCP_STATUS=200');
const rotated=await fetch(base+'/oauth/token',{
 method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
 body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,
 refresh_token:tokens.refresh_token,resource})
});
assert.equal(rotated.status,200,'Refresh token rotation failed');
const newTokens=await rotated.json();
assert.notEqual(newTokens.refresh_token,tokens.refresh_token);
console.log('OAUTH_REFRESH_ROTATION_STATUS=200');
const replay=await fetch(base+'/oauth/token',{
 method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
 body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,
 refresh_token:tokens.refresh_token,resource})
});
assert.equal(replay.status,400,'Used refresh token should not be accepted');
console.log('OAUTH_REFRESH_REPLAY_REJECTED=400');
console.log('OAUTH_E2E=PASS');
