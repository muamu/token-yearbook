import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const requested=Number(process.env.PORT||4188);
const host=process.env.HOST||'127.0.0.1';
function lanAddresses(){
  const out=[];
  for(const list of Object.values(os.networkInterfaces())){
    for(const ni of list||[]) if(ni.family==='IPv4'&&!ni.internal) out.push(ni.address);
  }
  return [...new Set(out)];
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.mp3':'audio/mpeg','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm','.txt':'text/plain; charset=utf-8'};
const server=http.createServer((req,res)=>{
  let pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname==='/') pathname='/index.html';
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
  fs.stat(file,(err,stat)=>{
    if(err||!stat.isFile()){res.writeHead(404);res.end('Not found');return;}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':stat.size});
    fs.createReadStream(file).pipe(res);
  });
});
function listen(port){
  server.once('error',err=>{
    if(err.code==='EADDRINUSE'&&port===4188){console.log('Port 4188 is busy; trying 4189…');listen(4189);}
    else throw err;
  });
  server.listen(port,host,()=>{
    console.log(`Token Yearbook 2026 → http://localhost:${port}/`);
    if(host==='0.0.0.0'||host==='::') for(const ip of lanAddresses()) console.log(`LAN → http://${ip}:${port}/`);
  });
}
listen(requested);
