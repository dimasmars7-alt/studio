import assert from 'node:assert/strict';
import {readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));
assert.equal(manifest.theme_color,'#c86f4a','Manifest theme must use the TARUSOV brand accent');
assert.equal(manifest.background_color,'#f4f5ff','Manifest background must match the unified light shell');
const sw=await readFile(path.join(root,'sw.js'),'utf8');
const assets=sw.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\]\s*;/)?.[1];
assert.ok(assets,'Service worker ASSETS list is missing');
const listed=[...assets.matchAll(/['"](\.\/[^'"]+)['"]/g)].map(match=>match[1]);
assert.equal(new Set(listed).size,listed.length,'Service worker ASSETS contains duplicates');
assert.doesNotMatch(sw,/caches\.match\([^)]*,/,'Service worker must not pass multiple arguments to caches.match');
for(const name of ['index.html','planner.html','client-access.html','src/workspace-unified.css','src/settings-polish.css']){
 assert.ok(listed.includes('./'+name),`Service worker must precache ${name}`);
}
async function walk(dir,relative=''){
 const result=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const next=path.join(dir,entry.name),nextRelative=path.join(relative,entry.name);
  if(entry.isDirectory())result.push(...await walk(next,nextRelative));
  else if(/\.(?:css|html|js|webp)$/i.test(entry.name))result.push(nextRelative.replaceAll('\\','/'));
 }
 return result;
}
for(const file of await walk(path.join(root,'src'))){
 assert.ok(listed.includes('./src/'+file),`Service worker must precache src/${file}`);
 if(!file.endsWith('.css'))continue;
 const css=await readFile(path.join(root,'src',file),'utf8');
 for(const match of css.matchAll(/url\(\s*['\"]?(\.\/[^'\")]+)['\"]?\s*\)/g)){
  const reference=match[1].split('?')[0];
  if(reference.startsWith('./assets/'))await stat(path.resolve(root,'src',reference.slice(2)));
 }
}
console.log('PWA cache integrity passed');
