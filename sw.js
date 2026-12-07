const CACHE='studio-content-20261207-settings-final1';
const ASSETS=['./','./admin.html','./index.html','./planner.html','./public.html','./client-access.html','./invite.html','./manifest.json','./icon-192.png','./icon-512.png','./src/account-card-fixes.css','./src/account-overview.css','./src/account-project-work.js','./src/ai-scenario.css','./src/app.js','./src/assets/content-plan-hero.webp','./src/assets/home-hero-production.webp','./src/assets/tarusov-logo-white.png','./src/assets/topic-gradient-v1.webp','./src/client-access.css','./src/client-access.js','./src/client-invitation-preview.html','./src/cloud-client.js','./src/cloud-config.js','./src/cloud-entities.js','./src/cloud-state.js','./src/cloud-sync.js','./src/cloud-ui.js','./src/content-calendar.js','./src/error-log.js','./src/error-messages.js','./src/folder-model.js','./src/folder-view.js','./src/icons.js','./src/image-optimization.js','./src/media-manager.js','./src/milena-project.js','./src/model.js','./src/organization-access.css','./src/organization-access.js','./src/organization-defaults.js','./src/organization-invite.js','./src/planner-app.js','./src/planner-boot.js','./src/planner-integrity.js','./src/planner-model.js','./src/planner-reference.css','./src/planner-v2.css','./src/planner-v3.css','./src/planner-view.js','./src/planner.css','./src/planning.js','./src/platform-admin.js','./src/project-assets.js','./src/project-colors.js','./src/project-overview.js','./src/project-package.js','./src/public-catalog.css','./src/public-catalog.js','./src/qa-scenario.js','./src/quick-create.js','./src/reference-view.js','./src/scenario-plan.js','./src/scene-timing.js','./src/script-composer.js','./src/settings-polish.css','./src/settings-recovery.css','./src/shooting-mode.js','./src/storage-status.js','./src/storage.js','./src/storyboard.js','./src/studio-design.css','./src/styles.css','./src/table-records.js','./src/tarusov-brand.css','./src/topic-editor-entry.js','./src/topic-editor-v2.css','./src/topic-editor-v2.js','./src/topic-metrics.js','./src/topic-table.css','./src/topic-table.js','./src/ui.js','./src/views.js','./src/workspace-shell.js','./src/workspace-unified.css','./src/workspace.css'];
/*
const CACHE='studio-content-20261207-settings-local-links1';
const ASSETS=['./','./index.html','./planner.html','./public.html','./client-access.html','./invite.html','./manifest.json','./icon-192.png','./icon-512.png','./src/assets/content-plan-hero.png','./src/assets/home-hero-production.png','./src/assets/tarusov-logo-white.png','./src/app.js','./src/planner-app.js','./src/planner-boot.js','./src/client-access.js','./src/organization-invite.js','./src/public-catalog.js','./src/styles.css','./src/studio-design.css','./src/workspace-unified.css','./src/tarusov-brand.css','./src/account-overview.css','./src/organization-access.css','./src/settings-recovery.css','./src/settings-polish.css','./src/planner.css','./src/workspace.css','./src/planner-v2.css','./src/planner-v3.css','./src/planner-reference.css','./src/topic-editor-v2.css','./src/topic-table.css','./src/ai-scenario.css'];
*/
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


