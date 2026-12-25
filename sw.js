const prefix='vidik-2026-pages-';
const cacheName=prefix+'6';
const base=self.registration.scope;
const core=['index.html','app.js','catalog.js','classic.js','tournament.js','results.js','formats.js','stats.js',
  'sections.css','style.css','results.css','formats.css','stats.css','ranking.json','assets/tv.svg','assets/champion-yay.mp3','assets/stage-faaah.mp3'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(core);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix)&&key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(base)) return;
  const path=req.url.split('?')[0].slice(base.length)||'index.html';
  const asset=path.startsWith('assets/');
  if(!asset&&!core.includes(path)&&!['shows.html','top.html','privacy.html'].includes(path)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const cached=await cache.match(base+path);
    if(asset && cached) return cached;
    try {
      const res=await fetch(req);
      if(res.ok) {
        try { await cache.put(base+path,res.clone()); } catch {}
      }
      return res.ok ? res : cached || res;
    } catch(error) {
      if(cached) return cached;
      throw error;
    }
  })());
});
