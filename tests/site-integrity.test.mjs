import assert from 'node:assert/strict';
import {readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const missing=[];
async function existsLocal(reference,source){
 const clean=decodeURIComponent(reference.split(/[?#]/,1)[0]);
 if(!clean||/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(clean))return;
 const target=path.resolve(root,path.dirname(source),clean.replace(/^\.\//,''));
 if(target!==root&&!target.startsWith(root+path.sep)){
  missing.push(`${source} escapes the site root: ${reference}`);
  return;
 }
 try{await stat(target)}catch{missing.push(`${source} -> ${reference}`)}
}

const rootFiles=await readdir(root,{withFileTypes:true});
for(const entry of rootFiles.filter(item=>item.isFile()&&item.name.endsWith('.html'))){
 const source=entry.name,html=await readFile(path.join(root,source),'utf8');
 for(const match of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi))await existsLocal(match[1],source);
}

const srcDir=path.join(root,'src');
for(const entry of await readdir(srcDir,{withFileTypes:true})){
 if(!entry.isFile()||!entry.name.endsWith('.js'))continue;
 const source=path.join('src',entry.name),code=await readFile(path.join(srcDir,entry.name),'utf8');
 for(const match of code.matchAll(/\b(?:from\s*|import\s*\()\s*(['"])(\.[^'"]+)\1/g))await existsLocal(match[2],source);
}

const sw=await readFile(path.join(root,'sw.js'),'utf8');
const assetsBlock=sw.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\]\s*;/);
assert.ok(assetsBlock,'Service worker ASSETS list is missing');
for(const match of assetsBlock[1].matchAll(/['"](\.\/[^'"]+)['"]/g))await existsLocal(match[1],'sw.js precache');

assert.deepEqual(missing,[],`Missing local site assets:\n${missing.join('\n')}`);
console.log('Site references and service worker assets passed');

