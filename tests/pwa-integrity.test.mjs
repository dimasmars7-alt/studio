import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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
console.log('PWA cache integrity passed');
