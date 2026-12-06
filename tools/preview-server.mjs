import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const listenPort=Number(process.env.TARUSOV_PREVIEW_PORT||4173);
const mime={
  '.css':'text/css; charset=utf-8',
  '.gif':'image/gif',
  '.html':'text/html; charset=utf-8',
  '.ico':'image/x-icon',
  '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.png':'image/png',
  '.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json; charset=utf-8'
};

function safeTarget(requestUrl){
  const pathname=decodeURIComponent(new URL(requestUrl,'http://localhost').pathname);
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const target=path.resolve(root,relative);
  return target===root||target.startsWith(root+path.sep)?target:null;
}

const server=http.createServer(async(request,response)=>{
  if(request.method!=='GET'&&request.method!=='HEAD'){
    response.writeHead(405,{'content-type':'text/plain; charset=utf-8','allow':'GET, HEAD'});
    response.end('Method Not Allowed');
    return;
  }
  try{
    const target=safeTarget(request.url||'/');
    if(!target)throw Object.assign(new Error('Not found'),{code:'ENOENT'});
    const info=await stat(target);
    if(!info.isFile())throw Object.assign(new Error('Not found'),{code:'ENOENT'});
    const body=await readFile(target);
    response.writeHead(200,{'cache-control':'no-cache','content-type':mime[path.extname(target).toLowerCase()]||'application/octet-stream','content-length':body.length});
    if(request.method==='HEAD')response.end();else response.end(body);
  }catch(error){
    const status=error.code==='ENOENT'?404:500;
    response.writeHead(status,{'content-type':'text/plain; charset=utf-8'});
    response.end(status===404?'Not found':'Preview server error');
  }
});

server.listen(listenPort,'127.0.0.1',()=>console.log(`TARUSOV Planner preview: http://127.0.0.1:${listenPort}/`));
