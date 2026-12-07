const CACHE='studio-content-20261207-settings-local-links1';
const ASSETS=['./','./index.html','./planner.html','./public.html','./client-access.html','./invite.html','./manifest.json','./icon-192.png','./icon-512.png','./src/assets/content-plan-hero.png','./src/assets/home-hero-production.png','./src/assets/tarusov-logo-white.png','./src/app.js','./src/planner-app.js','./src/planner-boot.js','./src/client-access.js','./src/organization-invite.js','./src/public-catalog.js','./src/styles.css','./src/studio-design.css','./src/workspace-unified.css','./src/tarusov-brand.css','./src/account-overview.css','./src/organization-access.css','./src/settings-recovery.css','./src/settings-polish.css','./src/planner.css','./src/workspace.css','./src/planner-v2.css','./src/planner-v3.css','./src/planner-reference.css','./src/topic-editor-v2.css','./src/topic-table.css','./src/ai-scenario.css'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...new Set(ASSETS)].map(url=>new Request(url,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('studio-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 if(new URL(event.request.url).pathname.startsWith('/api/'))return;
 if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(new Request(event.request,{cache:"no-cache"})).then(response=>{
 if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)))}
 return response;
 }).catch(async()=>{
   const cached=await caches.match(event.request);
   if(cached)return cached;
   if(event.request.mode==='navigate')return caches.match('./index.html');
   return Response.error();
 }));
});


