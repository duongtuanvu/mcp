// Stateful desktop fixture for observation/action safety checks.
import { createInterface } from 'node:readline';
import fs from 'node:fs';

let hwnd=100,actions=0,lastAction=null,locked=false,changeOnNextClick=false;
createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
  let message;try{message=JSON.parse(line);}catch{return;}
  if(!Object.hasOwn(message,'id'))return;
  const reply=result=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:message.id,result})+'\n');
  if(message.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'observed-desktop-fixture',version:'1.0'}});
  if(message.method==='tools/list')return reply({tools:['Snapshot','WaitFor','App','Click','Type','Shortcut','Move','Scroll','TestActionCount'].map(name=>({name,inputSchema:{type:'object',properties:{}}}))});
  if(message.method!=='tools/call')return reply({});
  const {name,arguments:args={}}=message.params||{};
  if(name==='TestActionCount')return reply({content:[{type:'text',text:JSON.stringify({actions,lastAction})}],isError:false});
  if(name==='WaitFor')return reply({content:[{type:'text',text:args.fail?'condition not met':'WaitFor condition satisfied'}],isError:!!args.fail});
  if(name==='Snapshot')return reply({content:[
    {type:'text',text:`Cursor position: (1,1)\nFocused Window:\nName: ${locked?'Windows Default Lock Screen':'Fixture'}\nProcess: ${locked?'LockApp.exe':'fixture.exe'}\nPID: 42\nHWND: ${hwnd}\nForeground: true\nOpened Windows:\n`},
    ...(args.use_vision?[{type:'image',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9tcAAAAASUVORK5CYII=',mimeType:'image/png'}]:[]),
  ],isError:false});
  if(['App','Click','Type','Shortcut','Move','Scroll'].includes(name)){
    actions++;lastAction={name,args};
    if(args.testChangeForeground)hwnd=200;
    if(args.testLockScreen)locked=true;
    if(args.testOpensDialog)changeOnNextClick=true;
    if(name==='Click'&&changeOnNextClick){hwnd=300;changeOnNextClick=false;}
    const delay=Number(process.env.MCP_DESKTOP_TEST_ACTION_DELAY_MS||0);
    if(Number.isFinite(delay)&&delay>0&&delay<=3000){
      const marker=process.env.MCP_DESKTOP_TEST_ACTION_MARKER;
      if(marker)fs.writeFileSync(marker,String(actions)); // Fixture only; never a production pathway.
      setTimeout(()=>reply({content:[{type:'text',text:`${name} completed`}],isError:false}),delay);
      return;
    }
    return reply({content:[{type:'text',text:`${name} completed`}],isError:false});
  }
  reply({content:[{type:'text',text:'Unknown tool'}],isError:true});
});
