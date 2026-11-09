// Local-only visual preview for V4 Login + Dashboard. No Cloudflare/D1/OpenAI access.
// Run: node cloud-monitor/test/local-ui-preview.mjs
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public');
const port=Number(process.env.LINSUMI_UI_PREVIEW_PORT||18889);
const deviceId='a3456789-1234-4234-8234-123456789abc';
const now=()=>Math.floor(Date.now()/1000);
let sessions=new Set();
const uploadedFiles=new Map();
let twoFactorEnabled=false;
let selectedModel=null;
let workflowList=[];
let workflowPolicy={prompt:'Execute workflow steps in order. STOP if any step fails or cannot be verified.',version:1};
let wsClients=new Set();
let conversations=[{id:'b3456789-1234-4234-8234-123456789abc',title:'Báo cáo tuần',device_id:deviceId,updated_at:now(),turn_count:1},
{id:'c3456789-1234-4234-8234-123456789abc',title:'Phân tích Excel',device_id:deviceId,updated_at:now()-1800,turn_count:1}];
let turns=new Map([[conversations[0].id,[{job_id:randomUUID(),prompt:'Hãy tóm tắt công việc hôm nay.',response:'LinSuMi đã chuẩn bị bản tóm tắt. Đây là dữ liệu mẫu dành riêng cho việc kiểm tra giao diện.',status:'completed'}]],
[conversations[1].id,[{job_id:randomUUID(),prompt:'Phân tích file Excel.',response:'Doanh thu tăng 18% so với kỳ trước. Đây là câu trả lời demo.',status:'completed'}]]]);
let jobs=new Map();
const type={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
function reply(res,status,data,headers={}){
 const body=JSON.stringify(data);
 res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(body);
}
async function body(req){let out='';for await(const b of req){out+=b;if(out.length>20000)throw Error('BODY_TOO_LARGE');}try{return JSON.parse(out||'{}');}catch{return {};}}
function session(req){return /(?:^|;\s*)ls_preview=([a-z0-9-]+)/.exec(req.headers.cookie||'')?.[1];}
function auth(req){return sessions.has(session(req));}
function broadcast(event){
 const message=JSON.stringify(event),value=Buffer.from(message),length=value.length;
 const header=length<126?Buffer.from([0x81,length]):Buffer.from([0x81,126,length>>8,length&255]);
 for(const socket of wsClients)try{socket.write(Buffer.concat([header,value]));}catch{wsClients.delete(socket);}
}
const server=http.createServer(async(req,res)=>{
 let url;try{url=new URL(req.url,'http://127.0.0.1:'+port);}catch{return reply(res,400,{error:'bad_url'});}
 const p=url.pathname;
 if(p.startsWith('/api/')){
  if(p==='/api/health')return reply(res,200,{ready:true});
  if(p==='/api/login'&&req.method==='POST'){
   const data=await body(req);
   if(data.username!=='demo-user'||data.password!=='demo-only')return reply(res,401,{error:'invalid_credentials'});
   const sid=randomUUID();sessions.add(sid);
   return reply(res,200,{ok:true},{'set-cookie':'ls_preview='+sid+'; Path=/; HttpOnly; SameSite=Lax'});
  }
  if(p==='/api/me')return auth(req)?reply(res,200,{id:'demo-user',username:'demo-user',mustChangeUsername:false,mustChangePassword:false,isAdmin:false}):reply(res,401,{error:'unauthorized'});
  if(!auth(req))return reply(res,401,{error:'unauthorized'});
  if(p==='/api/logout'){sessions.delete(session(req));return reply(res,200,{ok:true},{'set-cookie':'ls_preview=; Max-Age=0; Path=/'});}
  if(p==='/api/ai/uploads'&&req.method==='POST'){
   const name=decodeURIComponent(req.headers['x-file-name']||'');
   let data=Buffer.alloc(0);
   for await(const chunk of req){data=Buffer.concat([data,chunk]);if(data.length>8388608)return reply(res,413,{error:'file_too_large'});}
   if(!data.length||!name)return reply(res,415,{error:'invalid_upload'});
   const id=randomUUID();uploadedFiles.set(id,{name,size:data.length,data});
   return reply(res,201,{id,name,size:data.length,mime:req.headers['content-type']||'application/octet-stream'});
  }
  const uploadDelete=p.match(/^\/api\/ai\/uploads\/([a-z0-9-]{36})$/);
  if(uploadDelete&&req.method==='DELETE'){
   uploadedFiles.delete(uploadDelete[1]);return reply(res,200,{ok:true});
  }
  if(p==='/api/2fa/status')return reply(res,200,{enabled:twoFactorEnabled,pending:false,backupRemaining:twoFactorEnabled?8:0});
  if(p==='/api/2fa/start')return reply(res,200,{secret:'PREVIEW-ONLY-TEST-SECRET',uri:'otpauth://totp/LinSuMi%20Preview?secret=TESTONLY'});
  if(p==='/api/2fa/confirm'){twoFactorEnabled=true;return reply(res,200,{backupCodes:['TEST-RECOVERY-1','TEST-RECOVERY-2']});}
  if(p==='/api/2fa/disable'){twoFactorEnabled=false;return reply(res,200,{ok:true});}
  if(p==='/api/ai/workflows'&&req.method==='GET')return reply(res,200,{workflows:workflowList});
  if(p==='/api/ai/workflows'&&req.method==='POST'){
   const d=await body(req),w={id:randomUUID(),name:d.name,slug:d.slug,description:d.description,enabled:d.enabled?1:0,version:1,created_at:now(),updated_at:now()};
   workflowList.push(w);return reply(res,201,{workflow:w});
  }
  const wf=p.match(/^\/api\/ai\/workflows\/([a-z0-9-]{36})$/);
  if(wf){
   const i=workflowList.findIndex(x=>x.id===wf[1]);if(i<0)return reply(res,404,{error:'not_found'});
   if(req.method==='DELETE'){workflowList.splice(i,1);return reply(res,200,{ok:true});}
   if(req.method==='PUT'){
    const d=await body(req),w={...workflowList[i],...d,enabled:d.enabled?1:0,version:workflowList[i].version+1,updated_at:now()};
    workflowList[i]=w;return reply(res,200,{workflow:w});
   }
  }
  if(p==='/api/admin/workflow-prompt'&&req.method==='GET')return reply(res,200,workflowPolicy);
  if(p==='/api/admin/workflow-prompt'&&req.method==='PUT'){
   const d=await body(req);workflowPolicy={prompt:d.prompt,version:workflowPolicy.version+1};
   return reply(res,200,workflowPolicy);
  }
  if(p==='/api/ai/models'&&req.method==='GET'){
    return reply(res,200,{
      providers:[{id:'openai',label:'ChatGPT',enabled:1},{id:'anthropic',label:'Claude',enabled:1},
        {id:'google',label:'Gemini',enabled:1},{id:'disabled',label:'Disabled Provider',enabled:0}],
      models:[{provider:'openai',model:'gpt-6-codex',display_name:'GPT 6 Codex',enabled:1},
        {provider:'openai',model:'gpt-6-disabled',display_name:'Disabled model',enabled:0},
        {provider:'anthropic',model:'claude-sonnet-preview',display_name:'Claude Sonnet',enabled:1},
        {provider:'google',model:'gemini-preview',display_name:'Gemini Preview',enabled:1}],
      selection:selectedModel,defaultModel:{provider:'openai',model:'gpt-5.6-terra'}
    });
  }
  if(p==='/api/ai/models/selection'&&req.method==='PUT'){
    const data=await body(req);
    selectedModel={provider:data.provider,model:data.model};
    return reply(res,200,{selection:selectedModel});
  }
  if(p==='/api/ai/logs'){
   const page=Math.max(1,Number(url.searchParams.get('page'))||1),limit=Math.max(1,Number(url.searchParams.get('limit'))||10);
   return reply(res,200,{page,limit,total:1,totalPages:1,logs:page===1?[{id:'preview-log',createdAt:now()-80,
    deviceName:'My Work PC',promptPreview:'PREVIEW_TEST_PROMPT',status:'completed',
    usage:{input_tokens:150,output_tokens:32,cached_input_tokens:12}}]:[]});
  }
  if(p==='/api/devices')return reply(res,200,{devices:[{id:deviceId,display_name:'My Work PC',created_at:now()}]});
  if(p==='/api/devices/'+deviceId+'/status')return reply(res,200,{userStatus:'ready',currentVersion:'4.0.0',lastSeenAt:now()});
  if(p==='/api/connections')return reply(res,200,{connections:[]});
  if(p==='/api/activity/live')return reply(res,200,{serverTime:now(),devices:[{id:deviceId,online:true,last_seen_at:now()}],calls:[]});
  if(p==='/api/activity/events')return reply(res,200,{events:[
   {id:'evt1',event_time:now()-80,event_type:'completed',outcome:'ok',tool_name:'folder_list',client_kind:'codex',display_name:'My Work PC',duration_ms:190},
   {id:'evt2',event_time:now()-350,event_type:'completed',outcome:'ok',tool_name:'read_source_file',client_kind:'codex',display_name:'My Work PC',duration_ms:420},
   {id:'evt3',event_time:now()-660,event_type:'started',outcome:'ok',tool_name:'folder_list',client_kind:'codex',display_name:'My Work PC',duration_ms:300},
  ]});
  if(p==='/api/ai/conversations')return reply(res,200,{conversations});
  const convo=p.match(/^\/api\/ai\/conversations\/([a-z0-9-]{36})(?:\/(rename|delete))?$/);
  if(convo){
   const c=conversations.find(x=>x.id===convo[1]);
   if(!c)return reply(res,404,{error:'conversation_not_found'});
   if(convo[2]==='rename'){const d=await body(req);c.title=String(d.title||c.title);return reply(res,200,{ok:true});}
   if(convo[2]==='delete'){conversations=conversations.filter(x=>x.id!==c.id);turns.delete(c.id);return reply(res,200,{ok:true});}
   return reply(res,200,{conversation:c,turns:turns.get(c.id)||[]});
  }
  if(p==='/api/ai/jobs'&&req.method==='POST'){
   const data=await body(req),id=randomUUID(),cid=data.conversationId||randomUUID();
   if(typeof data.desktopBrowserEnabled!=='boolean')return reply(res,400,{error:'invalid_remote_tools_policy'});
   const selected=(data.attachmentIds||[]).map(id=>uploadedFiles.get(id));
   if(selected.some(x=>!x))return reply(res,409,{error:'attachment_unavailable'});
   let c=conversations.find(x=>x.id===cid);
   if(!c){c={id:cid,title:String(data.prompt||'Chat mới').slice(0,35),device_id:deviceId,updated_at:now(),turn_count:0};conversations.unshift(c);turns.set(cid,[]);}
   const turn={job_id:id,prompt:String(data.prompt||''),response:null,status:'running'};
   turns.get(cid).push(turn);c.turn_count++;c.updated_at=now();
   jobs.set(id,{id,status:'running',conversation_id:cid,result_preview:'',thread_id:'local-preview'});
   setTimeout(()=>{
     turn.response='Đã nhận yêu cầu: '+turn.prompt+
       (selected.length?'\nFile đã nhận: '+selected.map(f=>f.name).join(', '):'')+
       '\nDesktop + Browser: '+(data.desktopBrowserEnabled?'ON':'OFF')+
       '\nĐây là kết quả giả lập để kiểm tra giao diện, không gọi Codex.';
     turn.status='completed';jobs.get(id).status='completed';jobs.get(id).result_preview=turn.response;
     broadcast({type:'job.completed',jobId:id});
   },900).unref();
   return reply(res,201,{jobId:id,conversationId:cid,status:'running'});
  }
  const job=p.match(/^\/api\/ai\/jobs\/([a-z0-9-]{36})(.*)$/);
  if(job){
   const j=jobs.get(job[1]);if(!j)return reply(res,404,{error:'job_not_found'});
   if(job[2].startsWith('/events'))return reply(res,200,{events:[]});
   if(job[2].startsWith('/approvals'))return reply(res,200,{approvals:[]});
   if(job[2]==='/cancel'){j.status='cancelled';return reply(res,200,{ok:true});}
   return reply(res,200,{job:j});
  }
  if(p.startsWith('/api/screen/'))return reply(res,200,{online:true,playing:false,status:'paused',frameAvailable:false});
  if(p.startsWith('/api/admin/')||p.startsWith('/api/capabilities'))return reply(res,200,{devices:[],capabilities:[]});
  return reply(res,404,{error:'preview_route_unknown'});
 }
 let pathname;
 try{pathname=decodeURIComponent(p==='/'?'/index.html':p);}catch{return reply(res,400,{error:'invalid_path'});}
 const file=path.resolve(root,'.'+pathname);
 if(!file.startsWith(root+path.sep))return reply(res,403,{error:'forbidden'});
 try{
  const contents=await fs.readFile(file);
  res.writeHead(200,{'content-type':type[path.extname(file)]||'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(contents);
 }catch{return reply(res,404,{error:'not_found'});}
});
server.on('upgrade',(req,socket)=>{
 const u=new URL(req.url,'http://127.0.0.1:'+port);
 if(u.pathname!=='/api/ai/ws/viewer'||!auth(req)||u.searchParams.get('deviceId')!==deviceId){socket.destroy();return;}
 const key=req.headers['sec-websocket-key'];
 if(typeof key!=='string'||!key){socket.destroy();return;}
 const accept=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
 socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
 wsClients.add(socket);
 socket.on('close',()=>wsClients.delete(socket));socket.on('error',()=>wsClients.delete(socket));
 broadcast({type:'connected',role:'viewer',online:true});
});
server.listen(port,'127.0.0.1',()=>{
 console.log('LinSuMi local-only UI preview: http://127.0.0.1:'+port);
 console.log('Preview credentials: demo-user / demo-only');
 console.log('All data is fake and held in memory; no Cloudflare, Codex, or D1 calls.');
});
