/** Opt-in OAuth authorization server for remote MCP clients.
 * DCR + authorization code/PKCE S256 + refresh rotation. No external dependencies.
 * Legacy bearer credentials remain owned by common.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash,createHmac,scryptSync,timingSafeEqual} from 'node:crypto';
import {ROOT,hash} from './common.mjs';

const DIR=process.env.MCP_GATEWAY_TEST_MODE==='1'&&process.env.MCP_GATEWAY_OAUTH_DIR
  ?process.env.MCP_GATEWAY_OAUTH_DIR:path.join(ROOT,'mcp-gateway','secrets');
const CONFIG=path.join(DIR,'oauth-config.json');
const CLIENTS=path.join(DIR,'oauth-clients.json');
const REFRESH=path.join(DIR,'oauth-refresh.json');
const KEY_RE=/^[A-Za-z0-9._~-]{43,128}$/;
const CODE_LIFETIME=180_000, ACCESS_LIFETIME=3600, REFRESH_LIFETIME=30*24*3600;
const SCOPES='mcp:tools';
const rand=(n=32)=>randomBytes(n).toString('base64url');
const sha256=x=>createHash('sha256').update(x).digest('base64url');
const constant=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
function load(file,defaultValue){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){if(error.code==='ENOENT')return defaultValue;throw error;}}
function save(file,data){
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const temporary=file+'.tmp-'+process.pid+'-'+rand(5);
  try{
    fs.writeFileSync(temporary,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});
    fs.renameSync(temporary,file);
    if(process.platform!=='win32')fs.chmodSync(file,0o600);
  }finally{try{fs.rmSync(temporary,{force:true});}catch{}}
}
export function oauthStatus(){
  const data=load(CONFIG,null);
  return {enabled:!!data?.enabled,configured:!!data,clients:Object.keys(load(CLIENTS,{})).length};
}
export function setupOauth({rotate=false}={}){
  const existing=load(CONFIG,null);
  if(existing?.enabled&&!rotate)throw new Error('OAuth already enabled; use oauth:rotate to replace the admin passphrase and revoke existing OAuth tokens.');
  const passphrase=rand(32),salt=rand(24);
  const config={version:1,enabled:true,salt,passwordHash:scryptSync(passphrase,salt,64).toString('hex'),jwtKey:rand(48)};
  save(CONFIG,config);
  if(rotate){save(REFRESH,{});save(CLIENTS,{});}
  return passphrase;
}
function send(res,status,data,extra={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});
  res.end(JSON.stringify(data));
}
function fail(res,status,error,description){
  send(res,status,{error,error_description:description});
}
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function readBody(req,limit=16_384){
  let buf='',bytes=0;
  for await(const chunk of req){
    bytes+=chunk.length;
    if(bytes>limit)throw new Error('Request body too large');
    buf+=chunk.toString('utf8');
  }
  return buf;
}
function validRedirect(text){
  if(typeof text!=='string'||text.length>1024)return false;
  try{
    const u=new URL(text);
    if(u.username||u.password||u.hash||u.searchParams.has('access_token'))return false;
    if(u.protocol==='https:'&&u.hostname)return true;
    return u.protocol==='http:'&&['127.0.0.1','[::1]','localhost'].includes(u.hostname);
  }catch{return false;}
}
function appendQuery(uri,fields){
  const u=new URL(uri);
  for(const [key,value] of Object.entries(fields))if(value!==undefined)u.searchParams.set(key,value);
  return u.toString();
}
function issueAccess(config,issuer,resource,clientId){
  const now=Math.floor(Date.now()/1000);
  const claims={iss:issuer,aud:resource,sub:'local-owner',client_id:clientId,scope:SCOPES,iat:now,exp:now+ACCESS_LIFETIME,jti:rand(16)};
  const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
  const b=Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig=createHmac('sha256',Buffer.from(config.jwtKey,'base64url')).update(a+'.'+b).digest('base64url');
  return a+'.'+b+'.'+sig;
}
export function verifyOAuthAccessToken(authorization,issuer,resource){
  const config=load(CONFIG,null);
  if(!config?.enabled||typeof authorization!=='string'||!authorization.startsWith('Bearer '))return null;
  const token=authorization.slice(7);
  if(token.length>8192)return null;
  const parts=token.split('.');
  if(parts.length!==3)return null;
  try{
    const [a,b,sig]=parts;
    const h=JSON.parse(Buffer.from(a,'base64url').toString());
    if(h.alg!=='HS256'||h.typ!=='JWT')return null;
    const expected=createHmac('sha256',Buffer.from(config.jwtKey,'base64url')).update(a+'.'+b).digest('base64url');
    if(!constant(sig,expected))return null;
    const c=JSON.parse(Buffer.from(b,'base64url').toString());
    if(c.iss!==issuer||c.aud!==resource||c.sub!=='local-owner'||c.scope!==SCOPES
      ||!Number.isSafeInteger(c.exp)||c.exp<=Math.floor(Date.now()/1000)
      ||!Number.isSafeInteger(c.iat)||c.iat>Math.floor(Date.now()/1000)+60
      ||typeof c.client_id!=='string')return null;
    return 'oauth-'+hash(c.client_id).slice(0,16);
  }catch{return null;}
}
export function createOAuth({hostname}={}){
  const config=load(CONFIG,null);
  const enabled=!!config?.enabled&&typeof hostname==='string'&&/^[a-z0-9.-]+$/.test(hostname);
  const issuer=enabled?'https://'+hostname:null;
  const resource=enabled?issuer+'/mcp':null;
  const codes=new Map(),pending=new Map(),loginAttempts=[];
  function sweep(){
    const t=Date.now();
    for(const [k,v] of codes)if(v.exp<t)codes.delete(k);
    for(const [k,v] of pending)if(v.exp<t){
      console.error('[oauth] AUTH_REQUEST_EXPIRED pid='+process.pid+' ref='+sha256(k).slice(0,12));
      pending.delete(k);
    }
    while(loginAttempts.length&&loginAttempts[0]<t-600000)loginAttempts.shift();
  }
  function challenge(){return enabled?'Bearer resource_metadata="'+issuer+'/.well-known/oauth-protected-resource/mcp", scope="'+SCOPES+'"':'Bearer';}
  function metadataPath(pathname){
    return pathname==='/.well-known/oauth-protected-resource'||pathname==='/.well-known/oauth-protected-resource/mcp'
      ||pathname==='/.well-known/oauth-authorization-server';
  }
  function clientOf(id){return load(CLIENTS,{})[id];}
  function authorizeParams(u){
    const q=u.searchParams,clientId=q.get('client_id'),client=clientOf(clientId);
    const redirect=q.get('redirect_uri');
    if(!client||!client.redirect_uris.includes(redirect))throw new Error('Unknown client or redirect_uri');
    if(q.get('response_type')!=='code')throw new Error('Only authorization code is supported');
    const cc=q.get('code_challenge');
    if(!cc||!KEY_RE.test(cc)||q.get('code_challenge_method')!=='S256')throw new Error('PKCE S256 is required');
    if(q.get('resource')!==resource)throw new Error('Invalid resource audience');
    if(q.has('scope')&&q.get('scope')!==SCOPES)throw new Error('Unsupported scope');
    const state=q.get('state');
    if(state!==null&&state.length>1024)throw new Error('Invalid state');
    return {clientId,clientName:client.client_name,redirect,challenge:cc,state,resource};
  }
  function loginPage(info,id,error=''){
    const client=escapeHtml(info.clientName),redirect=escapeHtml(info.redirect);
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      +'<title>MCP authorization</title><style>body{font:16px system-ui;max-width:650px;margin:3rem auto;padding:1rem;line-height:1.5}'
      +'input{width:100%;box-sizing:border-box;padding:.8rem}button{padding:.8rem 1.4rem;margin-top:1rem}'
      +'.warning{border:1px solid #b66;padding:1rem;border-radius:6px}</style></head><body>'
      +'<h2>MCP All-in-One — authorize client</h2><p class="warning">This client can access files, database, terminal and control the Windows desktop. '
      +'Authorize ONLY if you initiated this sign-in and trust this client.</p>'
      +'<p><strong>Client:</strong> '+client+'</p><p><strong>Redirect to:</strong> '+redirect+'</p>'
      +'<p><strong>Permission:</strong> full MCP tool access (mcp:tools)</p>'
      +(error?'<p role="alert" style="color:#a00">'+escapeHtml(error)+'</p>':'')
      +'<form method="post" action="/oauth/authorize">'
      +'<input type="hidden" name="request_id" value="'+escapeHtml(id)+'">'
      +'<label>Administrator passphrase<input type="password" name="passphrase" autocomplete="off" required></label>'
      +'<label><input style="width:auto" type="checkbox" name="approve" value="yes" required> I approve access for this client and redirect URL</label>'
      +'<p><button type="submit">Approve access</button></p></form></body></html>';
  }
  function loginResponse(res,info,id,error){
    // Explicitly list the public authorization-server origin as well as the registered
    // callback origin. In sandboxed/opaque-origin browser contexts, CSP 'self' may not
    // match even this page's own form POST destination (Origin: null).
    // The issuer and per-client callback are validated; do not use wildcards.
    const callbackOrigin=new URL(info.redirect).origin;
    const allowedFormOrigins=[...new Set([issuer,callbackOrigin])].join(' ');
    const csp="default-src 'none'; style-src 'unsafe-inline'; form-action "
      +allowedFormOrigins+"; base-uri 'none'; frame-ancestors 'none'";
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':csp,'X-Frame-Options':'DENY',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(loginPage(info,id,error));
  }
  async function handle(req,res,url){
    if(!enabled)return false;
    const pathname=url.pathname;
    if(metadataPath(pathname)){
      if(req.method!=='GET'){fail(res,405,'invalid_request','GET required');return true;}
      if(pathname==='/.well-known/oauth-authorization-server'){
        send(res,200,{issuer,authorization_endpoint:issuer+'/oauth/authorize',
          token_endpoint:issuer+'/oauth/token',registration_endpoint:issuer+'/oauth/register',
          response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
          token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],
          scopes_supported:[SCOPES]});
      }else send(res,200,{resource,authorization_servers:[issuer],scopes_supported:[SCOPES]});
      return true;
    }
    if(!pathname.startsWith('/oauth/'))return false;
    sweep();
    if(pathname==='/oauth/register'){
      if(req.method!=='POST'){fail(res,405,'invalid_request','POST required');return true;}
      let input;
      try{
        if(!/^application\/json\b/i.test(req.headers['content-type']||''))throw new Error('application/json required');
        input=JSON.parse(await readBody(req));
        if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Bad client registration');
        if(!Array.isArray(input.redirect_uris)||input.redirect_uris.length<1||input.redirect_uris.length>10
          ||input.redirect_uris.some(x=>!validRedirect(x)))throw Error('Invalid redirect_uris');
        if(input.token_endpoint_auth_method&&input.token_endpoint_auth_method!=='none')throw Error('Only public clients supported');
        if(input.grant_types&&(!Array.isArray(input.grant_types)||input.grant_types.some(x=>!['authorization_code','refresh_token'].includes(x))||!input.grant_types.includes('authorization_code')))throw Error('Invalid grant_types');
        if(input.response_types&&(!Array.isArray(input.response_types)||input.response_types.some(x=>x!=='code')))throw Error('Invalid response_types');
        if(input.client_name!==undefined&&(typeof input.client_name!=='string'||input.client_name.length>120))throw Error('Invalid client_name');
        const clients=load(CLIENTS,{});
        if(Object.keys(clients).length>=128)throw Error('Client registration limit reached');
        const id=rand(24),name=input.client_name||'MCP OAuth client';
        const record={client_id:id,client_name:name,redirect_uris:input.redirect_uris,
          token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code'],
          client_id_issued_at:Math.floor(Date.now()/1000)};
        clients[id]=record;save(CLIENTS,clients);
        send(res,201,record);
      }catch(error){fail(res,400,'invalid_client_metadata',error.message);}
      return true;
    }
    if(pathname==='/oauth/authorize'){
      if(req.method==='GET'){
        try{
          const info=authorizeParams(url);
          if(pending.size>=128)throw Error('Too many pending approvals');
          const id=rand(24);pending.set(id,{...info,exp:Date.now()+300000});
          console.error('[oauth] AUTH_REQUEST_CREATED pid='+process.pid
            +' ref='+sha256(id).slice(0,12)+' pending='+pending.size);
          loginResponse(res,info,id,'');
        }catch(error){fail(res,400,'invalid_request',error.message);}
        return true;
      }
      if(req.method==='POST'){
        try{
          if(!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type']||''))throw Error('Expected form post');
          const data=new URLSearchParams(await readBody(req,4096));
          const id=data.get('request_id'),info=pending.get(id);
          const originClass=req.headers.origin==='null'?'opaque-null':
            req.headers.origin===issuer?'same-origin':req.headers.origin?'external':'absent';
          console.error('[oauth] AUTH_REQUEST_POST pid='+process.pid
            +' ref='+(id?sha256(id).slice(0,12):'missing')
            +' found='+Boolean(info)+' pending='+pending.size+' origin='+originClass);
          if(!info||info.exp<Date.now())throw Error('Authorization request expired');
          if(data.get('approve')!=='yes')throw Error('Approval required');
          if(loginAttempts.length>=10){fail(res,429,'access_denied','Too many sign-in attempts; try again in 10 minutes');return true;}
          const candidate=scryptSync(data.get('passphrase')||'',config.salt,64).toString('hex');
          if(!constant(candidate,config.passwordHash)){
            loginAttempts.push(Date.now());
            loginResponse(res,info,id,'Incorrect passphrase');
            return true;
          }
          pending.delete(id);
          console.error('[oauth] AUTH_REQUEST_APPROVED pid='+process.pid
            +' ref='+sha256(id).slice(0,12));
          const code=rand(32);codes.set(sha256(code),{...info,exp:Date.now()+CODE_LIFETIME});
          // Force a GET at the registered callback after the approval form POST.
          res.writeHead(303,{'Location':appendQuery(info.redirect,{code,...(info.state!==null?{state:info.state}:{}),iss:issuer}),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
          res.end();
        }catch(error){fail(res,400,'invalid_request',error.message);}
        return true;
      }
      fail(res,405,'invalid_request','GET or POST required');return true;
    }
    if(pathname==='/oauth/token'){
      if(req.method!=='POST'){fail(res,405,'invalid_request','POST required');return true;}
      try{
        if(!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type']||''))throw Error('Expected form data');
        const data=new URLSearchParams(await readBody(req,8192));
        const clientId=data.get('client_id'),client=clientOf(clientId),grant=data.get('grant_type');
        if(!client)throw Error('Unknown client');
        if(data.get('client_secret'))throw Error('Client secret not supported');
        if(data.get('resource')!==resource)throw Error('Resource audience does not match this MCP server');
        let item;
        if(grant==='authorization_code'){
          const value=data.get('code')||'',key=sha256(value);
          item=codes.get(key);
          if(item)codes.delete(key); // one-time even when verification fails
          const verifier=data.get('code_verifier');
          if(!item||item.exp<Date.now()||item.clientId!==clientId||item.redirect!==data.get('redirect_uri')
            ||typeof verifier!=='string'||!KEY_RE.test(verifier)
            ||!constant(item.challenge,sha256(verifier)))throw Error('Invalid or expired authorization code/PKCE');
        }else if(grant==='refresh_token'){
          const refreshValue=data.get('refresh_token')||'';
          const state=load(REFRESH,{}),key=sha256(refreshValue);
          item=state[key];
          if(item)delete state[key];
          if(item)save(REFRESH,state); // replay-resistant refresh rotation
          if(!item||item.exp<Date.now()||item.clientId!==clientId||item.resource!==resource)throw Error('Invalid refresh token');
        }else throw Error('Unsupported grant_type');
        const fresh=rand(48),all=load(REFRESH,{});
        for(const [key,v] of Object.entries(all))if(v.exp<Date.now())delete all[key];
        all[sha256(fresh)]={clientId,resource,exp:Date.now()+REFRESH_LIFETIME*1000};
        save(REFRESH,all);
        send(res,200,{access_token:issueAccess(config,issuer,resource,clientId),
          token_type:'Bearer',expires_in:ACCESS_LIFETIME,refresh_token:fresh,scope:SCOPES});
      }catch(error){fail(res,400,'invalid_grant',error.message);}
      return true;
    }
    return false;
  }
  return {enabled,issuer,resource,challenge,handle};
}