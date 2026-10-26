import {createInterface} from 'node:readline';
import fs from 'node:fs';

process.stdout.write('{"event":"ready"}\n');
const stopFile=process.env.MCP_OVERLAY_TEST_STOP_FILE;
if((stopFile&&!fs.existsSync(stopFile))||(!stopFile&&process.env.MCP_OVERLAY_TEST_STOP==='1')){
  if(stopFile)fs.writeFileSync(stopFile,'stopped once');
  setTimeout(()=>{
    process.stdout.write('{"event":"stop"}\n');
    setTimeout(()=>process.exit(0),20);
  },30);
}
createInterface({input:process.stdin}).on('line',line=>{
  try{if(JSON.parse(line).command==='close')process.exit(0);}catch{}
});
