// Test-only MCP fixture: hangs exactly once, across desktop worker restarts.
import fs from 'node:fs';
import {createInterface} from 'node:readline';
const marker=process.env.MCP_FAKE_HANG_ONCE_FILE;
createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',async line=>{
  let msg;try{msg=JSON.parse(line);}catch{return;}
  if(!Object.hasOwn(msg,'id'))return;
  if(msg.method==='tools/call'&&marker&&!fs.existsSync(marker)){
    fs.writeFileSync(marker,'first request started');
    return;
  }
  if(msg.method==='tools/call'&&process.env.MCP_FAKE_DELAY_TOOL_MS)
    await new Promise(r=>setTimeout(r,Number(process.env.MCP_FAKE_DELAY_TOOL_MS)));
  const result=msg.method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'hanging-test',version:'1.0'}}:
    msg.method==='tools/list'?{tools:[{name:'Snapshot',description:'Test fixture',inputSchema:{type:'object',properties:{}}}]}:
    msg.method==='tools/call'?{content:[{type:'text',text:'recovered\nFocused Window:\nName: Fixture\nProcess: fixture.exe\nPID: 42\nHWND: 100\nForeground: true\nOpened Windows:\n'}],isError:false}:{};
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,result})+'\n');
});
