// Protocol fixture; not an actual CursorTouch or local server.
import { createInterface } from 'node:readline';
const kind=process.argv[2];
const name=kind==='desktop'?'State-Tool':'git_status';
const rawContent=kind==='desktop'?[{type:'image',data:Buffer.from('png-fake').toString('base64'),mimeType:'image/png'}]:[{type:'text',text:'working tree clean'}];
const desktopSnapshot=args=>({content:[
  {type:'text',text:'Focused Window:\nName: Fixture\nProcess: fixture.exe\nPID: 42\nHWND: 100\nForeground: true\nOpened Windows:\n'},
  ...(args.use_vision?[rawContent[0]]:[]),
],isError:false});
createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
  let request;try{request=JSON.parse(line);}catch{return;}
  if(!Object.hasOwn(request,'id'))return;
  const result=request.method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:kind,version:'1.0'}}:
    request.method==='tools/list'?{tools:(kind==='desktop'?['State-Tool','Snapshot','Click','App','Type','WaitFor']:[name]).map(toolName=>({name:toolName,description:`fixture ${toolName}`,inputSchema:{type:'object',properties:{}}}))}:
    request.method==='tools/call'?(kind==='desktop'&&request.params?.name==='Snapshot'?desktopSnapshot(request.params?.arguments||{}):{content:rawContent,isError:false}):
    {error:'not supported'};
  const send=()=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,result})+'\n');
  const delay=kind==='desktop'&&request.method==='tools/call'&&request.params?.name==='Snapshot'
    ?Number(process.env.MCP_FAKE_DESKTOP_DELAY_MS||0):0;
  if(delay>0)setTimeout(send,delay);
  else send();
});
