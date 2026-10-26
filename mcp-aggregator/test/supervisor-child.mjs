// Fake CursorTouch used only by node:test. No Windows UI interactions.
import { createInterface } from 'node:readline';
const image={type:'image',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9tcAAAAASUVORK5CYII=',mimeType:'image/png'};
createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
  let obj;try{obj=JSON.parse(line);}catch{return;}
  if(!Object.hasOwn(obj,'id'))return;
  const respond=(result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:obj.id,result})+'\n');
  if(obj.method==='initialize')return respond({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fake-cursortouch',version:'1.0'}});
  if(obj.method==='tools/list')return respond({tools:['Screenshot','App','Click','Snapshot','WaitFor'].map(name=>({name,inputSchema:{type:'object',properties:{}}}))});
  if(obj.method==='tools/call'){
    const name=obj.params?.name;
    if(name==='WaitFor'&&obj.params?.arguments?.hang===true)return; // never responds
    if(name==='App'&&obj.params?.arguments?.crash===true){process.exit(17);return;}
    if(name==='Snapshot')return respond({content:[{type:'text',text:`Focused Window:\nName: Fixture\nProcess: fixture.exe\nPID: ${process.pid}\nHWND: 100\nForeground: true\nOpened Windows:\n`},...(obj.params?.arguments?.use_vision?[image]:[])],isError:false});
    respond({content:[{type:'text',text:`${name} pid=${process.pid}`}],isError:false});
    return;
  }
  respond({});
});
