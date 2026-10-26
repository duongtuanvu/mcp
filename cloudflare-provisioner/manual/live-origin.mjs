// Mock HTTP MCP origin for an operator-only end-to-end Cloudflare Tunnel test.
// Run only on 127.0.0.1:8386, never on a public network interface.
import http from 'node:http';
const port=8386,signature='mcp-v2-live-tunnel-origin-2026-10-22';
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:'+port);
  res.setHeader('content-type','application/json; charset=utf-8');
  res.setHeader('cache-control','no-store');
  if(req.method==='GET'&&url.pathname==='/health'){
    res.writeHead(200);return res.end(JSON.stringify({ready:true,server:signature,originPort:port}));
  }
  if(req.method==='POST'&&url.pathname==='/mcp'){
    let body='';for await(const ch of req)body+=ch.toString();
    let payload;try{payload=JSON.parse(body)}catch{res.writeHead(400);return res.end(JSON.stringify({error:'invalid_json'}));}
    if(payload.method==='initialize'){
      res.writeHead(200);return res.end(JSON.stringify({jsonrpc:'2.0',id:payload.id,
        result:{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:signature,version:'1.0.0'}}}));
    }
    if(payload.method==='tools/list'){
      res.writeHead(200);return res.end(JSON.stringify({jsonrpc:'2.0',id:payload.id,
        result:{tools:[{name:'probe__Health',description:'Live Tunnel origin probe',inputSchema:{type:'object',properties:{}}}]}}));
    }
    if(payload.method==='tools/call'&&payload.params?.name==='probe__Health'){
      res.writeHead(200);return res.end(JSON.stringify({jsonrpc:'2.0',id:payload.id,
        result:{content:[{type:'text',text:signature}]}}));
    }
    res.writeHead(404);return res.end(JSON.stringify({error:'unknown_tool_or_method'}));
  }
  res.writeHead(404);res.end(JSON.stringify({error:'not_found'}));
});
server.listen(port,'127.0.0.1',()=>console.log('ORIGIN_READY='+port));
process.on('SIGTERM',()=>server.close());
